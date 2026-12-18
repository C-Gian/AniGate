import { z } from "zod";
import { ANIZIP_BASE_URL, TOTALLY } from "@/config/totally";
import { TOTALLY_OVERRIDES, type TotallyOverride } from "@/config/totally-overrides";
import { getFranchise } from "../anilist/api";
import { kvDelete, kvGet, kvSet } from "../cache";
import { fetchJson } from "../http";
import { getMediaByAnilistId } from "../media";
import { DAY } from "../time";
import { catalogSeason, catalogSeasons } from "./api";
import type { Caller } from "./client";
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

/** AniZip per id AniList (cache 7 giorni; errori mai in cache). */
export async function aniZipFor(anilistId: number): Promise<AniZipInfo> {
  const key = `totally:anizip:${anilistId}`;
  const cached = kvGet<AniZipInfo>(key);
  if (cached) return cached;
  const data = await fetchJson(`${ANIZIP_BASE_URL}/mappings?anilist_id=${anilistId}`, AniZipSchema, { timeoutMs: TOTALLY.aniZipTimeoutMs });
  const info = toInfo(data);
  kvSet(key, info, ANIZIP_TTL_MS);
  return info;
}

/** Prima voce AniList di un id TMDB secondo AniZip (`?themoviedb_id=`), o null. */
async function aniZipFirstAnilist(tmdbId: number): Promise<number | null> {
  const data = await fetchJson(`${ANIZIP_BASE_URL}/mappings?themoviedb_id=${tmdbId}`, AniZipSchema, { timeoutMs: TOTALLY.aniZipTimeoutMs });
  return data.mappings?.anilist_id ?? null;
}

function realDeps(caller: Caller): MappingDeps {
  return {
    aniZip: aniZipFor,
    seasons: async (tvId) => {
      const key = `totally:seasons:${tvId}`;
      const cached = kvGet<{ number: number; isSpecial: boolean | null }[]>(key);
      if (cached) return cached;
      const value = (await catalogSeasons(caller, tvId)).map((s) => ({ number: s.number, isSpecial: s.isSpecial ?? null }));
      kvSet(key, value, SEASON_TTL_MS);
      return value;
    },
    season: async (tvId, season) => {
      const key = `totally:season:${tvId}:${season}`;
      const cached = kvGet<TmdbEpisode[]>(key);
      if (cached) return cached;
      const value = (await catalogSeason(caller, tvId, season))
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

/**
 * Traduzione di un titolo, in `kv_cache` (`totally:map:<anilistId>`): 7 giorni
 * se l'anime è finito, 12 ore se in corso (o non noto). Errori mai in cache.
 * Richieste uguali in contemporanea fanno un solo calcolo.
 */
export async function getMapping(caller: Caller, anilistId: number, options: { refresh?: boolean } = {}): Promise<Mapping> {
  if (!options.refresh) {
    const cached = cachedMapping(anilistId);
    if (cached) return cached;
  }
  const running = inflight().get(anilistId);
  if (running) return running;
  const task = (async () => {
    if (options.refresh) kvDelete(`totally:anizip:${anilistId}`);
    const mapping = await computeMapping(anilistId, realDeps(caller));
    const finished = getMediaByAnilistId(anilistId)?.status === "FINISHED";
    kvSet(mappingKey(anilistId), mapping, finished ? TOTALLY.mapFinishedTtlMs : TOTALLY.mapAiringTtlMs);
    if (mapping.externalId) rememberReverse(mapping.externalId, anilistId);
    return mapping;
  })().finally(() => inflight().delete(anilistId));
  inflight().set(anilistId, task);
  return task;
}

// --- Al contrario: To:Tally → AniList ---------------------------------------------

const reverseKey = (externalId: string) => `totally:rev:${externalId}`;
type Reverse = { ids: number[]; complete: boolean };

/** Ogni traduzione calcolata arricchisce l'indice inverso (senza segnarlo completo). */
function rememberReverse(externalId: string, anilistId: number): void {
  const current = kvGet<Reverse>(reverseKey(externalId));
  if (current?.ids.includes(anilistId)) return;
  kvSet(reverseKey(externalId), { ids: [...(current?.ids ?? []), anilistId], complete: current?.complete ?? false }, ANIZIP_TTL_MS);
}

/** Indice inverso così com'è in cache: id AniList noti e se la catena è già stata visitata. */
export function reverseIds(externalId: string): Reverse {
  return kvGet<Reverse>(reverseKey(externalId)) ?? { ids: [], complete: false };
}

/** Prima voce AniList di un titolo TMDB secondo AniZip (cache 7 giorni), o null. */
export async function firstAnilistFor(externalId: string): Promise<number | null> {
  const tmdbId = Number(externalId.split(":")[1]);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;
  const key = `totally:anizip-tmdb:${tmdbId}`;
  const cached = kvGet<{ id: number | null }>(key);
  if (cached) return cached.id;
  const id = await aniZipFirstAnilist(tmdbId);
  kvSet(key, { id }, ANIZIP_TTL_MS);
  if (id) rememberReverse(externalId, id);
  return id;
}

type ReverseInflight = { __anigateTotallyReverse?: Map<string, Promise<number[]>> };
const reverseInflight = () => ((globalThis as typeof globalThis & ReverseInflight).__anigateTotallyReverse ??= new Map());

/**
 * Titoli AniList di un titolo TMDB (blocco D, punto 7), nell'ordine della catena:
 * AniZip `?themoviedb_id=` dà la prima voce AniList; da lì la catena
 * prequel/sequel di "Seasons & related"; si tengono le voci con lo stesso
 * `externalId`. Indice inverso in `kv_cache` (7 giorni). Un solo calcolo per titolo alla volta.
 */
export function completeReverse(externalId: string): Promise<number[]> {
  const cached = reverseIds(externalId);
  if (cached.complete) return Promise.resolve(cached.ids);
  const running = reverseInflight().get(externalId);
  if (running) return running;
  const task = (async () => {
    const first = await firstAnilistFor(externalId);
    if (!first) return reverseIds(externalId).ids;
    const chain = await getFranchise(first);
    const ordered = [...chain].sort((a, b) => (a.startDate ?? "9999").localeCompare(b.startDate ?? "9999"));
    const ids: number[] = [];
    for (const item of ordered.length > 0 ? ordered : [{ anilistId: first }]) {
      const info = await aniZipFor(item.anilistId).catch(() => null);
      const override = TOTALLY_OVERRIDES[item.anilistId];
      const isMovie = (info?.type ?? "").toUpperCase() === "MOVIE";
      const ext = override?.externalId ?? (info?.tmdbId ? `${isMovie ? "movie" : "tv"}:${info.tmdbId}` : null);
      if (ext === externalId) ids.push(item.anilistId);
    }
    const merged = [...ids, ...reverseIds(externalId).ids.filter((id) => !ids.includes(id))];
    kvSet(reverseKey(externalId), { ids: merged, complete: true }, ANIZIP_TTL_MS);
    return merged;
  })().finally(() => reverseInflight().delete(externalId));
  reverseInflight().set(externalId, task);
  return task;
}
