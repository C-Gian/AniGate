import { asc, eq, gt, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { media, notifications, progress, userSettings, users, watchlist } from "../db/schema";
import { notificationIdFor, progressIdFor, settingIdFor, userIdFor, watchlistIdFor, normalizeUsername } from "../ids";
import { ensureMediaFromSnapshot, mediaSnapshot, type MediaRow } from "../media";
import { bumpRemoteVersion, currentRev, nextRev } from "./meta";
import { normalizeWatchlistState } from "../watchlist";
import { MAX_ROWS_PER_MESSAGE, MediaSnapshotSchema, type WireRow } from "./wire";

/**
 * Unione dei dati tra dispositivi (SPEC §18).
 *
 * - Ogni scrittura locale assegna alla riga una nuova `rev` (contatore locale).
 *   Per sapere cosa mandare a un dispositivo basta "righe con rev > cursore".
 * - Conflitti: vince l'ultima modifica (`updated_at` più recente; a parità,
 *   il `device_id` maggiore, così tutti i dispositivi scelgono la stessa riga).
 *   Per il progresso `updated_at` è l'ora del salvataggio della posizione:
 *   vince il timestamp più recente.
 * - Le cancellazioni sono tombstone (`deleted_at`) e viaggiano come le altre modifiche.
 * - Cache AniList, episodi, provider e sessioni non si sincronizzano.
 */

type Versioned = { updatedAt: string; deviceId: string };

/** `a` vince su `b`? */
export function isNewer(a: Versioned, b: Versioned): boolean {
  return a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && a.deviceId > b.deviceId);
}

type WithRev = { rev: number; row: WireRow };

/** La data ISO più vecchia tra due (null se nessuna). */
function earliest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function snap(m: MediaRow) {
  return MediaSnapshotSchema.parse(mediaSnapshot(m));
}

function userRows(db: Db, where: ReturnType<typeof gt> | ReturnType<typeof inArray>, limit: number): WithRev[] {
  return db
    .select()
    .from(users)
    .where(where)
    .orderBy(asc(users.rev))
    .limit(limit)
    .all()
    .map((u) => ({
      rev: u.rev,
      row: {
        table: "users",
        id: u.id,
        username: u.username,
        passwordHash: u.passwordHash,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        deviceId: u.deviceId,
        deletedAt: u.deletedAt,
      },
    }));
}

/** Righe modificate dopo `since`, in ordine di rev, al massimo `limit` per tabella. */
function changedRows(db: Db, since: number, limit: number): WithRev[] {
  const out: WithRev[] = userRows(db, gt(users.rev, since), limit);
  for (const r of db
    .select({ w: watchlist, m: media })
    .from(watchlist)
    .innerJoin(media, eq(media.id, watchlist.mediaId))
    .where(gt(watchlist.rev, since))
    .orderBy(asc(watchlist.rev))
    .limit(limit)
    .all()) {
    const { w } = r;
    out.push({
      rev: w.rev,
      row: { table: "watchlist", id: w.id, userId: w.userId, media: snap(r.m), state: normalizeWatchlistState(w.state) ?? "watching", createdAt: w.createdAt, updatedAt: w.updatedAt, deviceId: w.deviceId, deletedAt: w.deletedAt },
    });
  }
  for (const r of db
    .select({ p: progress, m: media })
    .from(progress)
    .innerJoin(media, eq(media.id, progress.mediaId))
    .where(gt(progress.rev, since))
    .orderBy(asc(progress.rev))
    .limit(limit)
    .all()) {
    const { p } = r;
    out.push({
      rev: p.rev,
      row: { table: "progress", id: p.id, userId: p.userId, media: snap(r.m), episodeNumber: p.episodeNumber, positionSeconds: p.positionSeconds, durationSeconds: p.durationSeconds, watchedAt: p.watchedAt, updatedAt: p.updatedAt, deviceId: p.deviceId, deletedAt: p.deletedAt },
    });
  }
  for (const r of db
    .select({ n: notifications, m: media })
    .from(notifications)
    .innerJoin(media, eq(media.id, notifications.mediaId))
    .where(gt(notifications.rev, since))
    .orderBy(asc(notifications.rev))
    .limit(limit)
    .all()) {
    const { n } = r;
    out.push({
      rev: n.rev,
      row: { table: "notifications", id: n.id, userId: n.userId, media: snap(r.m), episodeNumber: n.episodeNumber, airingAt: n.airingAt, seen: n.seen, updatedAt: n.updatedAt, deviceId: n.deviceId, deletedAt: n.deletedAt },
    });
  }
  for (const s of db.select().from(userSettings).where(gt(userSettings.rev, since)).orderBy(asc(userSettings.rev)).limit(limit).all()) {
    out.push({
      rev: s.rev,
      row: { table: "user_settings", id: s.id, userId: s.userId, key: s.key, value: s.value, updatedAt: s.updatedAt, deviceId: s.deviceId, deletedAt: s.deletedAt },
    });
  }
  return out.sort((a, b) => a.rev - b.rev);
}

export type ChangeBatch = { rows: WireRow[]; upTo: number; more: boolean; maxRev: number };

/**
 * Modifiche locali dopo la rev `since`. `upTo` è la rev fino a cui il batch è
 * completo (il cursore da salvare). Al batch si aggiungono sempre gli account
 * a cui le righe appartengono, così chi riceve ha l'utente prima dei suoi dati.
 */
