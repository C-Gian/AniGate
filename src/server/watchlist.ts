import { isWatchlistState, type WatchlistState } from "@/lib/watchlist-states";
import { callerOf, type User } from "./account/sessions";
import { refreshMediaMeta } from "./anilist/api";
import { getMediaByAnilistId } from "./media";
import { positionsFor } from "./progress";
import { DAY } from "./time";
import {
  addToLibrary,
  deleteExtraWatchlist,
  deleteLibraryItem,
  getExtraWatchlist,
  libraryByCatalog,
  listLibrary,
  putExtraWatchlist,
  setEpisodesWatched,
  setLibraryStatus,
  watchedEpisodeIds,
} from "./totally/api";
import { isTransient, type Caller } from "./totally/client";
import { completeReverse, firstAnilistFor, getMapping, reverseIds, type Mapping } from "./totally/mapping";
import { enqueue } from "./totally/outbox";
import { cachedRead, invalidateRead } from "./totally/read-cache";
import type { LibraryItem, TotallyStatus } from "./totally/schemas";

export { isWatchlistState, WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";

/**
 * Watchlist su To:Tally (task 013, blocco E). I titoli tradotti in TMDB stanno
 * nella libreria To:Tally (una voce per serie); quelli senza TMDB (o con
 * traduzione "rossa") nella extra-watchlist del modulo AniGate, privata di
 * AniGate (nell'app To:Tally non compaiono).
 *
 * Stati: watching ↔ inProgress, completed ↔ completed, dropped ↔ dropped,
 * planning ↔ planned; onHold si mostra come Watching ("In pausa su To:Tally")
 * e AniGate non lo scrive mai. Lo stato segue gli episodi lato server: dopo
 * ogni scrittura si rilegge, non si ricalcola.
 */

const STATUS_TO_STATE: Record<TotallyStatus, WatchlistState> = {
  planned: "planning",
  inProgress: "watching",
  completed: "completed",
  dropped: "dropped",
  onHold: "watching",
};
const STATE_TO_STATUS: Record<WatchlistState, TotallyStatus> = {
  watching: "inProgress",
  completed: "completed",
  dropped: "dropped",
  planning: "planned",
};

export type WatchlistEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  state: WatchlistState;
  /** Ultima attività (libreria) o aggiunta (extra-watchlist), per l'ordinamento. */
  createdAt: string;
  /** Dati AniList salvati in `media` (null se non ancora noti). */
  format: string | null;
  score: number | null;
  episodes: number | null;
  year: number | null;
  /** In pausa su To:Tally (mostrato come Watching). */
  onHold: boolean;
  /** Solo nella extra-watchlist di AniGate: nell'app To:Tally non compare. */
  extraOnly: boolean;
};

// --- Letture (cache breve) -----------------------------------------------------------

const library = (user: User) => cachedRead(user, "library", () => listLibrary(callerOf(user)));
const extraList = (user: User) => cachedRead(user, "extra", () => getExtraWatchlist(callerOf(user)));

/** Episodi visti (trackingId) di una voce: cambiano solo con l'attività della voce. */
async function watchedOf(user: User, item: LibraryItem): Promise<Set<string>> {
  const ids = await cachedRead(user, `watched:${item.id}:${item.lastActivityAtUtc ?? ""}`, () => watchedEpisodeIds(callerOf(user), item.id), 7 * DAY);
  return new Set(ids);
}

const animeEntry = (items: LibraryItem[], externalId: string) =>
  items.find((i) => i.externalId === externalId && i.mediaType === "anime" && i.provider === "tmdb");

/**
 * Titoli AniList di una voce della libreria. Con l'indice inverso completo,
 * tutta la catena; altrimenti subito la prima voce AniList (AniZip) e quelle
 * già note, mentre la catena completa si calcola in background (AniList è lenta).
 */
async function anilistIdsOf(item: LibraryItem): Promise<number[]> {
  const known = reverseIds(item.externalId);
  if (known.complete) return known.ids;
  void completeReverse(item.externalId).catch((error: unknown) => {
    console.warn(`[watchlist] indice inverso di ${item.externalId} non calcolato: ${error instanceof Error ? error.message : String(error)}`);
  });
  const first = await firstAnilistFor(item.externalId).catch(() => null);
  return [...new Set([...(first ? [first] : []), ...known.ids])];
}

type Derived = { anilistId: number; state: WatchlistState; onHold: boolean };

/**
 * Stato di ogni stagione AniList di una voce (blocco E, lettura): con più
 * stagioni AniList si ricava dagli episodi visti nel suo intervallo (tutti =
 * Completed, alcuni = Watching, Dropped se la serie è dropped); nessuno = stato
 * della serie, solo per la prima stagione (Planned, o Dropped).
 */
