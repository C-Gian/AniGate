import { searchLocalCatalog } from "../catalog";
import { upsertMany, upsertMedia } from "../media";
import { DAY, HOUR } from "../time";
import * as Q from "./queries";
import {
  AiredDataSchema,
  DetailDataSchema,
  GenresDataSchema,
  HeroDataSchema,
  ListDataSchema,
  ScheduleDataSchema,
  SearchDataSchema,
  StudioMediaDataSchema,
  TagsDataSchema,
  TrendsDataSchema,
  type CardRaw,
  type DetailRaw,
} from "./schemas";
import { AniListError, anilistQuery, type AniListDeps } from "./transport";
import type {
  AiringItem,
  HeroItem,
  MediaCardData,
  MediaDetailData,
  Season,
  SearchFilters,
  SearchResult,
  Sort,
} from "./types";

const toIso = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString();

/** "YYYY", "YYYY-MM" o "YYYY-MM-DD" da una data AniList parziale. */
function fuzzyDate(d: { year: number | null; month: number | null; day: number | null } | null): string | null {
  if (d?.year == null) return null;
  const parts = [d.year, d.month, d.month != null ? d.day : null].filter((n): n is number => n != null);
  return parts.map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, "0"))).join("-");
}

export function toCard(raw: CardRaw): MediaCardData {
  return {
    anilistId: raw.id,
    title: raw.title.english ?? raw.title.romaji ?? `#${raw.id}`,
    coverUrl: raw.coverImage?.large ?? null,
    format: raw.format,
    status: raw.status,
    episodes: raw.episodes,
    season: raw.season,
    seasonYear: raw.seasonYear,
    startDate: fuzzyDate(raw.startDate),
    score: raw.averageScore,
    genres: (raw.genres ?? []).filter((g): g is string => typeof g === "string"),
    nextEpisode: raw.nextAiringEpisode
      ? { episode: raw.nextAiringEpisode.episode, airingAt: toIso(raw.nextAiringEpisode.airingAt) }
      : null,
  };
}

/** Testo semplice da una descrizione AniList (che può contenere HTML). */
export function plainText(html: string | null): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Titoli degli episodi da `streamingEpisodes` ("Episode 12 - Titolo"): solo
 * quelli da cui si ricava il numero. Le miniature non si usano: stanno su host
 * diversi da quello ammesso per le immagini (SPEC §9).
 */
export function episodeTitles(items: ({ title: string | null } | null)[] | null | undefined): Record<number, string> {
  const out: Record<number, string> = {};
  for (const item of items ?? []) {
    const m = item?.title?.match(/^\s*(?:Episode|Ep\.?)\s*(\d+)\s*[-–:]\s*(.+?)\s*$/i);
    if (m && !out[Number(m[1])]) out[Number(m[1])] = m[2];
  }
  return out;
}

function toDetail(raw: DetailRaw): MediaDetailData {
  return {
    ...toCard(raw),
    bannerUrl: raw.bannerImage,
    description: plainText(raw.description),
    studios: (raw.studios?.nodes ?? []).flatMap((n) => (n ? [n.name] : [])),
    duration: raw.duration,
    favourites: raw.favourites,
    episodeTitles: episodeTitles(raw.streamingEpisodes),
    relations: (raw.relations?.edges ?? []).flatMap((e) =>
      e?.node && e.node.type === "ANIME" && !e.node.isAdult
        ? [{ relationType: e.relationType ?? "OTHER", media: toCard(e.node) }]
        : [],
    ),
    recommendations: (raw.recommendations?.nodes ?? []).flatMap((n) =>
      n?.mediaRecommendation && !n.mediaRecommendation.isAdult ? [toCard(n.mediaRecommendation)] : [],
    ),
  };
}

/** Stagione corrente secondo i trimestri degli anime: gen/apr/lug/ott. */
export function currentSeason(date = new Date()): { season: Season; year: number } {
  const m = date.getUTCMonth();
  const season: Season = m < 3 ? "WINTER" : m < 6 ? "SPRING" : m < 9 ? "SUMMER" : "FALL";
  return { season, year: date.getUTCFullYear() };
}

