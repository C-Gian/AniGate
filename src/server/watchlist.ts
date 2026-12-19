import { logProblem, problemContext } from "./log";
import { isExtraState, isWatchlistState, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";
import { TOTALLY } from "@/config/totally";
import { callerOf, type User } from "./account/sessions";
import { refreshMediaMeta } from "./anilist/api";
import { UpstreamError } from "./http";
import { getMediaByAnilistId } from "./media";
import { flushProgress, positionsFor, setWatchedPosition } from "./progress";
import {
  addToLibrary,
  clearEpisodesWatched,
  deleteExtraWatchlist,
  deleteLibraryItem,
  getExtraWatchlist,
  libraryByCatalog,
  libraryPage,
  putExtraWatchlist,
  setEpisodesWatched,
  setLibraryStatus,
  watchedEpisodeIds,
} from "./totally/api";
import { isTransient, TotallyError, type Caller } from "./totally/client";
import { cachedReverse, cachedUnmatched, EXTERNAL_ID, getMapping, lastAiredRegularEpisode, type Mapping } from "./totally/mapping";
import { enqueue } from "./totally/outbox";
import { cachedRead, invalidateRead, invalidateReadPrefix } from "./totally/read-cache";
import type { LibraryItem, TotallyStatus } from "./totally/schemas";
import { getUserSetting, setUserSetting } from "./user-settings";
import { forgetTitleLink, rememberTitleState, refreshTitleStates, STATUS_TO_STATE, type TitleState } from "./watchlist-index";

export { isWatchlistState, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";
export type { TitleState } from "./watchlist-index";

/**
 * Watchlist su To:Tally (task 013, corretta nel task 014).
 *
 * - Le liste sono le 5 di To:Tally, 1 a 1: watching ↔ inProgress, planning ↔
 *   planned, completed ↔ completed, onhold ↔ onHold, dropped ↔ dropped.
 * - Lo stato di un anime è quello della sua voce nella libreria (serie TMDB),
 *   uguale per tutte le stagioni AniList della serie, come nell'app.
 * - Solo i titoli senza ID TMDB (`kind: "none"`) vanno nella extra-watchlist
 *   del modulo AniGate (privata, niente "On hold"); gli episodi non abbinati
 *   non cambiano nulla.
 * - Le letture destinate alle pagine sono puntuali. L'indice delle card si
 *   aggiorna in background.
 */

const STATE_TO_STATUS: Record<WatchlistState, TotallyStatus> = {
  watching: "inProgress",
  planning: "planned",
  completed: "completed",
  onhold: "onHold",
  dropped: "dropped",
};

const noTmdb = (m: Mapping) => m.kind === "none" || !m.externalId;

// --- Collegamento manuale (task 015, punto 2c) ----------------------------------------

/** Impostazione AniGate (contratto §2) con il collegamento scelto a mano: `"tv:<id>"`/`"movie:<id>"`. */
const tmdbLinkKey = (anilistId: number) => `tmdbLink.${anilistId}`;

/** Collegamento manuale dell'utente, se c'è e ha una forma valida. */
export async function manualLinkOf(user: User, anilistId: number): Promise<string | null> {
  const value = await getUserSetting(user, tmdbLinkKey(anilistId)).catch(() => undefined);
  return typeof value === "string" && EXTERNAL_ID.test(value) ? value : null;
}

/** Traduzione di un titolo per questo utente: tiene conto del collegamento manuale. */
export async function mappingOf(user: User, anilistId: number, options: { refresh?: boolean; priority?: "user" | "lazy" } = {}): Promise<Mapping> {
  return getMapping(callerOf(user), anilistId, { ...options, manual: await manualLinkOf(user, anilistId) });
}

// --- Letture (cache breve) -----------------------------------------------------------

const entryKey = (externalId: string) => `entry:${externalId}`;

/** Voce della libreria di un solo titolo (`GET /library/by-catalog`), o null. */
const entryFor = (user: User, externalId: string) => cachedRead(user, entryKey(externalId), () => libraryByCatalog(callerOf(user), externalId));
const extraList = (user: User) => cachedRead(user, "extra", () => getExtraWatchlist(callerOf(user)));
export const refreshWatchlistIndex = (user: User) => refreshTitleStates(user, () => extraList(user));

/** Episodi visti (trackingId) di una voce: cambiano solo con l'attività della voce. */
async function watchedOf(user: User, item: LibraryItem): Promise<Set<string>> {
  const ids = await cachedRead(user, `watched:${item.id}:${item.lastActivityAtUtc ?? ""}`, () => watchedEpisodeIds(callerOf(user), item.id), 7 * 24 * 60 * 60_000);
  return new Set(ids);
}

/**
 * Scheda e pagina watch: stato di **quel** titolo = traduzione (in cache, o
 * calcolata ora con priorità "user": il titolo è aperto) + una sola
 * `GET /library/by-catalog`. Senza TMDB: la extra-watchlist.
 */
export async function getTitleState(user: User, anilistId: number): Promise<TitleState> {
  const [mapping, extras] = await Promise.all([mappingOf(user, anilistId), extraList(user)]);
  const extra = extras.find((e) => e.anilistId === anilistId);
  const extraState = extra && isWatchlistState(extra.state) ? extra.state : null;
  const externalId = noTmdb(mapping) ? null : mapping.externalId;
  if (!externalId) {
    rememberTitleState(user, anilistId, null, extraState);
    return { state: extraState, extraOnly: true };
  }
  if (extra) {
    try {
      await moveExtraToLibrary(callerOf(user), user, anilistId, externalId, extra.state);
    } catch (error) {
      logProblem("totally", "Spostamento nella libreria non riuscito", { anilistId, ...problemContext(error) });
      if (extraState) {
        rememberTitleState(user, anilistId, null, extraState);
        return { state: extraState, extraOnly: true };
      }
    }
  }
  const entry = await entryFor(user, externalId);
  const state = entry ? STATUS_TO_STATE[entry.status] : null;
  rememberTitleState(user, anilistId, externalId, state);
  return { state, extraOnly: false };
}

/** Titolo e stato di una voce della libreria (pagina `/totally/open/<externalId>`), o null. */
export async function libraryEntryInfo(user: User, externalId: string): Promise<{ title: string; state: WatchlistState } | null> {
  const entry = await entryFor(user, externalId);
  return entry ? { title: entry.title ?? externalId, state: STATUS_TO_STATE[entry.status] } : null;
}

export type StateCounts = Record<WatchlistState, number>;
const zeroCounts = (): StateCounts => Object.fromEntries(WATCHLIST_STATES.map((s) => [s, 0])) as StateCounts;

/**
 * Riepilogo per stato (profilo, schede della Watchlist): 5 chiamate
 * `GET /library?status=<s>&pageSize=1` lette da `totalCount`, più i titoli
 * della extra-watchlist per stato. Cache 60 s, invalidata dalle scritture.
 */
export async function stateSummary(user: User): Promise<{ library: StateCounts; extra: StateCounts }> {
  const library = await cachedRead(
    user,
    "summary",
    async () => {
      const counts = zeroCounts();
      await Promise.all(
        WATCHLIST_STATES.map(async (s) => {
          const res = await libraryPage(callerOf(user), { status: STATE_TO_STATUS[s], pageSize: 1 });
          counts[s] = res.totalCount ?? res.items.length;
        }),
      );
      return counts;
    },
    TOTALLY.libraryPageTtlMs,
  );
  const extra = zeroCounts();
  for (const e of await extraList(user)) if (isWatchlistState(e.state)) extra[e.state]++;
  return { library, extra };
}

/** Riga della pagina Watchlist: solo i dati della libreria (o di `media` per la extra-watchlist). */
export type WatchlistRow = {
  key: string;
  /** Voce della libreria To:Tally (`tv:<id>`/`movie:<id>`), null per la extra-watchlist. */
  externalId: string | null;
  title: string;
  artworkUrl: string | null;
  state: WatchlistState;
  lastActivityAt: string | null;
  /** Anime AniList: noto (id), negativo (null) o non ancora risolto (undefined). */
  anilistId: number | null | undefined;
  extraOnly: boolean;
};

export type WatchlistPage = { rows: WatchlistRow[]; page: number; nextCursor: string | null; totalCount: number | null };

/** La libreria è cambiata mentre si scorreva (409): si riparte dalla pagina 1. */
export class LibraryChangedError extends Error {
  constructor() {
    super("la libreria To:Tally è cambiata: si riparte dalla prima pagina");
    this.name = "LibraryChangedError";
  }
}

/** Anime non ancora nel catalogo locale (solo extra-watchlist): dati AniList in `media`. */
async function ensureMedia(anilistIds: number[]): Promise<void> {
  const missing = anilistIds.filter((id) => !getMediaByAnilistId(id));
  if (missing.length === 0) return;
  await refreshMediaMeta(missing).catch((error: unknown) => {
    logProblem("anilist", "Metadati della watchlist non disponibili", problemContext(error));
  });
}

/**
 * Una pagina della Watchlist (o di "Controlla traduzione"): una chiamata
 * `GET /library` da 50 con stato e ricerca, in cache 60 s (invalidata da ogni
 * scrittura); nella prima pagina anche i titoli della extra-watchlist di quello
 * stato. Il collegamento AniList delle righe è solo quello già in cache.
 */
export async function watchlistPage(
  user: User,
  filter: { state?: WatchlistState; query?: string; page?: number; cursor?: string },
): Promise<WatchlistPage> {
  const page = filter.cursor ? Math.max(2, filter.page ?? 2) : 1;
  const query = filter.query?.trim().slice(0, 100) ?? "";
  const key = `wl:${filter.state ?? "all"}:${page}:${filter.cursor ?? ""}:${query}`;
  let res;
  try {
    res = await cachedRead(
      user,
      key,
      () => libraryPage(callerOf(user), { status: filter.state ? STATE_TO_STATUS[filter.state] : undefined, query: query || undefined, page, cursor: filter.cursor }),
      TOTALLY.libraryPageTtlMs,
    );
  } catch (error) {
    if (error instanceof TotallyError && error.status === 409) throw new LibraryChangedError();
    throw error;
  }
  const rows: WatchlistRow[] = res.items
    .filter((i) => i.mediaType === "anime")
    .map((i) => ({
      key: `lib:${i.id}`,
      externalId: i.externalId,
      title: i.title ?? i.externalId,
      artworkUrl: i.artworkUrl ?? null,
      state: STATUS_TO_STATE[i.status],
      lastActivityAt: i.lastActivityAtUtc ?? null,
      anilistId: cachedReverse(i.externalId)?.anilistId,
      extraOnly: false,
    }));
  if (page === 1) {
    const extra = (await extraList(user)).filter((e) => isWatchlistState(e.state) && (!filter.state || e.state === filter.state));
    await ensureMedia(extra.map((e) => e.anilistId));
    const q = query.toLocaleLowerCase();
    for (const e of extra) {
      const m = getMediaByAnilistId(e.anilistId);
      const title = m?.title ?? `AniList #${e.anilistId}`;
      if (q && !title.toLocaleLowerCase().includes(q)) continue;
      rows.unshift({
        key: `extra:${e.anilistId}`,
        externalId: null,
        title,
        artworkUrl: m?.coverUrl ?? null,
        state: e.state as WatchlistState,
        lastActivityAt: e.updatedAtUtc ?? e.createdAtUtc ?? null,
        anilistId: e.anilistId,
        extraOnly: true,
      });
    }
  }
  return { rows, page, nextCursor: res.hasNextPage ? (res.nextCursor ?? null) : null, totalCount: res.totalCount ?? null };
}

// --- Scritture -------------------------------------------------------------------------

/** Dopo una scrittura: cache delle letture che la riguardano. */
function invalidateUser(user: { id: string }, externalId?: string | null): void {
  if (externalId) invalidateRead(user, entryKey(externalId));
  invalidateRead(user, "extra");
  invalidateRead(user, "summary");
  invalidateReadPrefix(user, "wl:");
  invalidateReadPrefix(user, "lookup:");
}

/** "On hold" su un titolo senza TMDB: la extra-watchlist non lo accetta (contratto v1.1 §4). */
export class OnHoldNotAllowedError extends Error {
  constructor() {
    super("On hold non disponibile per i titoli senza ID TMDB (solo su AniGate)");
    this.name = "OnHoldNotAllowedError";
  }
}

/** Errore che merita la coda di uscita: To:Tally (rete, timeout, 5xx, 429) o AniZip non raggiungibile. */
export function isTransientWrite(error: unknown): boolean {
  if (isTransient(error)) return true;
  if (!(error instanceof UpstreamError)) return false;
  return error.kind === "network" || error.kind === "timeout" || error.status === 429 || (error.status ?? 0) >= 500;
}

/**
 * Spostamento automatico (task 015, punto 2b): un titolo della extra-watchlist
 * che ora ha un collegamento passa nella libreria To:Tally con lo stesso stato
 * (se la serie non c'è già: altrimenti vale lo stato della serie) e lascia la
 * extra-watchlist. Una volta sola: dopo non è più nella extra-watchlist.
 */
async function moveExtraToLibrary(caller: Caller, user: { id: string }, anilistId: number, externalId: string, state: string): Promise<void> {
  if (isWatchlistState(state) && !(await libraryByCatalog(caller, externalId))) await addToLibrary(caller, externalId, STATE_TO_STATUS[state]);
  await deleteExtraWatchlist(caller, anilistId);
  invalidateUser(user, externalId);
}

/**
 * Prima di lasciare Completed (task 015, punto 1): To:Tally rimette sempre
 * `completed` quando tutti gli episodi regolari sono visti. Verso Watching,
 * On hold o Dropped si toglie la spunta all'ultimo episodio regolare uscito
 * (stagione più alta); verso Planned si tolgono tutte le spunte.
 */
async function leaveCompleted(caller: Caller, entry: LibraryItem, externalId: string, status: TotallyStatus): Promise<void> {
  if (entry.status !== "completed" || status === "completed" || !externalId.startsWith("tv:")) return;
  if (status === "planned") {
    await clearEpisodesWatched(caller, entry.id);
    return;
  }
  const last = await lastAiredRegularEpisode(caller, Number(externalId.slice(3)));
  if (!last) return;
  const watched = new Set(await watchedEpisodeIds(caller, entry.id));
  if (watched.has(last)) await setEpisodesWatched(caller, entry.id, [last], false);
}

/** Dove è finita una scrittura e, se diverso da quello chiesto, lo stato che To:Tally ha tenuto. */
export type Applied = { where: "library" | "extra"; actual?: WatchlistState };

/**
 * Applica uno stato (o "none" = rimuovi) su To:Tally. Usata anche dalla coda
 * di uscita. Titolo con collegamento: `POST /library` (409 → `by-catalog`) o
 * `PATCH status`, poi si rilegge la voce; rimozione = `DELETE` della voce.
 * Senza collegamento: extra-watchlist. Se il titolo era nella extra-watchlist e
 * ora è collegato, ne esce (punto 2b).
 */
export async function applyWatchlistState(
  caller: Caller, user: { id: string }, anilistId: number, state: string, automatic = false,
): Promise<Applied> {
  if (state !== "none" && !isWatchlistState(state)) throw new Error(`stato non valido: ${state}`);
  const mapping = await getMapping(caller, anilistId, { priority: "user" });
  if (noTmdb(mapping)) {
    if (automatic) {
      const current = (await getExtraWatchlist(caller)).find((e) => e.anilistId === anilistId)?.state;
      if (current === "watching" || current === "completed") {
        rememberTitleState(user, anilistId, null, current);
        invalidateRead(user, "extra");
        return { where: "extra" };
      }
    }
    if (state === "none") await deleteExtraWatchlist(caller, anilistId);
    else if (!isExtraState(state)) throw new OnHoldNotAllowedError();
    else await putExtraWatchlist(caller, anilistId, state);
    rememberTitleState(user, anilistId, null, state === "none" ? null : state);
    invalidateUser(user);
    return { where: "extra" };
  }
  const externalId = mapping.externalId as string;
  const inExtra = (await getExtraWatchlist(caller)).find((e) => e.anilistId === anilistId);
  const entry = await libraryByCatalog(caller, externalId);
  let actual: WatchlistState | null = null;
  if (state === "none") {
    if (entry) await deleteLibraryItem(caller, entry.id);
  } else {
    const status = STATE_TO_STATUS[state as WatchlistState];
    let item = entry;
    if (automatic && !item && inExtra?.state === "completed") {
      rememberTitleState(user, anilistId, null, "completed");
      invalidateUser(user, externalId);
      return { where: "library" };
    }
    if (!item) {
      const added = await addToLibrary(caller, externalId, status);
      item = added.item;
    }
    actual = STATUS_TO_STATE[item.status];
    if (item && item.status !== status && (!automatic || item.status !== "completed")) {
      if (!automatic) await leaveCompleted(caller, item, externalId, status);
      const after = await setLibraryStatus(caller, item.id, status) ?? await libraryByCatalog(caller, externalId);
      actual = STATUS_TO_STATE[after?.status ?? status];
    }
  }
  if (inExtra) {
    await deleteExtraWatchlist(caller, anilistId);
  }
  rememberTitleState(user, anilistId, externalId, actual);
  invalidateUser(user, externalId);
  return { where: "library", actual: actual && actual !== state ? actual : undefined };
}

/** Esito di una scrittura dell'utente, mostrato sotto il menu o sul controllo. */
export type WriteOutcome =
  | { result: "saved" }
  /** To:Tally ha tenuto un altro stato (es. Completed con tutti gli episodi visti). */
  | { result: "serverState"; state: WatchlistState }
  | { result: "localOnly" }
  | { result: "queued" }
  | { result: "needsConfirm" }
  | { result: "onHoldNotAllowed" }
  | { result: "error"; message: string };

function errorOutcome(error: unknown): WriteOutcome {
  if (error instanceof OnHoldNotAllowedError) return { result: "onHoldNotAllowed" };
  if (error instanceof TotallyError && error.problemTitle) return { result: "error", message: `${error.problemTitle} (HTTP ${error.status})` };
  return { result: "error", message: error instanceof Error ? error.message : String(error) };
}

/**
 * Rimozione di un titolo con ID TMDB: toglie la serie da To:Tally (anche
 * dall'app) con gli episodi visti, quindi sempre con conferma. Se la
 * traduzione non si può calcolare ora, si chiede conferma comunque.
 */
async function removalNeedsConfirm(user: User, anilistId: number): Promise<boolean> {
  const mapping = await mappingOf(user, anilistId, { priority: "user" }).catch(() => null);
  return !mapping || !noTmdb(mapping);
}

/** Azione dell'utente: scrive subito; se To:Tally non risponde, in coda. */
export async function setWatchlistState(
  user: User, anilistId: number, state: WatchlistState | "none", { confirmed = false, automatic = false } = {},
): Promise<WriteOutcome> {
  if (state === "none" && !confirmed && (await removalNeedsConfirm(user, anilistId))) return { result: "needsConfirm" };
  try {
    await mappingOf(user, anilistId, { priority: "user" });
    const applied = await applyWatchlistState(callerOf(user), user, anilistId, state, automatic);
    if (applied.actual) {
      if (!automatic) logProblem("totally", "To:Tally ha mantenuto un altro stato", { anilistId, state, actual: applied.actual });
      return { result: "serverState", state: applied.actual };
    }
    return { result: applied.where === "extra" ? "localOnly" : "saved" };
  } catch (error) {
    if (!isTransientWrite(error)) {
      logProblem("totally", "Stato di lista non salvato", { anilistId, state, ...problemContext(error) });
      return errorOutcome(error);
    }
    enqueue(user, "watchlist", { anilistId, state, automatic }, error);
    return { result: "queued" };
  }
}

// --- Episodi visti ---------------------------------------------------------------------

/**
 * Spunta di un episodio su To:Tally (`PUT episodes/watched`, `watched` true o
 * false). Titolo non in libreria: per segnarlo visto prima `POST /library`
 * con inProgress; per toglierlo non c'è niente da fare. Usata anche dalla coda.
 * Ritorna false se l'episodio non è tradotto (vale solo per le posizioni di AniGate).
 */
export async function markEpisodeWatched(caller: Caller, user: { id: string }, anilistId: number, episode: number, watched = true): Promise<boolean> {
  const mapping = await getMapping(caller, anilistId, { priority: "user" });
  const ep = mapping.episodes.find((e) => e.anilist === episode);
  if (!ep || noTmdb(mapping)) return false;
  const externalId = mapping.externalId as string;
  let entry = await libraryByCatalog(caller, externalId);
  if (!entry && watched) entry = (await addToLibrary(caller, externalId, "inProgress")).item;
  if (entry && (!watched || !(await watchedEpisodeIds(caller, entry.id)).includes(ep.trackingId))) {
    await setEpisodesWatched(caller, entry.id, [ep.trackingId], watched);
    // Il tracking può cambiare lo stato della serie in To:Tally.
    entry = await libraryByCatalog(caller, externalId);
  }
  rememberTitleState(user, anilistId, externalId, entry ? STATUS_TO_STATE[entry.status] : null);
  invalidateUser(user, externalId);
  return true;
}

/** Dal player: tracking dell'episodio visto, subito; in coda se To:Tally non risponde. */
export async function trackWatched(user: User, anilistId: number, episode: number): Promise<void> {
  try {
    await mappingOf(user, anilistId, { priority: "user" });
    await markEpisodeWatched(callerOf(user), user, anilistId, episode, true);
  } catch (error) {
    if (isTransientWrite(error)) enqueue(user, "watched", { anilistId, episode, watched: true }, error);
    else logProblem("totally", "Episodio non segnato come visto", { anilistId, episode, ...problemContext(error) });
  }
}

/**
 * Episodi tolti a mano dai visti, per gli episodi il cui pallino viene dalle
 * posizioni di AniGate (titoli senza TMDB, episodi non abbinati): chiave
 * `unwatched.<anilistId>` nelle impostazioni del modulo AniGate. Serve perché
 * `watchedAtUtc` di una posizione non torna mai null (contratto §1).
 */
const unwatchedKey = (anilistId: number) => `unwatched.${anilistId}`;

async function unwatchedOf(user: User, anilistId: number): Promise<Set<number>> {
  const value = await getUserSetting(user, unwatchedKey(anilistId));
  return new Set(Array.isArray(value) ? value.filter((n): n is number => Number.isInteger(n) && n > 0) : []);
}

async function setUnwatched(user: User, anilistId: number, episode: number, unwatched: boolean): Promise<void> {
  const set = await unwatchedOf(user, anilistId);
  if (unwatched === set.has(episode)) return;
  if (unwatched) set.add(episode);
  else set.delete(episode);
  await setUserSetting(user, unwatchedKey(anilistId), set.size > 0 ? [...set].sort((a, b) => a - b) : undefined);
}

/**
 * Controllo "Visto / Non visto" della lista episodi (task 014, punto 7):
 * episodio tradotto → spunta su To:Tally; altrimenti solo AniGate (posizioni e
 * `unwatched.<anilistId>`). Segnare visto mette anche `watchedAtUtc` nella
 * posizione (se non c'era); togliere lascia `watchedAtUtc` nella cronologia.
 */
export async function setEpisodeWatched(user: User, anilistId: number, episode: number, watched: boolean): Promise<WriteOutcome> {
  try {
    await mappingOf(user, anilistId, { priority: "user" });
    if (watched && await setWatchedPosition(user, anilistId, episode)) {
      await setWatchlistState(user, anilistId, "watching", { automatic: true });
    }
    const tracked = await markEpisodeWatched(callerOf(user), user, anilistId, episode, watched).catch((error: unknown) => {
      if (!isTransientWrite(error)) throw error;
      enqueue(user, "watched", { anilistId, episode, watched }, error);
      return "queued" as const;
    });
    if (tracked === "queued") {
      await flushProgress(user);
      return { result: "queued" };
    }
    if (!tracked) await setUnwatched(user, anilistId, episode, !watched);
    await flushProgress(user);
    return { result: tracked ? "saved" : "localOnly" };
  } catch (error) {
    logProblem("totally", "Spunta episodio non salvata", { anilistId, episode, watched, ...problemContext(error) });
    return errorOutcome(error);
  }
}

/**
 * Episodi visti di un anime per i pallini della pagina: per gli episodi
 * tradotti solo il tracking To:Tally (una spunta tolta nell'app sparisce anche
 * qui); per gli altri `watchedAtUtc` delle posizioni, meno quelli tolti a mano.
 * Legge solo la voce di quel titolo (`by-catalog`), mai la libreria intera.
 */
export async function watchedEpisodesFor(user: User, anilistId: number): Promise<Set<number>> {
  const positions = await positionsFor(user, anilistId);
  const unwatched = await unwatchedOf(user, anilistId).catch(() => new Set<number>());
  const byPosition = [...positions.values()].filter((p) => p.watchedAtUtc && !unwatched.has(p.episode)).map((p) => p.episode);
  const mapping = await mappingOf(user, anilistId).catch(() => null);
  if (!mapping || mapping.kind !== "tv" || noTmdb(mapping)) return new Set(byPosition);
  const entry = await entryFor(user, mapping.externalId as string);
  const watched = entry ? await watchedOf(user, entry) : new Set<string>();
  const translated = new Set(mapping.episodes.map((e) => e.anilist));
  return new Set([
    ...mapping.episodes.filter((e) => watched.has(e.trackingId)).map((e) => e.anilist),
    ...byPosition.filter((n) => !translated.has(n)),
  ]);
}

// --- Collega a mano (task 015, punto 2c) ------------------------------------------------

/**
 * Salva (o con null toglie) il collegamento manuale `tmdbLink.<anilistId>`,
 * ricalcola la traduzione e applica lo spostamento automatico (2b).
 */
export async function setManualLink(user: User, anilistId: number, externalId: string | null): Promise<WriteOutcome> {
  if (externalId !== null && !EXTERNAL_ID.test(externalId)) return { result: "error", message: "collegamento non valido" };
  try {
    await setUserSetting(user, tmdbLinkKey(anilistId), externalId ?? undefined);
    const mapping = await getMapping(callerOf(user), anilistId, { refresh: true, priority: "user", manual: externalId });
    invalidateUser(user, mapping.externalId);
    if (noTmdb(mapping)) forgetTitleLink(user, anilistId);
    else await getTitleState(user, anilistId);
    return { result: noTmdb(mapping) ? "localOnly" : "saved" };
  } catch (error) {
    logProblem("totally", "Collegamento manuale non salvato", { anilistId, ...problemContext(error) });
    return errorOutcome(error);
  }
}

// --- Titoli da collegare (task 015, punto 4) -----------------------------------------------

export type LinkProblem =
  | { kind: "notLinked"; anilistId: number; title: string; coverUrl: string | null; state: string }
  | { kind: "unmatched"; anilistId: number; title: string; coverUrl: string | null; mapping: Mapping };

/**
 * Titoli con un problema, senza calcoli nuovi: quelli della extra-watchlist
 * (non collegati a To:Tally, una lettura in cache breve) e le traduzioni già in
 * cache con episodi usciti non abbinati. Ordine: prima i non collegati, poi per titolo.
 */
export async function linkProblems(user: User): Promise<LinkProblem[]> {
  const extra = (await extraList(user)).filter((e) => isWatchlistState(e.state));
  await ensureMedia(extra.map((e) => e.anilistId));
  const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
  const notLinked: LinkProblem[] = extra
    .map((e) => {
      const m = getMediaByAnilistId(e.anilistId);
      return { kind: "notLinked" as const, anilistId: e.anilistId, title: m?.title ?? `AniList #${e.anilistId}`, coverUrl: m?.coverUrl ?? null, state: e.state };
    })
    .sort(byTitle);
  const unmatched: LinkProblem[] = cachedUnmatched()
    .map((mapping) => {
      const m = getMediaByAnilistId(mapping.anilistId);
      return { kind: "unmatched" as const, anilistId: mapping.anilistId, title: m?.title ?? `AniList #${mapping.anilistId}`, coverUrl: m?.coverUrl ?? null, mapping };
    })
    .sort(byTitle);
  return [...notLinked, ...unmatched];
}
