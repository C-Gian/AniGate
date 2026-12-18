import { z } from "zod";
import { TOTALLY } from "@/config/totally";
import { TotallyError, totallyFetch, type Caller } from "./client";
import {
  CatalogDetailSchema,
  CatalogSeasonSchema,
  ExtraWatchlistSchema,
  LibraryItemSchema,
  LibraryPageSchema,
  NotificationPageSchema,
  PlaybackListSchema,
  ProfileSchema,
  SettingsListSchema,
  UnreadCountSchema,
  WatchedDetailsSchema,
  WatchedIdsSchema,
  WatchTimeListSchema,
  type LibraryItem,
  type PlaybackItem,
  type Profile,
  type TotallyStatus,
} from "./schemas";

/** Rotte di To:Tally usate da AniGate (task 013). Ogni risposta passa da Zod. */

const ANIME = "anime";
const TMDB = "tmdb";
const q = (params: Record<string, string | number | boolean | undefined>) =>
  new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]]))).toString();

// --- Libreria ------------------------------------------------------------------

/** Tutta la libreria anime, pagina per pagina (≤ 50 per pagina). */
export async function listLibrary(caller: Caller): Promise<LibraryItem[]> {
  const out: LibraryItem[] = [];
  for (let page = 1; page <= 200; page++) {
    const res = await totallyFetch(caller, `/library?${q({ mediaType: ANIME, page, pageSize: TOTALLY.pageSize })}`, { schema: LibraryPageSchema });
    out.push(...res.items);
    if (!res.hasNextPage || res.items.length === 0) break;
  }
  return out;
}

/** Voce della libreria per un titolo TMDB, o null (404). */
export async function libraryByCatalog(caller: Caller, externalId: string): Promise<LibraryItem | null> {
  try {
    return await totallyFetch(caller, `/library/by-catalog?${q({ mediaType: ANIME, provider: TMDB, externalId })}`, { schema: LibraryItemSchema });
  } catch (error) {
    if (error instanceof TotallyError && error.status === 404) return null;
    throw error;
  }
}

/** Aggiunge alla libreria; se c'è già (409) rilegge con `by-catalog`. */
export async function addToLibrary(caller: Caller, externalId: string, status: TotallyStatus): Promise<{ item: LibraryItem; created: boolean }> {
  try {
    const item = await totallyFetch(caller, "/library", {
      method: "POST",
      body: { mediaType: ANIME, provider: TMDB, externalId, status },
      schema: LibraryItemSchema,
    });
    return { item, created: true };
  } catch (error) {
    if (!(error instanceof TotallyError) || error.status !== 409) throw error;
    const item = await libraryByCatalog(caller, externalId);
    if (!item) throw error;
    return { item, created: false };
  }
}