const floorHourUnix = (ms: number) => Math.floor(ms / HOUR) * (HOUR / 1000);

export const SEARCH_PAGE_SIZE = 24;

/** Ordinamento effettivo: quello scelto, altrimenti pertinenza con un testo e popolarità senza. */
export function effectiveSort(filters: SearchFilters): Sort {
  const q = filters.q?.trim();
  if (filters.sort && (filters.sort !== "SEARCH_MATCH" || q)) return filters.sort;
  return q ? "SEARCH_MATCH" : "POPULARITY_DESC";
}

/** Totale "aperto": AniList non dà il totale vero, si conosce solo il minimo. */
function openTotal(page: number, count: number, hasNextPage: boolean): Pick<SearchResult, "total" | "totalExact" | "lastPage"> {
  const total = (page - 1) * SEARCH_PAGE_SIZE + count;
  return { total, totalExact: !hasNextPage, lastPage: hasNextPage ? null : page };
}

const setFilters = (filters: SearchFilters, keys: (keyof SearchFilters)[]) =>
  keys.filter((k) => {
    const v = filters[k];
    return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "";
  });

/**
 * Ricerca (task 006). Tre modalità:
 * - lettera A-Z/#: solo catalogo locale (`media`), perché AniList non filtra per iniziale;
 * - studio: elenco degli anime dello studio (AniList non combina studio e altri filtri);
 * - altrimenti la ricerca AniList con tutti gli altri filtri.
 */
export async function searchAnime(filters: SearchFilters, deps?: AniListDeps): Promise<SearchResult> {
  if (filters.letter) return searchLocalCatalog(filters);
  if (filters.studio?.trim()) return searchStudio(filters, deps);
  const q = filters.q?.trim() || undefined;
  const page = filters.page ?? 1;
  const data = await anilistQuery(
    {
      operation: "search",
      query: Q.SEARCH,
      variables: {
        page,
        search: q,
        genres: filters.genres?.length ? filters.genres : undefined,
        tags: filters.tag ? [filters.tag] : undefined,
        seasonYear: filters.year,
        season: filters.season,
        format: filters.format,
        status: filters.status,
        sort: [effectiveSort(filters)],
      },
      kind: "search",
      schema: SearchDataSchema,
      isEmpty: (d) => d.Page.media.length === 0,
    },
    deps,
  );
  const items = data.Page.media.filter((m) => !m.isAdult).map(toCard);
  upsertMany(items);
  const { hasNextPage } = data.Page.pageInfo;
  return {
    items,
    page,
    hasNextPage,
    mode: "anilist",
    ...openTotal(page, data.Page.media.length, hasNextPage),
    ignored: [],
  };
}

async function searchStudio(filters: SearchFilters, deps?: AniListDeps): Promise<SearchResult> {
  const page = filters.page ?? 1;
  const sort = effectiveSort({ ...filters, q: undefined });
  const ignored = setFilters(filters, ["q", "genres", "tag", "year", "season", "format", "status"]);
  let data;
  try {
    data = await anilistQuery(
      {
        operation: "studio",
        query: Q.STUDIO_MEDIA,
        variables: { search: filters.studio?.trim(), page, sort: [sort] },
        kind: "search",
        schema: StudioMediaDataSchema,
        isEmpty: (d) => !d.Studio || d.Studio.media.nodes.length === 0,
      },
      deps,
    );
  } catch (error) {
    // Studio inesistente: AniList risponde 404; è un risultato vuoto, non un errore.
    if (error instanceof AniListError && error.notFound) {
      return { items: [], page, hasNextPage: false, mode: "studio", total: 0, totalExact: true, lastPage: 1, ignored };
    }
    throw error;
  }
  const nodes = data.Studio?.media.nodes ?? [];
  const items = nodes.flatMap((n) => (n && n.type === "ANIME" && !n.isAdult ? [toCard(n)] : []));
  upsertMany(items);
  const hasNextPage = data.Studio?.media.pageInfo.hasNextPage ?? false;
  return {
    items,
    page,
    hasNextPage,
    mode: "studio",
    ...openTotal(page, items.length, hasNextPage),
    ignored,
    studioName: data.Studio?.name,
  };
}

