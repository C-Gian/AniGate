import { and, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { continueHidden, isHiddenFromContinue } from "./continue-watching";
import { getDb, type Db } from "./db/client";
import { media, progress } from "./db/schema";
import { progressIdFor } from "./ids";
import { getMediaById } from "./media";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
import { nowIso } from "./time";

/** Intervallo di salvataggio del player (SPEC §3.7). */
export const PROGRESS_SAVE_INTERVAL_MS = 5_000;

/** Un episodio conta come visto oltre questa frazione della durata (task 006). */
export const WATCHED_FRACTION = 0.8;

/** Settimane dell'activity calendar del profilo (task 006). */
export const ACTIVITY_WEEKS = 60;

export type ProgressEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  episodeNumber: number;
  positionSeconds: number;
  durationSeconds: number | null;
  watchedAt: string | null;
  updatedAt: string;
};

const alive = (userId: string) => and(eq(progress.userId, userId), isNull(progress.deletedAt));

/**
 * Salva la posizione (secondi interi) per l'account. Per il progresso vince il
 * timestamp più recente (SPEC §18). Con la durata (dal player) l'episodio
 * diventa "visto" la prima volta che la posizione supera l'80%: `watched_at`
 * non cambia più, anche se lo si riguarda (task 006).
 */
export function saveProgress(
  userId: string,
  mediaId: number,
  episodeNumber: number,
  positionSeconds: number,
  db: Db = getDb(),
  durationSeconds: number | null = null,
): void {
  const row = getMediaById(mediaId, db);
  if (!row) throw new Error(`media ${mediaId} inesistente`);
  const position = Math.max(0, Math.floor(positionSeconds));
  const now = nowIso();
  const id = progressIdFor(userId, row.anilistId, episodeNumber);
  const before = db
    .select({ durationSeconds: progress.durationSeconds, watchedAt: progress.watchedAt })
    .from(progress)
    .where(eq(progress.id, id))
    .get();
  const duration =
    durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.round(durationSeconds)
      : (before?.durationSeconds ?? null);
  const watchedAt = before?.watchedAt ?? (duration && position >= duration * WATCHED_FRACTION ? now : null);
  db.insert(progress)
    .values({
      id,
      userId,
      mediaId,
      episodeNumber,
      positionSeconds: position,
      durationSeconds: duration,
      watchedAt,
      ...stamp(db, now),
    })
    .onConflictDoUpdate({
      target: progress.id,
      set: { positionSeconds: position, durationSeconds: duration, watchedAt, deletedAt: null, ...stamp(db, now) },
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
  durationSeconds: progress.durationSeconds,
  watchedAt: progress.watchedAt,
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
  // Task 009: titoli tolti con la X, finché non si riguarda un loro episodio.
  const hidden = continueHidden(userId, db);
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
    .limit(limit + hidden.size)
    .all()
    .filter((e) => !isHiddenFromContinue(hidden, e.anilistId, e.updatedAt))
    .slice(0, limit);
}

/** Stato degli episodi di un anime per l'account: posizione e "visto". */
export function episodeProgress(
  userId: string,
  mediaId: number,
  db: Db = getDb(),
): Map<number, { positionSeconds: number; watched: boolean }> {
  const rows = db
    .select({ ep: progress.episodeNumber, pos: progress.positionSeconds, watchedAt: progress.watchedAt })
    .from(progress)
    .where(and(alive(userId), eq(progress.mediaId, mediaId)))
    .all();
  return new Map(rows.map((r) => [r.ep, { positionSeconds: r.pos, watched: r.watchedAt !== null }]));
}

/**
 * Episodio da cui partire per un anime: l'ultimo toccato, oppure il successivo
 * se quello è già visto; il primo se non c'è progresso. `resume` = c'è già un progresso.
 */
export function nextEpisodeFor(
  userId: string,
  mediaId: number,
  db: Db = getDb(),
): { episode: number; resume: boolean } {
  const last = db
    .select({ ep: progress.episodeNumber, watchedAt: progress.watchedAt })
    .from(progress)
    .where(and(alive(userId), eq(progress.mediaId, mediaId)))
    .orderBy(desc(progress.updatedAt))
    .limit(1)
    .get();
  if (!last) return { episode: 1, resume: false };
  return last.watchedAt ? { episode: last.ep + 1, resume: true } : { episode: last.ep, resume: true };
}

/** Episodi visti (oltre l'80%) dall'account, in totale. */
export function countWatchedEpisodes(userId: string, db: Db = getDb()): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(progress)
    .where(and(alive(userId), isNotNull(progress.watchedAt)))
    .get();
  return row?.n ?? 0;
}

/** Giorno di calendario locale (YYYY-MM-DD) di un istante. */
export function localDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export type ActivityDay = { date: string; count: number };
export type Activity = { weeks: ActivityDay[][]; total: number };

/**
 * Activity calendar (task 006): ultime 60 settimane, una colonna per settimana
 * (lunedì → domenica, 7 righe), episodi visti per giorno (data di `watched_at`,
 * nel fuso del PC: server e browser sono sulla stessa macchina). I giorni dopo
 * oggi nell'ultima settimana non ci sono.
 */
export function activityCalendar(userId: string, now: Date = new Date(), db: Db = getDb()): Activity {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - mondayOffset - (ACTIVITY_WEEKS - 1) * 7);
  const rows = db
    .select({ watchedAt: progress.watchedAt })
    .from(progress)
    .where(and(alive(userId), isNotNull(progress.watchedAt), gte(progress.watchedAt, start.toISOString())))
    .all();
  const perDay = new Map<string, number>();
  for (const r of rows) {
    if (!r.watchedAt) continue;
    const day = localDay(new Date(r.watchedAt));
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const weeks: ActivityDay[][] = [];
  let total = 0;
  for (let w = 0; w < ACTIVITY_WEEKS; w++) {
    const week: ActivityDay[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      if (date > today) break;
      const key = localDay(date);
      const count = perDay.get(key) ?? 0;
      total += count;
      week.push({ date: key, count });
    }
    weeks.push(week);
  }
  return { weeks, total };
}
