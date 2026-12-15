import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { legacyNotifications, legacyProgress, legacyWatchlist, media, notifications, progress, watchlist } from "../db/schema";
import { notificationIdFor, progressIdFor, watchlistIdFor } from "../ids";
import { stamp } from "../sync/meta";
import { nowIso } from "../time";
import { normalizeWatchlistState } from "../watchlist";

/**
 * Dati di prima degli account (task 003, decisione 7a): la migrazione 0001 li
 * ha spostati nelle tabelle legacy_*; il primo account registrato li riceve,
 * poi le tabelle vengono svuotate. Da chiamare dentro una transazione.
 */
export function claimLegacyData(userId: string, db: Db): number {
  let moved = 0;
  const wl = db
    .select({ mediaId: legacyWatchlist.mediaId, anilistId: media.anilistId, state: legacyWatchlist.state, createdAt: legacyWatchlist.createdAt })
    .from(legacyWatchlist)
    .innerJoin(media, eq(media.id, legacyWatchlist.mediaId))
    .all();
  for (const r of wl) {
    db.insert(watchlist)
      .values({ id: watchlistIdFor(userId, r.anilistId), userId, mediaId: r.mediaId, state: normalizeWatchlistState(r.state) ?? "watching", createdAt: r.createdAt, ...stamp(db, nowIso()) })
      .onConflictDoNothing()
      .run();
    moved++;
  }
  const pr = db
    .select({
      mediaId: legacyProgress.mediaId,
      anilistId: media.anilistId,
      episodeNumber: legacyProgress.episodeNumber,
      positionSeconds: legacyProgress.positionSeconds,
      updatedAt: legacyProgress.updatedAt,
    })
    .from(legacyProgress)
    .innerJoin(media, eq(media.id, legacyProgress.mediaId))
    .all();
  for (const r of pr) {
    db.insert(progress)
      .values({
        id: progressIdFor(userId, r.anilistId, r.episodeNumber),
        userId,
        mediaId: r.mediaId,
        episodeNumber: r.episodeNumber,
        positionSeconds: r.positionSeconds,
        // Il progresso conserva il suo timestamp: per il progresso vince il più recente.
        ...stamp(db, r.updatedAt),
      })
      .onConflictDoNothing()
      .run();
    moved++;
  }
  const nt = db
    .select({
      mediaId: legacyNotifications.mediaId,
      anilistId: media.anilistId,
      episodeNumber: legacyNotifications.episodeNumber,
      airingAt: legacyNotifications.airingAt,
      seen: legacyNotifications.seen,
    })
    .from(legacyNotifications)
    .innerJoin(media, eq(media.id, legacyNotifications.mediaId))
    .all();
  for (const r of nt) {
    db.insert(notifications)
      .values({
        id: notificationIdFor(userId, r.anilistId, r.episodeNumber),
        userId,
        mediaId: r.mediaId,
        episodeNumber: r.episodeNumber,
        airingAt: r.airingAt,
        seen: r.seen,
        ...stamp(db, r.seen ? nowIso() : r.airingAt),
      })
      .onConflictDoNothing()
      .run();
    moved++;
  }
  db.delete(legacyWatchlist).run();
  db.delete(legacyProgress).run();
  db.delete(legacyNotifications).run();
  return moved;
}