async function list(
  operation: string,
  variables: Record<string, unknown>,
  deps?: AniListDeps,
  timeVariables?: Record<string, unknown>,
): Promise<MediaCardData[]> {
  const data = await anilistQuery(
    {
      operation,
      query: Q.LIST,
      variables,
      timeVariables,
      kind: "list",
      schema: ListDataSchema,
      isEmpty: (d) => d.Page.media.length === 0,
    },
    deps,
  );
  const items = data.Page.media.filter((m) => !m.isAdult).map(toCard);
  upsertMany(items);
  return items;
}

/** Quanti titoli per le righe e le griglie della home. */
export const ROW_SIZE = 20;
export const GRID_SIZE = 18;
export const TOP_SIZE = 10;

export const getTrending = (deps?: AniListDeps) => list("trending", { sort: ["TRENDING_DESC"], perPage: ROW_SIZE }, deps);
export const getPopular = (deps?: AniListDeps) => list("popular", { sort: ["POPULARITY_DESC"], perPage: GRID_SIZE }, deps);
export const getTopRated = (deps?: AniListDeps) => list("toprated", { sort: ["SCORE_DESC"], perPage: GRID_SIZE }, deps);
export const getComingSoon = (deps?: AniListDeps) =>
  list("comingsoon", { sort: ["POPULARITY_DESC"], status: "NOT_YET_RELEASED", perPage: ROW_SIZE }, deps);
export function getSeasonal(deps?: AniListDeps, now = new Date()) {
  const { season, year } = currentSeason(now);
  return list("seasonal", { sort: ["POPULARITY_DESC"], perPage: GRID_SIZE }, deps, { season, seasonYear: year });
}

/** Hero della home: anime in trending con episodi in uscita, con banner e sinossi. */
export async function getHero(deps?: AniListDeps): Promise<HeroItem[]> {
  const data = await anilistQuery(
    {
      operation: "hero",
      query: Q.HERO,
      kind: "list",
      schema: HeroDataSchema,
      isEmpty: (d) => d.Page.media.length === 0,
    },
    deps,
  );
  const items = data.Page.media
    .filter((m) => !m.isAdult)
    .map((m) => ({ ...toCard(m), bannerUrl: m.bannerImage, description: plainText(m.description) }));
  upsertMany(items);
  return items;
}

export type TopPeriod = "day" | "week" | "all";

/**
 * Top anime 1-10 (task 006). AniList non ha classifiche per visualizzazioni;
 * approssimazione con l'andamento giornaliero (`mediaTrends.trending`):
 * - "day": trending più alto dell'ultimo giorno disponibile (finestra di 48 h);
 * - "week": somma del trending degli ultimi 7 giorni (le 100 righe più alte);
 * - "all": i più popolari di sempre (POPULARITY_DESC).
 */
export async function getTopAnime(period: TopPeriod, deps?: AniListDeps, nowMs = Date.now()): Promise<MediaCardData[]> {
  if (period === "all") return (await getPopular(deps)).slice(0, TOP_SIZE);
  const from = floorHourUnix(nowMs) - (period === "day" ? 2 : 7) * (DAY / 1000);
  const pages = period === "day" ? [1] : [1, 2];
  const rows: { mediaId: number; date: number; trending: number; card: MediaCardData }[] = [];
  for (const page of pages) {
    const data = await anilistQuery(
      {
        operation: `trends-${period}`,
        query: Q.TRENDS,
        variables: { page },
        timeVariables: { from },
        kind: "list",
        schema: TrendsDataSchema,
        isEmpty: (d) => d.Page.mediaTrends.length === 0,
      },
      deps,
    );
    for (const t of data.Page.mediaTrends) {
      if (t.media && t.media.type === "ANIME" && !t.media.isAdult) {
        rows.push({ mediaId: t.mediaId, date: t.date, trending: t.trending, card: toCard(t.media) });
      }
    }
    if (!data.Page.pageInfo.hasNextPage) break;
  }
  const latest = Math.max(...rows.map((r) => r.date));
  const score = new Map<number, { card: MediaCardData; value: number }>();
  for (const r of rows) {
    if (period === "day" && r.date !== latest) continue;
    const prev = score.get(r.mediaId);
    score.set(r.mediaId, { card: r.card, value: (prev?.value ?? 0) + r.trending });
  }
  const top = [...score.values()].sort((a, b) => b.value - a.value).slice(0, TOP_SIZE).map((s) => s.card);
  upsertMany(top);
  return top;
}