export function setLibraryStatus(caller: Caller, id: string, status: TotallyStatus): Promise<undefined> {
  return totallyFetch(caller, `/library/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { status } });
}

export function deleteLibraryItem(caller: Caller, id: string): Promise<undefined> {
  return totallyFetch(caller, `/library/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function watchedEpisodeIds(caller: Caller, id: string): Promise<string[]> {
  return totallyFetch(caller, `/library/${encodeURIComponent(id)}/episodes/watched`, { schema: WatchedIdsSchema });
}

export function watchedEpisodeDetails(caller: Caller, id: string) {
  return totallyFetch(caller, `/library/${encodeURIComponent(id)}/episodes/watched/details`, { schema: WatchedDetailsSchema });
}

/** Segna visti/non visti a gruppi da 500 (limite del contratto). */
export async function setEpisodesWatched(caller: Caller, id: string, trackingIds: string[], watched: boolean): Promise<void> {
  for (let i = 0; i < trackingIds.length; i += TOTALLY.episodesBatch) {
    await totallyFetch(caller, `/library/${encodeURIComponent(id)}/episodes/watched`, {
      method: "PUT",
      body: { episodeIds: trackingIds.slice(i, i + TOTALLY.episodesBatch), watched },
    });
  }
}

// --- Catalogo (in fila, una richiesta alla volta) ---------------------------------

export async function catalogSeasons(caller: Caller, tvId: number) {
  const res = await totallyFetch(caller, `/catalog/anime/tmdb/tv:${tvId}`, { schema: CatalogDetailSchema, queue: "catalog" });
  return res.typeSpecific?.seasons ?? [];
}

export async function catalogSeason(caller: Caller, tvId: number, season: number) {
  const res = await totallyFetch(caller, `/catalog/anime/tmdb/tv:${tvId}/seasons/${season}`, { schema: CatalogSeasonSchema, queue: "catalog" });
  return res.episodes;
}

// --- Profilo e notifiche -------------------------------------------------------

export function getProfile(caller: Caller) {
  return totallyFetch(caller, "/users/me/profile", { schema: ProfileSchema });
}

/** Risposta 200: il profilo aggiornato (`{ userId, nickname, biography, ... }`); 400 nickname non valido, 409 già in uso. */
export async function setNickname(caller: Caller, nickname: string): Promise<Profile | undefined> {
  return totallyFetch(caller, "/users/me/profile/nickname", { method: "PATCH", body: { nickname }, schema: ProfileSchema });
}

export function listTotallyNotifications(caller: Caller, pageSize: number, unreadOnly = false) {
  return totallyFetch(caller, `/notifications?${q({ pageSize, unreadOnly })}`, { schema: NotificationPageSchema });
}

export function unreadNotifications(caller: Caller): Promise<number> {
  return totallyFetch(caller, "/notifications/unread-count", { schema: UnreadCountSchema });
}

export function readNotification(caller: Caller, id: string): Promise<undefined> {
  return totallyFetch(caller, `/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
}

export function readAllNotifications(caller: Caller): Promise<undefined> {
  return totallyFetch(caller, "/notifications/read-all", { method: "POST" });
}

// --- Modulo AniGate (contratto, appendice del task) -----------------------------

export async function getPlayback(caller: Caller, limit = 50): Promise<PlaybackItem[]> {
  return (await totallyFetch(caller, `/anigate/playback?${q({ limit })}`, { schema: PlaybackListSchema })).items;
}

export async function getPlaybackFor(caller: Caller, anilistId: number): Promise<PlaybackItem[]> {
  return (await totallyFetch(caller, `/anigate/playback/${anilistId}`, { schema: PlaybackListSchema })).items;
}

export async function putPlayback(caller: Caller, items: PlaybackItem[]): Promise<void> {
  for (let i = 0; i < items.length; i += TOTALLY.playbackBatch) {
    await totallyFetch(caller, "/anigate/playback", { method: "PUT", body: { items: items.slice(i, i + TOTALLY.playbackBatch) } });
  }
}

export async function getAnigateSettings(caller: Caller) {
  return (await totallyFetch(caller, "/anigate/settings", { schema: SettingsListSchema })).items;
}

export function putAnigateSetting(caller: Caller, key: string, value: string): Promise<undefined> {
  return totallyFetch(caller, `/anigate/settings/${encodeURIComponent(key)}`, { method: "PUT", body: { value } });
}

export function deleteAnigateSetting(caller: Caller, key: string): Promise<undefined> {
  return totallyFetch(caller, `/anigate/settings/${encodeURIComponent(key)}`, { method: "DELETE" });
}

/** Unico POST ritentabile: lo stesso `eventId` ripetuto viene ignorato da To:Tally. */
export function postWatchTime(caller: Caller, eventId: string, day: string, seconds: number): Promise<undefined> {
  return totallyFetch(caller, "/anigate/watch-time", { method: "POST", body: { eventId, day, seconds }, retry: true });
}

export async function getWatchTime(caller: Caller, from: string, to: string) {
  return (await totallyFetch(caller, `/anigate/watch-time?${q({ from, to })}`, { schema: WatchTimeListSchema })).items;
}

export async function getExtraWatchlist(caller: Caller) {
  return (await totallyFetch(caller, "/anigate/extra-watchlist", { schema: ExtraWatchlistSchema })).items;
}

export function putExtraWatchlist(caller: Caller, anilistId: number, state: string): Promise<undefined> {
  return totallyFetch(caller, `/anigate/extra-watchlist/${anilistId}`, { method: "PUT", body: { state } });
}

export function deleteExtraWatchlist(caller: Caller, anilistId: number): Promise<undefined> {
  return totallyFetch(caller, `/anigate/extra-watchlist/${anilistId}`, { method: "DELETE" });
}

export const DaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
