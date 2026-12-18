import { z } from "zod";
import { ANIZIP_BASE_URL, TOTALLY } from "@/config/totally";
import { TOTALLY_OVERRIDES, type TotallyOverride } from "@/config/totally-overrides";
import { kvDelete, kvGet, kvSet } from "../cache";
import { fetchJson, UpstreamError } from "../http";
import { getMediaByAnilistId } from "../media";
import { DAY } from "../time";
import { catalogSeason, catalogSeasons } from "./api";
import type { Caller, CatalogPriority } from "./client";
import type { CatalogEpisode } from "./schemas";

/**
 * Traduttore AniList ↔ To:Tally (task 013, blocco D). To:Tally identifica gli
 * anime con TMDB (`tv:<id>` / `movie:<id>`) e gli episodi con un `trackingId`;
 * AniGate con l'id AniList e il numero di episodio. AniZip dà l'id TMDB e le
 * date di uscita degli episodi AniList, numerati come TVDB (non TMDB): la
 * corrispondenza degli episodi si fa con le date.
 */

export type MappedEpisode = { anilist: number; season: number; episode: number; trackingId: string };
export type MappingStatus = "green" | "yellow" | "red";
/** Motivo del semaforo (tradotto nella pagina "Controlla traduzione"). */
export type MappingReason = "noTmdb" | "movie" | "notAired" | "allMatched" | "partial" | "noneMatched" | "override";

export type Mapping = {
  anilistId: number;
  kind: "tv" | "movie" | "none";
  externalId: string | null;
  episodes: MappedEpisode[];
  unmatched: number[];
  status: MappingStatus;
  reason: MappingReason;
};

/** Episodio AniList secondo AniZip: numero, data di uscita (YYYY-MM-DD) e stagione TVDB. */
export type AniListEpisode = { n: number; airDate: string | null; tvdbSeason: number | null };
/** Episodio TMDB del catalogo To:Tally. */
export type TmdbEpisode = { season: number; episode: number; trackingId: string; airDate: string | null };

const dayNumber = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
};

