import { eq } from "drizzle-orm";
import type { MediaCardData } from "./anilist/types";
import { getDb } from "./db/client";
import { media } from "./db/schema";

export type MediaRow = typeof media.$inferSelect;

/** Upsert in `media` dai dati AniList (SPEC §3.1). Restituisce l'id interno. */
export function upsertMedia(card: MediaCardData): number {
  const values = {
    anilistId: card.anilistId,
    title: card.title,
    coverUrl: card.coverUrl,
    episodesCount: card.episodes,
    status: card.status,
    seasonYear: card.seasonYear,
  };
  const row = getDb()
    .insert(media)
    .values(values)
    .onConflictDoUpdate({
      target: media.anilistId,
      set: {
        title: values.title,
        coverUrl: values.coverUrl,
        episodesCount: values.episodesCount,
        status: values.status,
        seasonYear: values.seasonYear,
      },
    })
    .returning({ id: media.id })
    .get();
  return row.id;
}

export function upsertMany(cards: MediaCardData[]): void {
  getDb().transaction(() => {
    for (const card of cards) upsertMedia(card);
  });
}

export function getMediaByAnilistId(anilistId: number): MediaRow | undefined {
  return getDb().select().from(media).where(eq(media.anilistId, anilistId)).get();
}

export function getMediaById(id: number): MediaRow | undefined {
  return getDb().select().from(media).where(eq(media.id, id)).get();
}
