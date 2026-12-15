import { getDb } from "@/server/db/client";
import { episodes, kvCache, media, notifications, progress, providerState, watchlist } from "@/server/db/schema";
import type { MediaCardData } from "@/server/anilist/types";
import { upsertMedia } from "@/server/media";

export function resetDb(): void {
  const db = getDb();
  for (const table of [notifications, progress, watchlist, episodes, kvCache, providerState, media]) {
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
    score: 80,
    genres: ["Action"],
    nextEpisode: null,
  };
}

export const addMedia = (anilistId: number, title?: string) => upsertMedia(card(anilistId, title));