/** Data YYYY-MM-DD di un episodio del catalogo; null senza mese o giorno. */
export function tmdbAirDate(ep: Pick<CatalogEpisode, "airDate">): string | null {
  const a = ep.airDate;
  if (!a || !a.month || !a.day) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${a.year}-${p(a.month)}-${p(a.day)}`;
}

/**
 * Abbinamento per data (blocco D, punto 3). Per ogni episodio AniList con data,
 * in ordine di numero: candidati TMDB non ancora usati a ±1 giorno; vince il più
 * vicino e, a pari distanza, quello con numero più basso (così due episodi
 * nello stesso giorno si abbinano in ordine). Nessun candidato → `unmatched`.
 * Mai due abbinamenti sullo stesso episodio TMDB (`used`, condiviso tra stagioni).
 */
export function matchByDate(
  anilist: AniListEpisode[],
  tmdb: TmdbEpisode[],
  used: Set<string> = new Set(),
): { matched: MappedEpisode[]; unmatched: number[] } {
  const matched: MappedEpisode[] = [];
  const unmatched: number[] = [];
  const dated = tmdb.filter((t) => t.airDate !== null).map((t) => ({ ...t, day: dayNumber(t.airDate as string) }));
  for (const ep of [...anilist].filter((e) => e.airDate !== null).sort((a, b) => a.n - b.n)) {
    const day = dayNumber(ep.airDate as string);
    const best = dated
      .filter((t) => !used.has(t.trackingId) && Math.abs(t.day - day) <= 1)
      .sort((a, b) => Math.abs(a.day - day) - Math.abs(b.day - day) || a.season - b.season || a.episode - b.episode)[0];
    if (!best) {
      unmatched.push(ep.n);
      continue;
    }
    used.add(best.trackingId);
    matched.push({ anilist: ep.n, season: best.season, episode: best.episode, trackingId: best.trackingId });
  }
  return { matched, unmatched };
}

export type AniZipInfo = { tmdbId: number | null; type: string | null; episodes: AniListEpisode[] };

export type MappingDeps = {
  aniZip: (anilistId: number) => Promise<AniZipInfo>;
  /** Stagioni regolari e speciali della serie TMDB. */
  seasons: (tvId: number) => Promise<{ number: number; isSpecial?: boolean | null }[]>;
  season: (tvId: number, season: number) => Promise<TmdbEpisode[]>;
  override?: (anilistId: number) => TotallyOverride | undefined;
  /** Oggi (YYYY-MM-DD): gli episodi con data futura non sono ancora usciti. */
  today?: string;
};

const statusOf = (matched: number, aired: number): MappingStatus => (matched === aired ? "green" : matched > 0 ? "yellow" : "red");

/** Calcolo della traduzione di un titolo AniList (senza cache). */
export async function computeMapping(anilistId: number, deps: MappingDeps): Promise<Mapping> {
  const info = await deps.aniZip(anilistId);
  const override = deps.override?.(anilistId);
  const isMovie = (info.type ?? "").toUpperCase() === "MOVIE";
  const externalId = override?.externalId ?? (info.tmdbId ? `${isMovie ? "movie" : "tv"}:${info.tmdbId}` : null);
  const base = { anilistId, externalId, episodes: [] as MappedEpisode[], unmatched: [] as number[] };
  if (!externalId) return { ...base, kind: "none", status: "red", reason: "noTmdb" };
  if (externalId.startsWith("movie:")) return { ...base, kind: "movie", status: "green", reason: "movie" };

  const tvId = Number(externalId.slice(3));
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  // Episodi senza data o con data futura: non ancora usciti, non contano.
  const aired = info.episodes.filter((e) => e.airDate !== null && e.airDate <= today);
  if (aired.length === 0) return { ...base, kind: "tv", status: "green", reason: "notAired" };

  if (override) {
    const eps = await deps.season(tvId, override.season);
    const episodes: MappedEpisode[] = [];
    const unmatched: number[] = [];
    for (const a of aired.sort((x, y) => x.n - y.n)) {
      const t = eps.find((e) => e.episode === override.firstEpisode + a.n - 1);
      if (t) episodes.push({ anilist: a.n, season: t.season, episode: t.episode, trackingId: t.trackingId });
      else unmatched.push(a.n);
    }
    return { ...base, kind: "tv", episodes, unmatched, status: statusOf(episodes.length, aired.length), reason: "override" };
  }

  // Stagione TVDB più frequente tra gli episodi AniList: si prova prima la stagione TMDB con lo stesso numero.
  const counts = new Map<number, number>();
  for (const e of aired) if (e.tvdbSeason !== null) counts.set(e.tvdbSeason, (counts.get(e.tvdbSeason) ?? 0) + 1);
  const tvdbSeason = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  const regular = (await deps.seasons(tvId)).filter((s) => s.number > 0 && !s.isSpecial).map((s) => s.number);
  const order = [...regular.filter((n) => n === tvdbSeason), ...regular.filter((n) => n !== tvdbSeason).sort((a, b) => a - b)];

  const used = new Set<string>();
  const episodes: MappedEpisode[] = [];
  let pending = aired;
  for (const season of order) {
    if (pending.length === 0) break;
    const result = matchByDate(pending, await deps.season(tvId, season), used);
    episodes.push(...result.matched);
    pending = pending.filter((e) => result.unmatched.includes(e.n));
  }
  episodes.sort((a, b) => a.anilist - b.anilist);
  const status = statusOf(episodes.length, aired.length);
  return {
    ...base,
    kind: "tv",
    episodes,
    unmatched: pending.map((e) => e.n).sort((a, b) => a - b),
    status,
    reason: status === "green" ? "allMatched" : status === "yellow" ? "partial" : "noneMatched",
  };
}

// --- Dipendenze reali, con cache ----------------------------------------------------

const AniZipEpisodeSchema = z.object({
  airDate: z.string().nullish(),
  seasonNumber: z.number().int().nullish(),
});
const AniZipSchema = z.object({
  mappings: z
    .object({
      anilist_id: z.coerce.number().int().nullish(),
      themoviedb_id: z.union([z.number(), z.string()]).nullish(),
      type: z.string().nullish(),
    })
    .nullish(),
  episodes: z.record(z.string(), z.unknown()).nullish(),
});

const ANIZIP_TTL_MS = 7 * DAY;
const SEASON_TTL_MS = 12 * 60 * 60_000;

function toInfo(data: z.infer<typeof AniZipSchema>): AniZipInfo {
  const raw = data.mappings?.themoviedb_id;
  const tmdbId = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  const episodes: AniListEpisode[] = [];
  for (const [key, value] of Object.entries(data.episodes ?? {})) {
    if (!/^\d+$/.test(key)) continue; // speciali ("S1"...) esclusi
    const ep = AniZipEpisodeSchema.safeParse(value);
    if (!ep.success) continue;
    const airDate = ep.data.airDate && /^\d{4}-\d{2}-\d{2}/.test(ep.data.airDate) ? ep.data.airDate.slice(0, 10) : null;
    episodes.push({ n: Number(key), airDate, tvdbSeason: ep.data.seasonNumber ?? null });
  }
  return { tmdbId: Number.isInteger(tmdbId) && (tmdbId as number) > 0 ? tmdbId : null, type: data.mappings?.type ?? null, episodes };
}

/** AniZip non conosce l'id (404): risultato negativo valido, in cache come gli altri (task 014). */
const isNotFound = (error: unknown) => error instanceof UpstreamError && error.status === 404;

/**
 * AniZip per id AniList (cache 7 giorni). Task 014: anche il 404 ("AniZip non
 * conosce questo titolo") va in cache, come titolo senza TMDB; gli errori di
 * rete, i 5xx e i 429 mai.
 */
export async function aniZipFor(anilistId: number): Promise<AniZipInfo> {
  const key = `totally:anizip:${anilistId}`;
  const cached = kvGet<AniZipInfo>(key);
  if (cached) return cached;
  let info: AniZipInfo;
  try {
    info = toInfo(await fetchJson(`${ANIZIP_BASE_URL}/mappings?anilist_id=${anilistId}`, AniZipSchema, { timeoutMs: TOTALLY.aniZipTimeoutMs }));
  } catch (error) {
    if (!isNotFound(error)) throw error;
    info = { tmdbId: null, type: null, episodes: [] };
  }
  kvSet(key, info, ANIZIP_TTL_MS);
  return info;
}

function realDeps(caller: Caller, priority: CatalogPriority): MappingDeps {
  return {
    aniZip: aniZipFor,
    seasons: async (tvId) => {
      const key = `totally:seasons:${tvId}`;
      const cached = kvGet<{ number: number; isSpecial: boolean | null }[]>(key);
      if (cached) return cached;
      const value = (await catalogSeasons(caller, tvId, priority)).map((s) => ({ number: s.number, isSpecial: s.isSpecial ?? null }));
      kvSet(key, value, SEASON_TTL_MS);
      return value;
    },
    season: async (tvId, season) => {
      const key = `totally:season:${tvId}:${season}`;
      const cached = kvGet<TmdbEpisode[]>(key);
      if (cached) return cached;
      const value = (await catalogSeason(caller, tvId, season, priority))
        .filter((e) => !e.isSpecial && e.seasonNumber > 0)
        .map((e) => ({ season: e.seasonNumber, episode: e.episodeNumber, trackingId: e.trackingId, airDate: tmdbAirDate(e) }));
      kvSet(key, value, SEASON_TTL_MS);
      return value;
    },
    override: (id) => TOTALLY_OVERRIDES[id],
  };
}

type Inflight = { __anigateTotallyMaps?: Map<number, Promise<Mapping>> };
const inflight = () => ((globalThis as typeof globalThis & Inflight).__anigateTotallyMaps ??= new Map());

export const mappingKey = (anilistId: number) => `totally:map:${anilistId}`;

/** Traduzione già in cache (senza rete), se c'è. */
export function cachedMapping(anilistId: number): Mapping | undefined {
  return kvGet<Mapping>(mappingKey(anilistId));
}

/** Traduzione in calcolo in questo momento (pagina "Controlla traduzione": "in calcolo"). */
export function mappingRunning(anilistId: number): boolean {
  return inflight().has(anilistId);
}

/**
 * Traduzione di un titolo, in `kv_cache` (`totally:map:<anilistId>`, nel file
 * SQLite: sopravvive ai riavvii): 7 giorni se l'anime è finito o non ha TMDB
 * (negativo valido, task 014), 12 ore se in corso (o non noto). Errori mai in
 * cache. Richieste uguali in contemporanea fanno un solo calcolo.
 *
 * `priority` (task 014): "user" (default) per le scritture e il titolo aperto,
 * che passano davanti; "lazy" per i calcoli chiesti a gruppi dalle pagine a
 * elenco (al massimo 30 richieste al minuto al catalogo).
 */
export async function getMapping(caller: Caller, anilistId: number, options: { refresh?: boolean; priority?: CatalogPriority } = {}): Promise<Mapping> {
  if (!options.refresh) {
    const cached = cachedMapping(anilistId);
    if (cached) return cached;
  }
  const running = inflight().get(anilistId);
  if (running) return running;
  const task = (async () => {
    if (options.refresh) kvDelete(`totally:anizip:${anilistId}`);
    const mapping = await computeMapping(anilistId, realDeps(caller, options.priority ?? "user"));
    const long = mapping.kind === "none" || getMediaByAnilistId(anilistId)?.status === "FINISHED";
    kvSet(mappingKey(anilistId), mapping, long ? TOTALLY.mapFinishedTtlMs : TOTALLY.mapAiringTtlMs);
    if (mapping.externalId) rememberSeason(mapping.externalId, anilistId);
    return mapping;
  })().finally(() => inflight().delete(anilistId));
  inflight().set(anilistId, task);
  return task;
}

/**
 * Titoli AniList già tradotti verso una serie TMDB (`totally:seasons-of:<externalId>`,
 * 7 giorni): si riempie solo quando un titolo viene tradotto, mai con un calcolo di massa.
 */
const seasonsOfKey = (externalId: string) => `totally:seasons-of:${externalId}`;

function rememberSeason(externalId: string, anilistId: number): void {
  const ids = kvGet<number[]>(seasonsOfKey(externalId)) ?? [];
  if (!ids.includes(anilistId)) kvSet(seasonsOfKey(externalId), [...ids, anilistId], ANIZIP_TTL_MS);
}

/** Titoli AniList noti (senza rete) di una serie TMDB: quello di AniZip, poi quelli già tradotti. */
export function knownAnilistIds(externalId: string): number[] {
  const first = cachedReverse(externalId)?.anilistId;
  return [...new Set([...(first ? [first] : []), ...(kvGet<number[]>(seasonsOfKey(externalId)) ?? [])])];
}

/** Collegamento inverso in calcolo in questo momento. */
export function reverseRunning(externalId: string): boolean {
  return reverseInflight().has(externalId);
}

type LazyPending = { __anigateTotallyLazy?: Set<string> };
const lazyPending = () => ((globalThis as typeof globalThis & LazyPending).__anigateTotallyLazy ??= new Set());

/** Voce della libreria in attesa nella coda "lazy" di "Calcola questa pagina". */
export function lazyPendingHas(externalId: string): boolean {
  return lazyPending().has(externalId);
}

/**
 * "Controlla traduzione" (task 014): traduzione di una voce della libreria,
 * AniZip (titolo AniList) e poi catalogo. "user" = pulsante della riga,
 * subito; "lazy" = "Calcola questa pagina", in background nella coda lazy.
 */
export async function translateLibraryEntry(caller: Caller, externalId: string, options: { refresh?: boolean; priority?: CatalogPriority } = {}): Promise<Mapping | null> {
  const anilistId = await reverseAnilist(externalId, { refresh: options.refresh });
  if (!anilistId) return null;
  return getMapping(caller, anilistId, { refresh: options.refresh, priority: options.priority });
}

/** "Calcola questa pagina": le voci partono una alla volta in background, mai in blocco sulla pagina. */
export function translateInBackground(caller: Caller, externalIds: string[]): void {
  const todo = externalIds.filter((id) => !lazyPending().has(id));
  for (const id of todo) lazyPending().add(id);
  void (async () => {
    for (const id of todo) {
      try {
        await translateLibraryEntry(caller, id, { priority: "lazy" });
      } catch (error) {
        console.warn(`[mapping] traduzione di ${id} non calcolata: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        lazyPending().delete(id);
      }
    }
  })();
}

