import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, type Db } from "./db/client";
import { media, progress } from "./db/schema";
import { progressIdFor } from "./ids";
import { getMediaById } from "./media";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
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

const alive = (userId: string) => and(eq(progress.userId, userId), isNull(progress.deletedAt));

/** Salva la posizione (secondi interi) per l'account. Per il progresso vince il timestamp più recente (SPEC §18). */
export function saveProgress(
  userId: string,
  mediaId: number,
  episodeNumber: number,
  positionSeconds: number,
  db: Db = getDb(),
): void {
  const row = getMediaById(mediaId, db);
  if (!row) throw new Error(`media ${mediaId} inesistente`);
  const position = Math.max(0, Math.floor(positionSeconds));
  const now = nowIso();
  db.insert(progress)
    .values({
      id: progressIdFor(userId, row.anilistId, episodeNumber),
      userId,
      mediaId,
      episodeNumber,
      positionSeconds: position,
      ...stamp(db, now),
    })
    .onConflictDoUpdate({
      target: progress.id,
      set: { positionSeconds: position, deletedAt: null, ...stamp(db, now) },
    })
    .run();
  notifyLocalChange();
}

/** Posizione da cui riprendere (0 se mai visto). */
export function getResumePosition(userId: string, mediaId: number, episodeNumber: number, db: Db = getDb()): number {
  const row = db
    .select({ p: progress.positionSeconds })
    .from(progress)
    .where(and(alive(userId), eq(progress.mediaId, mediaId), eq(progress.episodeNumber, episodeNumber)))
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
export function listHistory(userId: string, limit = 100, db: Db = getDb()): ProgressEntry[] {
  return db
    .select(entryColumns)
    .from(progress)
    .innerJoin(media, eq(media.id, progress.mediaId))
    .where(alive(userId))
    .orderBy(desc(progress.updatedAt))
    .limit(limit)
    .all();
}

/** "Continua a guardare": per ogni media solo l'ultimo episodio toccato. */
export function listContinueWatching(userId: string, limit = 12, db: Db = getDb()): ProgressEntry[] {
  const latest = db
    .select({ mediaId: progress.mediaId, updatedAt: sql<string>`max(${progress.updatedAt})`.as("latest") })
    .from(progress)
    .where(alive(userId))
    .groupBy(progress.mediaId)
    .as("latest");
  return db
    .select(entryColumns)
    .from(progress)
    .innerJoin(latest, and(eq(latest.mediaId, progress.mediaId), eq(latest.updatedAt, progress.updatedAt)))
    .innerJoin(media, eq(media.id, progress.mediaId))
    .where(alive(userId))
    .orderBy(desc(progress.updatedAt))
    .limit(limit)
    .all();
}
