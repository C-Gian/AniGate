import { and, desc, eq, isNull, notInArray } from "drizzle-orm";
import { getDb, type Db } from "./db/client";
import { media, users, watchlist } from "./db/schema";
import { watchlistIdFor } from "./ids";
import { getMediaById } from "./media";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
import { nowIso } from "./time";

/** Stati della watchlist (SPEC §5). */
export const WATCHLIST_STATES = ["watching", "planning", "completed", "paused", "dropped"] as const;
export type WatchlistState = (typeof WATCHLIST_STATES)[number];

export const WATCHLIST_LABELS: Record<WatchlistState, string> = {
  watching: "In visione",
  planning: "Da vedere",
  completed: "Completato",
  paused: "In pausa",
  dropped: "Abbandonato",
};

export function isWatchlistState(v: unknown): v is WatchlistState {
  return typeof v === "string" && (WATCHLIST_STATES as readonly string[]).includes(v);
}

export type WatchlistEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  state: WatchlistState;
  createdAt: string;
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
  return row && isWatchlistState(row.s) ? row.s : null;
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
    })
    .from(watchlist)
    .innerJoin(media, eq(media.id, watchlist.mediaId))
    .where(state ? and(alive(userId), eq(watchlist.state, state)) : alive(userId))
    .orderBy(desc(watchlist.createdAt))
    .all();
  return rows.flatMap((r) => (isWatchlistState(r.state) ? [{ ...r, state: r.state }] : []));
}

/**
 * Per le notifiche (SPEC §11): per ogni account, gli anilist_id da seguire
 * (tutti gli stati tranne completato e abbandonato).
 */
export function followedByUser(db: Db = getDb()): Map<string, number[]> {
  const rows = db
    .select({ userId: watchlist.userId, anilistId: media.anilistId })
    .from(watchlist)
    .innerJoin(media, eq(media.id, watchlist.mediaId))
    .innerJoin(users, and(eq(users.id, watchlist.userId), isNull(users.deletedAt)))
    .where(and(isNull(watchlist.deletedAt), notInArray(watchlist.state, ["completed", "dropped"])))
    .all();
  const out = new Map<string, number[]>();
  for (const r of rows) out.set(r.userId, [...(out.get(r.userId) ?? []), r.anilistId]);
  return out;
}

/** anilist_id da seguire per un account. */
export function anilistIdsToFollow(userId: string, db: Db = getDb()): number[] {
  return followedByUser(db).get(userId) ?? [];
}