export function collectChanges(db: Db, since: number, limit = MAX_ROWS_PER_MESSAGE): ChangeBatch {
  const maxRev = currentRev(db);
  const all = changedRows(db, since, limit + 1);
  const more = all.length > limit;
  const batch = all.slice(0, limit);
  const upTo = more ? batch[batch.length - 1].rev : Math.max(maxRev, since);
  const rows = batch.map((b) => b.row);
  const present = new Set(rows.filter((r) => r.table === "users").map((r) => r.id));
  const needed = [...new Set(rows.flatMap((r) => ("userId" in r && !present.has(r.userId) ? [r.userId] : [])))];
  const owners = needed.length > 0 ? userRows(db, inArray(users.id, needed), needed.length).map((u) => u.row) : [];
  return { rows: [...owners, ...rows], upTo, more, maxRev };
}

/** L'id di una riga deve essere quello derivato dalla sua chiave naturale. */
function hasConsistentId(row: WireRow): boolean {
  switch (row.table) {
    case "users":
      return row.username === normalizeUsername(row.username) && row.id === userIdFor(row.username);
    case "watchlist":
      return row.id === watchlistIdFor(row.userId, row.media.anilistId);
    case "progress":
      return row.id === progressIdFor(row.userId, row.media.anilistId, row.episodeNumber);
    case "notifications":
      return row.id === notificationIdFor(row.userId, row.media.anilistId, row.episodeNumber);
    case "user_settings":
      return row.id === settingIdFor(row.userId, row.key);
  }
}

function localVersion(db: Db, row: WireRow): Versioned | undefined {
  const pick = { updatedAt: users.updatedAt, deviceId: users.deviceId };
  switch (row.table) {
    case "users":
      return db.select(pick).from(users).where(eq(users.id, row.id)).get();
    case "watchlist":
      return db.select({ updatedAt: watchlist.updatedAt, deviceId: watchlist.deviceId }).from(watchlist).where(eq(watchlist.id, row.id)).get();
    case "progress":
      return db.select({ updatedAt: progress.updatedAt, deviceId: progress.deviceId }).from(progress).where(eq(progress.id, row.id)).get();
    case "notifications":
      return db
        .select({ updatedAt: notifications.updatedAt, deviceId: notifications.deviceId })
        .from(notifications)
        .where(eq(notifications.id, row.id))
        .get();
    case "user_settings":
      return db
        .select({ updatedAt: userSettings.updatedAt, deviceId: userSettings.deviceId })
        .from(userSettings)
        .where(eq(userSettings.id, row.id))
        .get();
  }
}

function userExists(db: Db, id: string): boolean {
  return db.select({ id: users.id }).from(users).where(eq(users.id, id)).get() !== undefined;
}

/** Scrive la riga remota (ha già vinto il confronto) con una nuova rev locale. */
function write(db: Db, row: WireRow): void {
  const sync = { updatedAt: row.updatedAt, deviceId: row.deviceId, deletedAt: row.deletedAt, rev: nextRev(db) };
  switch (row.table) {
    case "users": {
      const v = { username: row.username, passwordHash: row.passwordHash, createdAt: row.createdAt, ...sync };
      db.insert(users).values({ id: row.id, ...v }).onConflictDoUpdate({ target: users.id, set: v }).run();
      return;
    }
    case "watchlist": {
      const v = { userId: row.userId, mediaId: ensureMediaFromSnapshot(row.media, db), state: row.state, createdAt: row.createdAt, ...sync };
      db.insert(watchlist).values({ id: row.id, ...v }).onConflictDoUpdate({ target: watchlist.id, set: v }).run();
      return;
    }
    case "progress": {
      // "Visto il" resta il primo mai registrato e la durata non si perde se la riga
      // vincente arriva da un dispositivo non aggiornato, che non manda questi campi (task 006).
      const local = db
        .select({ watchedAt: progress.watchedAt, durationSeconds: progress.durationSeconds })
        .from(progress)
        .where(eq(progress.id, row.id))
        .get();
      const v = {
        userId: row.userId,
        mediaId: ensureMediaFromSnapshot(row.media, db),
        episodeNumber: row.episodeNumber,
        positionSeconds: row.positionSeconds,
        durationSeconds: row.durationSeconds ?? local?.durationSeconds ?? null,
        watchedAt: earliest(row.watchedAt, local?.watchedAt ?? null),
        ...sync,
      };
      db.insert(progress).values({ id: row.id, ...v }).onConflictDoUpdate({ target: progress.id, set: v }).run();
      return;
    }
    case "notifications": {
      const v = { userId: row.userId, mediaId: ensureMediaFromSnapshot(row.media, db), episodeNumber: row.episodeNumber, airingAt: row.airingAt, seen: row.seen, ...sync };
      db.insert(notifications).values({ id: row.id, ...v }).onConflictDoUpdate({ target: notifications.id, set: v }).run();
      return;
    }
    case "user_settings": {
      const v = { userId: row.userId, key: row.key, value: row.value, ...sync };
      db.insert(userSettings).values({ id: row.id, ...v }).onConflictDoUpdate({ target: userSettings.id, set: v }).run();
      return;
    }
  }
}

export type ApplyResult = { applied: number; skipped: number };

/**
 * Applica righe arrivate da un altro dispositivo (o da un backup) in una sola
 * transazione: ogni riga vince solo se più recente di quella locale.
 */
export function applyChanges(db: Db, rows: WireRow[]): ApplyResult {
  let applied = 0;
  let skipped = 0;
  const ordered = [...rows.filter((r) => r.table === "users"), ...rows.filter((r) => r.table !== "users")];
  db.transaction(() => {
    for (const row of ordered) {
      if (!hasConsistentId(row) || ("userId" in row && !userExists(db, row.userId))) {
        skipped++;
        continue;
      }
      const local = localVersion(db, row);
      if (local && !isNewer(row, local)) continue;
      write(db, row);
      applied++;
    }
  });
  if (applied > 0) bumpRemoteVersion(db);
  return { applied, skipped };
}
