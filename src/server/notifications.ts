import { callerOf, type User } from "./account/sessions";
import { listTotallyNotifications, readAllNotifications, readNotification, unreadNotifications } from "./totally/api";
import { isTransient } from "./totally/client";
import { cachedMapping, knownAnilistIds } from "./totally/mapping";
import { enqueue } from "./totally/outbox";
import { cachedRead, invalidateReadPrefix } from "./totally/read-cache";
import type { TotallyNotification } from "./totally/schemas";
import { nowIso } from "./time";

/**
 * Notifiche di To:Tally (task 013, blocco F): lista, conteggio delle non
 * lette, segna letta, segna tutte. Niente più job né tabella locale: le
 * preferenze delle notifiche stanno nell'app To:Tally.
 */

export type NotificationEntry = {
  id: string;
  /** Titolo AniGate dell'episodio, se la traduzione è già nota (senza rete); altrimenti niente link. */
  anilistId: number | null;
  title: string;
  episodeNumber: number;
  airingAt: string;
  seen: boolean;
};

/** Episodio TMDB → titolo ed episodio AniList, con le sole traduzioni già in cache. */
function toAnilist(n: TotallyNotification): { anilistId: number; episode: number } | null {
  if (!n.externalId) return null;
  const ids = knownAnilistIds(n.externalId);
  for (const id of ids) {
    const ep = cachedMapping(id)?.episodes.find((e) => e.season === n.seasonNumber && e.episode === n.episodeNumber);
    if (ep) return { anilistId: id, episode: ep.anilist };
  }
  return ids.length > 0 && n.episodeNumber ? { anilistId: ids[0], episode: n.episodeNumber } : null;
}

export async function listNotifications(user: User, limit = 100): Promise<NotificationEntry[]> {
  const caller = callerOf(user);
  const [page, unread] = await Promise.all([
    cachedRead(user, `notifications:${limit}`, () => listTotallyNotifications(caller, limit)),
    cachedRead(user, `notifications:unread:${limit}`, () => listTotallyNotifications(caller, limit, true)),
  ]);
  const unreadIds = new Set(unread.items.map((i) => i.id));
  return page.items.map((n) => {
    const target = toAnilist(n);
    return {
      id: n.id,
      anilistId: target?.anilistId ?? null,
      title: n.mediaTitle ?? n.episodeTitle ?? "—",
      episodeNumber: target?.episode ?? n.episodeNumber ?? 0,
      airingAt: [n.releasedAtUtc, n.createdAtUtc].find((d) => d && !Number.isNaN(Date.parse(d))) ?? nowIso(),
      seen: n.isRead ?? (n.readAtUtc ? true : !unreadIds.has(n.id)),
    };
  });
}

export async function unseenCount(user: User): Promise<number> {
  return cachedRead(user, "notifications:count", () => unreadNotifications(callerOf(user)));
}

async function write(user: User, path: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (!isTransient(error)) throw error;
    enqueue(user, "request", { method: "POST", path }, error);
  }
  invalidateReadPrefix(user, "notifications:");
}

export function markSeen(user: User, id: string): Promise<void> {
  return write(user, `/notifications/${encodeURIComponent(id)}/read`, () => readNotification(callerOf(user), id));
}

export function markAllSeen(user: User): Promise<void> {
  return write(user, "/notifications/read-all", () => readAllNotifications(callerOf(user)));
}
