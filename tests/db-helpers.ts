import { getDb, type Db } from "@/server/db/client";
import { episodes, kvCache, media, outbox, providerState, sessions } from "@/server/db/schema";
import type { MediaCardData } from "@/server/anilist/types";
import { upsertMedia } from "@/server/media";

export function resetDb(): void {
  clearDb(getDb());
}

/** Svuota il DB di cache (task 013: i dati utente stanno su To:Tally). */
export function clearDb(db: Db): void {
  for (const table of [outbox, sessions, episodes, kvCache, providerState, media]) {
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

