import { callerOf, type User } from "./account/sessions";
import { kvGet, kvSet } from "./cache";
import { logProblem, problemContext } from "./log";
import { nowIso } from "./time";
import { libraryPage } from "./totally/api";
import { inCatalogQueue, TotallyError } from "./totally/client";
import { cachedMapping, cachedReverse, EXTERNAL_ID, reverseAnilist } from "./totally/mapping";
import type { TotallyStatus } from "./totally/schemas";
import { isWatchlistState, type WatchlistState } from "@/lib/watchlist-states";

export type TitleState = { state: WatchlistState | null; extraOnly: boolean };
export const STATUS_TO_STATE: Record<TotallyStatus, WatchlistState> = {
  inProgress: "watching",
  planned: "planning",
  completed: "completed",
  onHold: "onhold",
  dropped: "dropped",
};

const FRESH_MS = 5 * 60_000;
const KEEP_MS = 7 * 24 * 60 * 60_000;
const RETRY_MS = 30_000;
type Index = {
  at: string | null;
  library: Record<string, WatchlistState | null>;
  extra: Record<number, WatchlistState | null>;
  reverse: Record<number, string>;
  links: Record<number, string | null>;
};
type Edit = (index: Index) => void;
type Refresh = { edits: Edit[]; task: Promise<void> };
const holder = globalThis as typeof globalThis & {
  __anigateWatchlistIndex?: {
    refreshes: Map<string, Refresh>;
    retryAt: Map<string, number>;
    reversing: Set<string>;
    resolvingByUser: Map<string, number>;
  };
};
const { refreshes, retryAt, reversing, resolvingByUser } = holder.__anigateWatchlistIndex ??= {
  refreshes: new Map(), retryAt: new Map(), reversing: new Set(), resolvingByUser: new Map(),
};

const emptyIndex = (): Index => ({ at: null, library: {}, extra: {}, reverse: {}, links: {} });
const keyOf = (userId: string) => `totally:status-index:${userId}`;
const load = (id: string) => kvGet<Index>(keyOf(id)) ?? emptyIndex();
const store = (id: string, index: Index) => kvSet(keyOf(id), index, KEEP_MS);

function update(id: string, edit: Edit) {
  const index = load(id);
  edit(index);
  store(id, index);
  refreshes.get(id)?.edits.push(edit);
}

/** Aggiorna la voce dopo una lettura puntuale o dopo una scrittura confermata. */
export function rememberTitleState(user: { id: string }, anilistId: number, externalId: string | null, state: WatchlistState | null) {
  update(user.id, (index) => {
    index.links[anilistId] = externalId;
    if (externalId) {
      index.library[externalId] = state;
      delete index.extra[anilistId];
    } else {
      index.extra[anilistId] = state;
    }
  });
}

export function forgetTitleLink(user: User, anilistId: number) {
  update(user.id, (index) => { delete index.links[anilistId]; });
}

/** Solo dati locali. Ogni ID visibile può usare anche una traduzione diretta recente. */
export function visibleTitleStates(user: User, ids: number[]) {
  const index = load(user.id);
  const states: Record<number, TitleState> = {};
  for (const id of ids) {
    const mapping = cachedMapping(id);
    // I collegamenti manuali nell'indice sono specifici dell'account.
    const direct = mapping?.source === "manual" ? undefined : mapping?.externalId;
    const ownLink = index.links[id];
    const externalId = ownLink !== undefined ? ownLink : direct !== undefined ? direct : index.reverse[id];
    const extra = index.extra[id];
    if (externalId && Object.hasOwn(index.library, externalId)) {
      const state = index.library[externalId];
      states[id] = extra && !state ? { state: extra, extraOnly: true } : { state, extraOnly: false };
    } else if (extra !== undefined || externalId === null) {
      states[id] = { state: extra ?? null, extraOnly: !!extra || !externalId };
    } else if (externalId && index.at) {
      states[id] = { state: null, extraOnly: false };
    }
  }
  const refresh = (!index.at || Date.now() - Date.parse(index.at) >= FRESH_MS)
    && (retryAt.get(user.id) ?? 0) <= Date.now();
  return { states, refresh: refresh && !refreshes.has(user.id), pending: refresh || !!resolvingByUser.get(user.id) };
}

async function readLibrary(user: User) {
  const caller = callerOf(user);
  const library: Index["library"] = {};
  const seen = new Set<string>();
  let cursor: string | undefined;
  let page = 1;
  do {
    const result = await libraryPage(caller, { page, cursor, pageSize: 50 });
    for (const item of result.items) {
      if (item.mediaType === "anime" && item.provider === "tmdb" && EXTERNAL_ID.test(item.externalId)) {
        library[item.externalId] = STATUS_TO_STATE[item.status];
      }
    }
    if (!result.hasNextPage) break;
    cursor = result.nextCursor ?? undefined;
    if (!cursor || seen.has(cursor)) throw new Error("Cursore della libreria To:Tally non valido");
    seen.add(cursor);
    page++;
  } while (cursor);
  return library;
}

function resolveMissing(userId: string, externalIds: string[]) {
  for (const externalId of externalIds) {
    const key = `${userId}:${externalId}`;
    if (reversing.has(key)) continue;
    reversing.add(key);
    resolvingByUser.set(userId, (resolvingByUser.get(userId) ?? 0) + 1);
    void inCatalogQueue("lazy", () => reverseAnilist(externalId)).then(() => {
      const id = cachedReverse(externalId, { localFallback: false })?.anilistId;
      if (id) update(userId, (index) => {
        if (index.library[externalId]) index.reverse[id] = externalId;
      });
    }).catch(() => undefined).finally(() => {
      reversing.delete(key);
      const remaining = (resolvingByUser.get(userId) ?? 1) - 1;
      if (remaining) resolvingByUser.set(userId, remaining);
      else resolvingByUser.delete(userId);
    });
  }
}

export function refreshTitleStates(user: User, readExtra: () => Promise<{ anilistId: number; state: string }[]>): Promise<void> {
  const running = refreshes.get(user.id);
  if (running) return running.task;
  if (!visibleTitleStates(user, []).refresh) return Promise.resolve();
  const edits: Edit[] = [];
  const task = (async () => {
    const libraryRequest = readLibrary(user).catch((error: unknown) => {
      if (error instanceof TotallyError && error.status === 409) return readLibrary(user);
      throw error;
    });
    const [library, extras] = await Promise.all([libraryRequest, readExtra()]);
    const previous = load(user.id);
    const index: Index = { at: nowIso(), library, extra: {}, reverse: {}, links: previous.links };
    for (const { anilistId, state } of extras) if (isWatchlistState(state)) index.extra[anilistId] = state;
    const missing: string[] = [];
    for (const externalId of Object.keys(library)) {
      const reverse = cachedReverse(externalId, { localFallback: false });
      if (reverse?.anilistId) index.reverse[reverse.anilistId] = externalId;
      if (!reverse) missing.push(externalId);
    }
    for (const edit of edits) edit(index);
    store(user.id, index);
    retryAt.delete(user.id);
    resolveMissing(user.id, missing);
  })().catch((error: unknown) => {
    retryAt.set(user.id, Date.now() + RETRY_MS);
    logProblem("totally", "Indice degli stati To:Tally non aggiornato", problemContext(error));
  }).finally(() => refreshes.delete(user.id));
  refreshes.set(user.id, { edits, task });
  return task;
}