async function seasonsOf(user: User, item: LibraryItem): Promise<Derived[]> {
  const ids = await anilistIdsOf(item);
  const onHold = item.status === "onHold";
  if (ids.length <= 1 || item.externalId.startsWith("movie:")) {
    return ids.slice(0, 1).map((anilistId) => ({ anilistId, state: STATUS_TO_STATE[item.status], onHold }));
  }
  const watched = await watchedOf(user, item);
  const caller = callerOf(user);
  const out: Derived[] = [];
  for (const [index, anilistId] of ids.entries()) {
    const mapping = await getMapping(caller, anilistId).catch(() => null);
    const range = mapping?.episodes.map((e) => e.trackingId) ?? [];
    const seen = range.filter((t) => watched.has(t)).length;
    if (range.length > 0 && seen === range.length) out.push({ anilistId, state: "completed", onHold: false });
    else if (seen > 0) out.push({ anilistId, state: item.status === "dropped" ? "dropped" : "watching", onHold });
    else if (index === 0) out.push({ anilistId, state: item.status === "dropped" ? "dropped" : onHold ? "watching" : "planning", onHold });
  }
  return out;
}

/** Anime non ancora nel catalogo locale: dati AniList in `media`. */
async function ensureMedia(anilistIds: number[]): Promise<void> {
  const missing = anilistIds.filter((id) => !getMediaByAnilistId(id));
  if (missing.length === 0) return;
  await refreshMediaMeta(missing).catch((error: unknown) => {
    console.warn(`[watchlist] dati AniList non disponibili: ${error instanceof Error ? error.message : String(error)}`);
  });
}

