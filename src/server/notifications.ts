import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getAiredFor } from "./anilist/api";
import type { AniListDeps } from "./anilist/transport";
import { getDb, type Db } from "./db/client";
import { media, notifications } from "./db/schema";
import { notificationIdFor } from "./ids";
import { getMediaByAnilistId } from "./media";
import { notifyNtfy } from "./ntfy";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
import { nowIso } from "./time";
import { followedByUser } from "./watchlist";

export type NotificationEntry = {
  id: string;
  mediaId: number;
  anilistId: number;
  title: string;
  episodeNumber: number;
  airingAt: string;
  seen: boolean;
};

/**
 * Job orario (SPEC §11): airingSchedule AniList per i media in watchlist di
 * ogni account → `notifications` (una sola riga per account+media+episodio) →
 * ntfy (una volta per episodio). Restituisce quante notifiche nuove ha creato.
 *
 * Ogni dispositivo esegue il job da sé: la riga ha id UUIDv5 della chiave
 * naturale e `updated_at` = ora di uscita, quindi due dispositivi producono
 * righe identiche e la sync non crea doppioni né annulla un "letta" (SPEC §18).
 */
export async function checkNewEpisodes(deps?: AniListDeps, nowMs = Date.now(), db: Db = getDb()): Promise<number> {
  const followed = followedByUser(db);
  const allIds = [...new Set([...followed.values()].flat())];
  const aired = await getAiredFor(allIds, deps, nowMs);
  let created = 0;
  const announced = new Set<string>();
  for (const item of aired) {
    const row = getMediaByAnilistId(item.anilistId, db);
    if (!row) continue;
    for (const [userId, ids] of followed) {
      if (!ids.includes(item.anilistId)) continue;
      const res = db
        .insert(notifications)
        .values({
          id: notificationIdFor(userId, item.anilistId, item.episode),
          userId,
          mediaId: row.id,
          episodeNumber: item.episode,
          airingAt: item.airingAt,
          seen: false,
          ...stamp(db, item.airingAt),
        })
        .onConflictDoNothing()
        .run();
      if (res.changes === 0) continue;
      created++;
      const key = `${item.anilistId}:${item.episode}`;
      if (!announced.has(key)) {
        announced.add(key);
        notifyNtfy(row.title, `Nuovo episodio: ${row.title} — episodio ${item.episode}`);
      }
    }
  }
  if (created > 0) notifyLocalChange();
  return created;
}

const alive = (userId: string) => and(eq(notifications.userId, userId), isNull(notifications.deletedAt));

export function listNotifications(userId: string, limit = 100, db: Db = getDb()): NotificationEntry[] {
  return db
    .select({
      id: notifications.id,
      mediaId: notifications.mediaId,
      anilistId: media.anilistId,
      title: media.title,
      episodeNumber: notifications.episodeNumber,
      airingAt: notifications.airingAt,
      seen: notifications.seen,
    })
    .from(notifications)
    .innerJoin(media, eq(media.id, notifications.mediaId))
    .where(alive(userId))
    .orderBy(desc(notifications.airingAt))
    .limit(limit)
    .all();
}

export function unseenCount(userId: string, db: Db = getDb()): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(notifications)
    .where(and(alive(userId), eq(notifications.seen, false)))
    .get();
  return row?.n ?? 0;
}

export function markSeen(userId: string, id: string, db: Db = getDb()): void {
  const res = db
    .update(notifications)
    .set({ seen: true, ...stamp(db, nowIso()) })
    .where(and(alive(userId), eq(notifications.id, id), eq(notifications.seen, false)))
    .run();
  if (res.changes > 0) notifyLocalChange();
}

export function markAllSeen(userId: string, db: Db = getDb()): void {
  const now = nowIso();
  const ids = db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(alive(userId), eq(notifications.seen, false)))
    .all();
  db.transaction(() => {
    for (const { id } of ids) {
      db.update(notifications).set({ seen: true, ...stamp(db, now) }).where(eq(notifications.id, id)).run();
    }
  });
  if (ids.length > 0) notifyLocalChange();
}