/** Pagine massime dello schedule (50 uscite l'una). */
export const SCHEDULE_MAX_PAGES = 8;

/**
 * Uscite da `fromMs` per `days` giorni (schedule della home, task 006). La
 * finestra è arrotondata all'ora (chiave di cache stabile). Non fa l'upsert in
 * `media` (SPEC §8: "In uscita" no).
 */
export async function getSchedule(fromMs: number, days = 7, deps?: AniListDeps): Promise<AiringItem[]> {
  const from = floorHourUnix(fromMs) - 1;
  const to = from + days * (DAY / 1000) + 1;
  const out: AiringItem[] = [];
  for (let page = 1; page <= SCHEDULE_MAX_PAGES; page++) {
    const data = await anilistQuery(
      {
        operation: "schedule",
        query: Q.SCHEDULE,
        variables: { page },
        timeVariables: { from, to },
        kind: "airing",
        schema: ScheduleDataSchema,
        isEmpty: (d) => d.Page.airingSchedules.length === 0,
      },
      deps,
    );
    for (const s of data.Page.airingSchedules) {
      if (s.media && !s.media.isAdult) out.push({ episode: s.episode, airingAt: toIso(s.airingAt), media: toCard(s.media) });
    }
    if (!data.Page.pageInfo.hasNextPage) break;
  }
  return out;
}

/** Episodi usciti nelle ultime 24h per i media indicati (job notifiche). */
export async function getAiredFor(
  anilistIds: number[],
  deps?: AniListDeps,
  nowMs = Date.now(),
): Promise<{ anilistId: number; episode: number; airingAt: string }[]> {
  if (anilistIds.length === 0) return [];
  const to = floorHourUnix(nowMs) + 3600;
  const ids = [...new Set(anilistIds)].sort((a, b) => a - b);
  const data = await anilistQuery(
    {
      operation: "aired",
      query: Q.AIRED_FOR_MEDIA,
      variables: { ids },
      timeVariables: { from: to - 25 * 3600, to },
      kind: "airing",
      schema: AiredDataSchema,
      isEmpty: (d) => d.Page.airingSchedules.length === 0,
      // Il job vuole le uscite aggiornate: niente dato scaduto se AniList risponde.
      staleWhileRevalidate: false,
    },
    deps,
  );
  const nowSec = Math.floor(nowMs / 1000);
  return data.Page.airingSchedules
    .filter((s) => s.airingAt <= nowSec)
    .map((s) => ({ anilistId: s.mediaId, episode: s.episode, airingAt: toIso(s.airingAt) }));
}

/**
 * Aggiorna in `media` i dati AniList di anime già noti (es. arrivati dalla
 * sync senza formato e punteggio). Una richiesta ogni 50 anime.
 */
export async function refreshMediaMeta(anilistIds: number[], deps?: AniListDeps): Promise<number> {
  const ids = [...new Set(anilistIds)].sort((a, b) => a - b);
  let updated = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const data = await anilistQuery(
      {
        operation: "mediabyids",
        query: Q.MEDIA_BY_IDS,
        variables: { ids: chunk },
        kind: "list",
        schema: ListDataSchema,
        isEmpty: (d) => d.Page.media.length === 0,
      },
      deps,
    );
    const items = data.Page.media.map(toCard);
    upsertMany(items);
    updated += items.length;
  }
  return updated;
}

