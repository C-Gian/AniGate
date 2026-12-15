import { getDb, type Db } from "@/server/db/client";
import {
  episodes,
  kvCache,
  legacyNotifications,
  legacyProgress,
  legacyWatchlist,
  media,
  notifications,
  progress,
  providerState,
  sessions,
  syncPeers,
  userSettings,
  users,
  watchlist,
} from "@/server/db/schema";
import type { MediaCardData } from "@/server/anilist/types";
import { userIdFor } from "@/server/ids";
import { upsertMedia } from "@/server/media";
import { stamp } from "@/server/sync/meta";
import { nowIso } from "@/server/time";

export function resetDb(): void {
  clearDb(getDb());
}

/** Svuota un DB qualsiasi (i test di sync ne usano due). */
export function clearDb(db: Db): void {
  for (const table of [
    notifications,
    progress,
    watchlist,
    userSettings,
    sessions,
    syncPeers,
    users,
    legacyNotifications,
    legacyProgress,
    legacyWatchlist,
    episodes,
    kvCache,
    providerState,
    media,
  ]) {
    db.delete(table).run();
  }
}

export function card(anilistId: number, title = `Anime ${anilistId}`): MediaCardData {
  return {
    anilistId,
    title,
    coverUrl: null,
    format: "TV",
    status: "RELEASING",
    episodes: 12,
    season: "FALL",
    seasonYear: 2026,
    startDate: "2026-10-01",
    score: 80,
    genres: ["Action"],
    nextEpisode: null,
  };
}

export const addMedia = (anilistId: number, title?: string) => upsertMedia(card(anilistId, title));

/** Utente di test senza scrypt (più veloce): l'hash non è verificabile. */
export function addUser(username = "tester", db: Db = getDb()): string {
  const id = userIdFor(username);
  const now = nowIso();
  db.insert(users).values({ id, username, passwordHash: "test", createdAt: now, ...stamp(db, now) }).run();
  return id;
}
