import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "./db/client";
import { media, users, watchlist } from "./db/schema";
import { watchlistIdFor } from "./ids";
import { getMediaById } from "./media";
import { getPreferences, type PreferenceKey } from "./preferences";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
import { nowIso } from "./time";

/**
 * Le 4 liste della watchlist (SPEC §5, task 006), nell'ordine delle schede.
 * I codici sono un sottoinsieme di quelli di prima (`planning` resta il codice
 * di "Planned"): un dispositivo non ancora aggiornato li accetta tutti.
 */
export const WATCHLIST_STATES = ["watching", "completed", "dropped", "planning"] as const;
export type WatchlistState = (typeof WATCHLIST_STATES)[number];

export const WATCHLIST_LABELS: Record<WatchlistState, string> = {
  watching: "Watching",
  completed: "Completed",
  dropped: "Dropped",
  planning: "Planned",
};

/**
 * Stati di prima del task 006 che non esistono più → lista attuale. La
 * migrazione 0002 li converte nel DB; la sync e l'import del backup li
 * convertono all'arrivo (un dispositivo non aggiornato può ancora mandarli).
 */
const LEGACY_CODES = ["paused"] as const;
export const LEGACY_WATCHLIST_STATES: Record<(typeof LEGACY_CODES)[number], WatchlistState> = { paused: "watching" };

/**
 * Opzione "Ricevi notifiche per gli elementi di questa lista": una preferenza
 * sincronizzata per lista (default in `DEFAULT_PREFERENCES`).
 */
export const NOTIFY_PREFERENCE: Record<WatchlistState, PreferenceKey> = {
  watching: "notifyWatching",
  completed: "notifyCompleted",
  dropped: "notifyDropped",
  planning: "notifyPlanning",
};

export function isWatchlistState(v: unknown): v is WatchlistState {
  return typeof v === "string" && (WATCHLIST_STATES as readonly string[]).includes(v);
}

/** Stato attuale per un valore letto da DB, rete o backup; `null` se sconosciuto. */
export function normalizeWatchlistState(v: unknown): WatchlistState | null {
  if (isWatchlistState(v)) return v;
  if (typeof v === "string" && Object.hasOwn(LEGACY_WATCHLIST_STATES, v)) {
    return LEGACY_WATCHLIST_STATES[v as keyof typeof LEGACY_WATCHLIST_STATES];
  }
  return null;
}

/** Zod per lo stato in arrivo da rete o backup: accetta anche i valori legacy e li converte. */
export const IncomingWatchlistStateSchema = z
  .enum([...WATCHLIST_STATES, ...LEGACY_CODES])
  .transform((v): WatchlistState => normalizeWatchlistState(v) ?? "watching");

export type WatchlistEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  state: WatchlistState;
  createdAt: string;
  /** Dati AniList salvati in `media` (null se non ancora noti). */
  format: string | null;
  score: number | null;
  episodes: number | null;
  year: number | null;
};

const alive = (userId: string) => and(eq(watchlist.userId, userId), isNull(watchlist.deletedAt));

/** Imposta lo stato; `created_at` resta quello del primo inserimento. Riattiva una riga cancellata. */
export function setWatchlistState(userId: string, mediaId: number, state: WatchlistState, db: Db = getDb()): void {
  const row = getMediaById(mediaId, db);
  if (!row) throw new Error(`media ${mediaId} inesistente`);
  const now = nowIso();
  const existing = db
    .select({ deletedAt: watchlist.deletedAt })
    .from(watchlist)
    .where(and(eq(watchlist.userId, userId), eq(watchlist.mediaId, mediaId)))
    .get();
  db.insert(watchlist)
    .values({ id: watchlistIdFor(userId, row.anilistId), userId, mediaId, state, createdAt: now, ...stamp(db, now) })
    .onConflictDoUpdate({
      target: watchlist.id,
      set: { state, deletedAt: null, ...(existing?.deletedAt ? { createdAt: now } : {}), ...stamp(db, now) },
    })
    .run();
  notifyLocalChange();
}

/** Rimozione = tombstone (`deleted_at`), così la cancellazione arriva anche agli altri dispositivi. */
export function removeFromWatchlist(userId: string, mediaId: number, db: Db = getDb()): void {
  const now = nowIso();
  const res = db
    .update(watchlist)
    .set({ deletedAt: now, ...stamp(db, now) })
    .where(and(alive(userId), eq(watchlist.mediaId, mediaId)))
    .run();
  if (res.changes > 0) notifyLocalChange();
}

export function getWatchlistState(userId: string, mediaId: number, db: Db = getDb()): WatchlistState | null {
  const row = db
    .select({ s: watchlist.state })
    .from(watchlist)
    .where(and(alive(userId), eq(watchlist.mediaId, mediaId)))
    .get();
  return row ? normalizeWatchlistState(row.s) : null;
}

export function listWatchlist(userId: string, state?: WatchlistState, db: Db = getDb()): WatchlistEntry[] {
  const rows = db
    .select({
      mediaId: watchlist.mediaId,
      anilistId: media.anilistId,
      title: media.title,
      coverUrl: media.coverUrl,
      state: watchlist.state,
      createdAt: watchlist.createdAt,
      format: media.format,
      score: media.averageScore,
      episodes: media.episodesCount,
      year: media.seasonYear,
    })
    .from(watchlist)
    .innerJoin(media, eq(media.id, watchlist.mediaId))
    .where(alive(userId))
    .orderBy(desc(watchlist.createdAt))
    .all();
  return rows.flatMap((r) => {
    const s = normalizeWatchlistState(r.state);
    return s && (!state || s === state) ? [{ ...r, state: s }] : [];
  });
}

/** Quanti titoli per lista (tutte e 4, anche a zero). */
export function countByState(entries: Pick<WatchlistEntry, "state">[]): Record<WatchlistState, number> {
  const out = Object.fromEntries(WATCHLIST_STATES.map((s) => [s, 0])) as Record<WatchlistState, number>;
  for (const e of entries) out[e.state]++;
  return out;
}

/**
 * Per le notifiche (SPEC §11): per ogni account, gli anilist_id da seguire,
 * cioè quelli nelle liste con l'opzione notifiche attiva per quell'account.
 */
export function followedByUser(db: Db = getDb()): Map<string, number[]> {
  const rows = db
    .select({ userId: watchlist.userId, anilistId: media.anilistId, state: watchlist.state })
    .from(watchlist)
    .innerJoin(media, eq(media.id, watchlist.mediaId))
    .innerJoin(users, and(eq(users.id, watchlist.userId), isNull(users.deletedAt)))
    .where(isNull(watchlist.deletedAt))
    .all();
  const prefs = new Map<string, ReturnType<typeof getPreferences>>();
  const out = new Map<string, number[]>();
  for (const r of rows) {
    const state = normalizeWatchlistState(r.state);
    if (!state) continue;
    if (!prefs.has(r.userId)) prefs.set(r.userId, getPreferences(r.userId, db));
    if (!prefs.get(r.userId)?.[NOTIFY_PREFERENCE[state]]) continue;
    out.set(r.userId, [...(out.get(r.userId) ?? []), r.anilistId]);
  }
  return out;
}

/** anilist_id da seguire per un account. */
export function anilistIdsToFollow(userId: string, db: Db = getDb()): number[] {
  return followedByUser(db).get(userId) ?? [];
}