export async function listWatchlist(user: User): Promise<WatchlistEntry[]> {
  const [items, extra] = await Promise.all([library(user), extraList(user)]);
  const rows = new Map<number, { state: WatchlistState; onHold: boolean; extraOnly: boolean; at: string }>();
  for (const item of items) {
    if (item.mediaType !== "anime" || item.provider !== "tmdb") continue;
    for (const d of await seasonsOf(user, item)) {
      if (!rows.has(d.anilistId)) rows.set(d.anilistId, { state: d.state, onHold: d.onHold, extraOnly: false, at: item.lastActivityAtUtc ?? "" });
    }
  }
  for (const e of extra) {
    if (!rows.has(e.anilistId)) rows.set(e.anilistId, { state: e.state, onHold: false, extraOnly: true, at: e.createdAtUtc ?? e.updatedAtUtc ?? "" });
  }
  await ensureMedia([...rows.keys()]);
  const out: WatchlistEntry[] = [];
  for (const [anilistId, r] of rows) {
    const m = getMediaByAnilistId(anilistId);
    if (!m) continue;
    out.push({
      mediaId: m.id,
      anilistId,
      title: m.title,
      coverUrl: m.coverUrl,
      state: r.state,
      createdAt: r.at,
      format: m.format,
      score: m.averageScore,
      episodes: m.episodesCount,
      year: m.seasonYear,
      onHold: r.onHold,
      extraOnly: r.extraOnly,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Stato di un titolo nella watchlist (null se non c'è). */
export async function getWatchlistState(user: User, anilistId: number): Promise<WatchlistState | null> {
  return (await listWatchlist(user)).find((e) => e.anilistId === anilistId)?.state ?? null;
}

/** Quanti titoli per lista (tutte e 4, anche a zero). */
export function countByState(entries: Pick<WatchlistEntry, "state">[]): Record<WatchlistState, number> {
  const out = { watching: 0, completed: 0, dropped: 0, planning: 0 } as Record<WatchlistState, number>;
  for (const e of entries) out[e.state]++;
  return out;
}

// --- Scritture -------------------------------------------------------------------------

const toExtra = (m: Mapping) => m.kind === "none" || m.status === "red" || !m.externalId;

function invalidateUser(user: { id: string }): void {
  invalidateRead(user, "library");
  invalidateRead(user, "extra");
}

/**
 * Applica uno stato (o "none" = rimuovi) su To:Tally. Usata anche dalla coda
 * di uscita. "Completed" su una stagione di una serie non si scrive come stato
 * (segnerebbe tutta la serie): si segnano visti gli episodi di quella stagione.
 * Titolo giallo: solo gli episodi abbinati.
 */
export async function applyWatchlistState(caller: Caller, user: { id: string }, anilistId: number, state: string): Promise<void> {
  if (state !== "none" && !isWatchlistState(state)) throw new Error(`stato non valido: ${state}`);
  const mapping = await getMapping(caller, anilistId);
  if (toExtra(mapping)) {
    if (state === "none") await deleteExtraWatchlist(caller, anilistId);
    else await putExtraWatchlist(caller, anilistId, state);
    invalidateUser(user);
    return;
  }
  const externalId = mapping.externalId as string;
  let entry = await libraryByCatalog(caller, externalId);
  if (state === "none") {
    if (entry) await deleteLibraryItem(caller, entry.id);
  } else if (state === "completed" && mapping.kind === "tv") {
    entry ??= (await addToLibrary(caller, externalId, "inProgress")).item;
    const ids = mapping.episodes.map((e) => e.trackingId);
    if (ids.length > 0) await setEpisodesWatched(caller, entry.id, ids, true);
  } else {
    const status = STATE_TO_STATUS[state as WatchlistState];
    if (!entry) {
      const added = await addToLibrary(caller, externalId, status);
      entry = added.item;
      if (!added.created && entry.status !== status) await setLibraryStatus(caller, entry.id, status);
    } else if (entry.status !== status && !(status === "planned" && entry.status !== "planned" && mapping.kind === "tv")) {
      // "Planned" su una stagione di una serie già iniziata riporterebbe indietro tutta la serie: non si scrive.
      await setLibraryStatus(caller, entry.id, status);
    }
  }
  invalidateUser(user);
}

/**
 * Rimuovere un titolo tradotto toglie da To:Tally tutta la serie, anche gli
 * episodi visti di altre stagioni AniList: in quel caso si chiede conferma.
 */
async function removalNeedsConfirm(user: User, anilistId: number): Promise<boolean> {
  const mapping = await getMapping(callerOf(user), anilistId).catch(() => null);
  if (!mapping || toExtra(mapping) || mapping.kind !== "tv" || !mapping.externalId) return false;
  const entry = animeEntry(await library(user), mapping.externalId);
  if (!entry) return false;
  const own = new Set(mapping.episodes.map((e) => e.trackingId));
  return [...(await watchedOf(user, entry))].some((t) => !own.has(t));
}

/** Azione dell'utente: scrive subito; se To:Tally non risponde, in coda. */
export async function setWatchlistState(user: User, anilistId: number, state: WatchlistState | "none", confirmed = false): Promise<{ needsConfirm: boolean }> {
  if (state === "none" && !confirmed && (await removalNeedsConfirm(user, anilistId))) return { needsConfirm: true };
  try {
    await applyWatchlistState(callerOf(user), user, anilistId, state);
  } catch (error) {
    if (!isTransient(error)) throw error;
    enqueue(user, "watchlist", { anilistId, state }, error);
  }
  return { needsConfirm: false };
}

/**
 * Episodio visto (oltre l'80%): se tradotto, `PUT episodes/watched` col suo
 * trackingId (titolo non in libreria → prima `POST /library` con inProgress).
 * Usata anche dalla coda di uscita.
 */
export async function markEpisodeWatched(caller: Caller, user: { id: string }, anilistId: number, episode: number): Promise<void> {
  const mapping = await getMapping(caller, anilistId);
  const ep = mapping.episodes.find((e) => e.anilist === episode);
  if (!ep || !mapping.externalId || toExtra(mapping)) return;
  const entry = (await libraryByCatalog(caller, mapping.externalId)) ?? (await addToLibrary(caller, mapping.externalId, "inProgress")).item;
  await setEpisodesWatched(caller, entry.id, [ep.trackingId], true);
  invalidateUser(user);
}

/** Dal player: tracking dell'episodio visto, in coda se To:Tally non risponde. */
export async function trackWatched(user: User, anilistId: number, episode: number): Promise<void> {
  try {
    await markEpisodeWatched(callerOf(user), user, anilistId, episode);
  } catch (error) {
    if (isTransient(error)) enqueue(user, "watched", { anilistId, episode }, error);
    else console.warn(`[watchlist] episodio ${episode} di ${anilistId} non segnato su To:Tally: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Episodi visti di un anime per i pallini della pagina: per gli episodi
 * tradotti solo il tracking To:Tally (una spunta tolta nell'app sparisce anche
 * qui); per gli altri `watchedAtUtc` delle posizioni di AniGate.
 */
export async function watchedEpisodesFor(user: User, anilistId: number): Promise<Set<number>> {
  const positions = await positionsFor(user, anilistId);
  const byPosition = [...positions.values()].filter((p) => p.watchedAtUtc).map((p) => p.episode);
  const mapping = await getMapping(callerOf(user), anilistId).catch(() => null);
  if (!mapping || mapping.kind !== "tv" || !mapping.externalId || toExtra(mapping)) return new Set(byPosition);
  const entry = animeEntry(await library(user), mapping.externalId);
  const watched = entry ? await watchedOf(user, entry) : new Set<string>();
  const translated = new Set(mapping.episodes.map((e) => e.anilist));
  return new Set([
    ...mapping.episodes.filter((e) => watched.has(e.trackingId)).map((e) => e.anilist),
    ...byPosition.filter((n) => !translated.has(n)),
  ]);
}
