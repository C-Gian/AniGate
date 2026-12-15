import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { media, progress } from "./db/schema";
import { nowIso } from "./time";

/** Intervallo di salvataggio del player (SPEC §3.7). */
export const PROGRESS_SAVE_INTERVAL_MS = 5_000;

export type ProgressEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  episodeNumber: number;
  positionSeconds: number;
  updatedAt: string;
};

export function saveProgress(mediaId: number, episodeNumber: number, positionSeconds: number): void {
  const position = Math.max(0, Math.floor(positionSeconds));
  const updatedAt = nowIso();
  getDb()
    .insert(progress)
    .values({ mediaId, episodeNumber, positionSeconds: position, updatedAt })
    .onConflictDoUpdate({
      target: [progress.mediaId, progress.episodeNumber],
      set: { positionSeconds: position, updatedAt },
    })
    .run();
}

/** Posizione da cui riprendere (0 se mai visto). */
export function getResumePosition(mediaId: number, episodeNumber: number): number {
  const row = getDb()
    .select({ p: progress.positionSeconds })
    .from(progress)
    .where(and(eq(progress.mediaId, mediaId), eq(progress.episodeNumber, episodeNumber)))
    .get();
  return row?.p ?? 0;
}

const entryColumns = {
  mediaId: progress.mediaId,
  anilistId: media.anilistId,
  title: media.title,
  coverUrl: media.coverUrl,
  episodeNumber: progress.episodeNumber,
  positionSeconds: progress.positionSeconds,
  updatedAt: progress.updatedAt,
};

/** Cronologia: ogni episodio visto, dal più recente. */
export function listHistory(limit = 100): ProgressEntry[] {
  return getDb()
    .select(entryColumns)
    .from(progress)
    .innerJoin(media, eq(media.id, progress.mediaId))
    .orderBy(desc(progress.updatedAt))
    .limit(limit)
    .all();
}

/** "Continua a guardare": per ogni media solo l'ultimo episodio toccato. */
export function listContinueWatching(limit = 12): ProgressEntry[] {
  const latest = getDb()
    .select({ mediaId: progress.mediaId, updatedAt: sql<string>`max(${progress.updatedAt})`.as("latest") })
    .from(progress)
    .groupBy(progress.mediaId)
    .as("latest");
  return getDb()
    .select(entryColumns)
    .from(progress)
    .innerJoin(latest, and(eq(latest.mediaId, progress.mediaId), eq(latest.updatedAt, progress.updatedAt)))
    .innerJoin(media, eq(media.id, progress.mediaId))
    .orderBy(desc(progress.updatedAt))
    .limit(limit)
    .all();
}
