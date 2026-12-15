import { desc, eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { media, watchlist } from "./db/schema";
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

/** Imposta lo stato; `created_at` resta quello del primo inserimento. */
export function setWatchlistState(mediaId: number, state: WatchlistState): void {
  getDb()
    .insert(watchlist)
    .values({ mediaId, state, createdAt: nowIso() })
    .onConflictDoUpdate({ target: watchlist.mediaId, set: { state } })
    .run();
}

export function removeFromWatchlist(mediaId: number): void {
  getDb().delete(watchlist).where(eq(watchlist.mediaId, mediaId)).run();
}

export function getWatchlistState(mediaId: number): WatchlistState | null {
  const row = getDb().select({ s: watchlist.state }).from(watchlist).where(eq(watchlist.mediaId, mediaId)).get();
  return row && isWatchlistState(row.s) ? row.s : null;
}

export function listWatchlist(state?: WatchlistState): WatchlistEntry[] {
  const rows = getDb()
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
    .where(state ? eq(watchlist.state, state) : undefined)
    .orderBy(desc(watchlist.createdAt))
    .all();
  return rows.flatMap((r) => (isWatchlistState(r.state) ? [{ ...r, state: r.state }] : []));
}

/** anilist_id dei media da seguire per le notifiche (tutti tranne completati e abbandonati). */
export function anilistIdsToFollow(): number[] {
  return listWatchlist()
    .filter((e) => e.state !== "completed" && e.state !== "dropped")
    .map((e) => e.anilistId);
}