/** Dettaglio anime; `null` se AniList non lo conosce. Fa anche l'upsert in `media`. */
export async function getAnimeDetail(
  anilistId: number,
  deps?: AniListDeps,
): Promise<{ detail: MediaDetailData; mediaId: number } | null> {
  const data = await anilistQuery(
    {
      operation: "detail",
      query: Q.DETAIL,
      variables: { id: anilistId },
      kind: "detail",
      schema: DetailDataSchema,
      isEmpty: (d) => d.Media === null,
    },
    deps,
  );
  if (!data.Media || data.Media.isAdult) return null;
  const detail = toDetail(data.Media);
  return { detail, mediaId: upsertMedia(detail) };
}

/** Relazioni che non portano a stagioni, film, special o OVA dello stesso titolo. */
const NOT_RELATED = new Set(["CHARACTER"]);
/** Massimo di schede seguite lungo la catena prequel/sequel. */
export const FRANCHISE_MAX_HOPS = 20;

export type FranchiseItem = MediaCardData & { relation: string; current: boolean };

/** Chiave di ordinamento cronologico: data di inizio, poi anno; senza data in fondo. */
const chronoKey = (m: MediaCardData) => m.startDate ?? (m.seasonYear ? String(m.seasonYear) : "9999");

/**
 * "Stagioni e correlati" (task 006): parte dal titolo e segue la catena
 * prequel/sequel (un dettaglio AniList per scheda, in cache 24 h, al massimo
 * 20). Restituisce tutte le stagioni della catena più film, special, OVA e
 * altri anime collegati a una di esse, in ordine cronologico, compreso il
 * titolo attuale (`current`).
 */
export async function getFranchise(anilistId: number, deps?: AniListDeps): Promise<FranchiseItem[]> {
  const items = new Map<number, FranchiseItem>();
  const visited = new Set<number>();
  const queue = [anilistId];
  while (queue.length > 0 && visited.size < FRANCHISE_MAX_HOPS) {
    const id = queue.shift() as number;
    if (visited.has(id)) continue;
    visited.add(id);
    const loaded = await getAnimeDetail(id, deps);
    if (!loaded) continue;
    const { detail } = loaded;
    const self = items.get(id);
    items.set(id, { ...detail, relation: self?.relation ?? (id === anilistId ? "CURRENT" : "OTHER"), current: id === anilistId });
    for (const r of detail.relations) {
      if (NOT_RELATED.has(r.relationType)) continue;
      if (!items.has(r.media.anilistId)) {
        items.set(r.media.anilistId, { ...r.media, relation: r.relationType, current: r.media.anilistId === anilistId });
      }
      if ((r.relationType === "PREQUEL" || r.relationType === "SEQUEL") && !visited.has(r.media.anilistId)) {
        queue.push(r.media.anilistId);
      }
    }
  }
  return [...items.values()].sort((a, b) => chronoKey(a).localeCompare(chronoKey(b)) || a.anilistId - b.anilistId);
}

export async function getGenres(deps?: AniListDeps): Promise<string[]> {
  const data = await anilistQuery(
    {
      operation: "genres",
      query: Q.GENRES,
      kind: "static",
      schema: GenresDataSchema,
      isEmpty: (d) => d.GenreCollection.length === 0,
    },
    deps,
  );
  return data.GenreCollection.filter((g) => g !== "Hentai");
}

/** Tag AniList non per adulti, in ordine alfabetico. */
export async function getTags(deps?: AniListDeps): Promise<string[]> {
  const data = await anilistQuery(
    {
      operation: "tags",
      query: Q.TAGS,
      kind: "static",
      schema: TagsDataSchema,
      isEmpty: (d) => d.MediaTagCollection.length === 0,
    },
    deps,
  );
  return data.MediaTagCollection.filter((t) => !t.isAdult)
    .map((t) => t.name)
    .sort((a, b) => a.localeCompare(b));
}
