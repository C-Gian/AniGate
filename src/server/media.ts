import { eq, sql } from "drizzle-orm";
import type { MediaCardData } from "./anilist/types";
import { getDb, type Db } from "./db/client";
import { media } from "./db/schema";

export type MediaRow = typeof media.$inferSelect;

function mediaValues(card: MediaCardData) {
  return {
    anilistId: card.anilistId,
    title: card.title,
    coverUrl: card.coverUrl,
    episodesCount: card.episodes,
    status: card.status,
    seasonYear: card.seasonYear,
    format: card.format,
    season: card.season,
    averageScore: card.score,
    nextEpisode: card.nextEpisode?.episode ?? null,
  };
}

// Solo i metadati AniList: disponibilità e provider vincente restano locali.
const updateMetadata = {
  target: media.anilistId,
  set: {
    title: sql`excluded.title`,
    coverUrl: sql`excluded.cover_url`,
    episodesCount: sql`excluded.episodes_count`,
    status: sql`excluded.status`,
    seasonYear: sql`excluded.season_year`,
    format: sql`excluded.format`,
    season: sql`excluded.season`,
    averageScore: sql`excluded.average_score`,
    nextEpisode: sql`excluded.next_episode`,
  },
};

export function upsertMedia(card: MediaCardData): number {
  return getDb().insert(media).values(mediaValues(card)).onConflictDoUpdate(updateMetadata)
    .returning({ id: media.id }).get().id;
}

export function upsertMany(cards: MediaCardData[]): void {
  if (!cards.length) return;
  const db = getDb();
  db.transaction((tx) => {
    for (let i = 0; i < cards.length; i += 80) {
      tx.insert(media).values(cards.slice(i, i + 80).map(mediaValues)).onConflictDoUpdate(updateMetadata).run();
    }
  });
}

export function getMediaByAnilistId(anilistId: number, db: Db = getDb()): MediaRow | undefined {
  return db.select().from(media).where(eq(media.anilistId, anilistId)).get();
}

export function getMediaById(id: number, db: Db = getDb()): MediaRow | undefined {
  return db.select().from(media).where(eq(media.id, id)).get();
}

/** Dati minimi di un anime che viaggiano con le righe utente (sync, backup JSON). */
export type MediaSnapshot = {
  anilistId: number;
  title: string;
  coverUrl: string | null;
  episodesCount: number | null;
  status: string | null;
  seasonYear: number | null;
  /** Task 006: facoltativi (snapshot di dispositivi non aggiornati e backup vecchi non li hanno). */
  format?: string | null;
  averageScore?: number | null;
};

export function mediaSnapshot(row: MediaRow): MediaSnapshot {
  return {
    anilistId: row.anilistId,
    title: row.title,
    coverUrl: row.coverUrl,
    episodesCount: row.episodesCount,
    status: row.status,
    seasonYear: row.seasonYear,
    format: row.format,
    averageScore: row.averageScore,
  };
}

/**
 * Id interno di un anime arrivato da un altro dispositivo o da un backup: se
 * manca in `media` lo crea dallo snapshot; se c'è non lo tocca (i metadati si
 * aggiornano da AniList, non dalla sync).
 */
export function ensureMediaFromSnapshot(snap: MediaSnapshot, db: Db = getDb()): number {
  db.insert(media)
    .values({
      anilistId: snap.anilistId,
      title: snap.title,
      coverUrl: snap.coverUrl,
      episodesCount: snap.episodesCount,
      status: snap.status,
      seasonYear: snap.seasonYear,
      format: snap.format ?? null,
      averageScore: snap.averageScore ?? null,
    })
    .onConflictDoNothing({ target: media.anilistId })
    .run();
  const row = getMediaByAnilistId(snap.anilistId, db);
  if (!row) throw new Error(`media ${snap.anilistId} non salvato`);
  return row.id;
}
