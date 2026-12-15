import { and, desc, eq, sql } from "drizzle-orm";
import { getAiredFor } from "./anilist/api";
import type { AniListDeps } from "./anilist/transport";
import { getDb } from "./db/client";
import { media, notifications } from "./db/schema";
import { getMediaByAnilistId } from "./media";
import { notifyNtfy } from "./ntfy";
import { anilistIdsToFollow } from "./watchlist";

export type NotificationEntry = {
  id: number;
  mediaId: number;
  anilistId: number;
  title: string;
  episodeNumber: number;
  airingAt: string;
  seen: boolean;
};

/**
 * Job orario (SPEC §11): airingSchedule AniList per i media in watchlist →
 * `notifications` (una sola riga per media+episodio) → ntfy.
 * Restituisce quante notifiche nuove ha creato.
 */
export async function checkNewEpisodes(deps?: AniListDeps, nowMs = Date.now()): Promise<number> {
  const aired = await getAiredFor(anilistIdsToFollow(), deps, nowMs);
  let created = 0;
  for (const item of aired) {
    const row = getMediaByAnilistId(item.anilistId);
    if (!row) continue;
    const exists = getDb()
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.mediaId, row.id), eq(notifications.episodeNumber, item.episode)))
      .get();
    if (exists) continue;
    getDb()
      .insert(notifications)
      .values({ mediaId: row.id, episodeNumber: item.episode, airingAt: item.airingAt, seen: false })
      .run();
    created++;
    notifyNtfy(row.title, `Nuovo episodio: ${row.title} — episodio ${item.episode}`);
  }
  return created;
}

export function listNotifications(limit = 100): NotificationEntry[] {
  return getDb()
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
    .orderBy(desc(notifications.airingAt))
    .limit(limit)
    .all();
}

export function unseenCount(): number {
  const row = getDb()
    .select({ n: sql<number>`count(*)` })
    .from(notifications)
    .where(eq(notifications.seen, false))
    .get();
  return row?.n ?? 0;
}

export function markSeen(id: number): void {
  getDb().update(notifications).set({ seen: true }).where(eq(notifications.id, id)).run();
}

export function markAllSeen(): void {
  getDb().update(notifications).set({ seen: true }).where(eq(notifications.seen, false)).run();
}