// --- Al contrario: To:Tally → AniList ---------------------------------------------

const reverseKey = (externalId: string) => `totally:rev:${externalId}`;
const ReverseSchema = z.object({ anilistId: z.number().int().positive().nullable() });
type Reverse = z.infer<typeof ReverseSchema>;

/**
 * Titolo AniList di una voce della libreria già in cache (senza rete).
 * `{ anilistId: null }` = negativo valido (AniZip non lo conosce);
 * `undefined` = mai calcolato. Le voci di prima del task 014 (altra forma) non valgono.
 */
export function cachedReverse(externalId: string): Reverse | undefined {
  const parsed = ReverseSchema.safeParse(kvGet<unknown>(reverseKey(externalId)));
  return parsed.success ? parsed.data : undefined;
}

type ReverseInflight = { __anigateTotallyRev?: Map<string, Promise<number | null>> };
const reverseInflight = () => ((globalThis as typeof globalThis & ReverseInflight).__anigateTotallyRev ??= new Map());

/** `tv:<id>` o `movie:<id>` di TMDB. */
export const EXTERNAL_ID = /^(tv|movie):[1-9]\d{0,9}$/;

/**
 * Titolo AniList di una voce della libreria (task 014): AniZip
 * `?themoviedb_id=` dà una sola voce AniList, di solito la prima stagione.
 * In `kv_cache` (`totally:rev:<externalId>`) per 7 giorni, anche il negativo
 * (404 di AniZip o nessun AniList); errori di rete, 5xx e 429 mai. Si calcola
 * solo per un titolo mostrato o aperto, mai per tutta la libreria.
 */
export function reverseAnilist(externalId: string, options: { refresh?: boolean } = {}): Promise<number | null> {
  if (options.refresh) kvDelete(reverseKey(externalId));
  const cached = cachedReverse(externalId);
  if (cached) return Promise.resolve(cached.anilistId);
  const running = reverseInflight().get(externalId);
  if (running) return running;
  const task = (async () => {
    let anilistId: number | null = null;
    if (EXTERNAL_ID.test(externalId)) {
      try {
        const data = await fetchJson(`${ANIZIP_BASE_URL}/mappings?themoviedb_id=${externalId.split(":")[1]}`, AniZipSchema, {
          timeoutMs: TOTALLY.aniZipTimeoutMs,
        });
        const id = data.mappings?.anilist_id;
        anilistId = id && id > 0 ? id : null;
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    }
    kvSet(reverseKey(externalId), { anilistId }, ANIZIP_TTL_MS);
    return anilistId;
  })().finally(() => reverseInflight().delete(externalId));
  reverseInflight().set(externalId, task);
  return task;
}
