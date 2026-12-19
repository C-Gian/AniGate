import { logProblem, problemContext } from "../log";
import { z } from "zod";
import { kvGet, kvSet } from "../cache";
import { searchLocalCatalog } from "../catalog";
import { getMediaByAnilistId, upsertMany, upsertMedia } from "../media";
import { DAY, HOUR, MINUTE, isoIn, nowIso } from "../time";
import * as Q from "./queries";
import {
  AiredDataSchema,
  ContinueArtDataSchema,
  TitlesDataSchema,
  DetailDataSchema,
  DurationsDataSchema,
  GenresDataSchema,
  HeroDataSchema,
  HomeDataSchema,
  ListDataSchema,
  ScheduleDataSchema,
  SearchDataSchema,
  StudioMediaDataSchema,
  RelationsDataSchema,
  TagsDataSchema,
  type CardRaw,
  type DetailRaw,
  type RelNodeRaw,
  type TrendRowRaw,
} from "./schemas";
import { seasonLabels } from "@/lib/seasons";
import { latestKeyFor, ANILIST_TTL, AniListError, anilistQuery, STALE_KEEP_MS, type AniListDeps } from "./transport";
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
    // Task 009: la copertina più grande (circa 460×650) per card, scheda e hero nitide anche su schermi ad alta densità.
    coverUrl: raw.coverImage?.extraLarge ?? raw.coverImage?.large ?? null,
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

/**
 * Note di fonte nella sinossi (task 011): "(Source: Crunchyroll)",
 * "[Written by MAL Rewrite]", "(Sources: …)", "(Written by …)" e simili, tra
 * parentesi tonde o quadre, oppure su una riga a sé ("Source: …").
 */
const SOURCE_NOTE = /[([]\s*(?:sources?\s*:|written by|taken from|fonte\s*:)[^)\]\n]*[)\]]/gi;
const SOURCE_LINE = /^\s*(?:sources?|written by|fonte)\s*:.*$/gim;

/** Testo semplice da una descrizione AniList (che può contenere HTML), senza le note di fonte. */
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
    .replace(SOURCE_NOTE, "")
    .replace(SOURCE_LINE, "")
    .replace(/[ \t]+$/gm, "")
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

export { GRID_SIZE, ROW_SIZE } from "./queries";
export const TOP_SIZE = 10;

export type TopPeriod = "day" | "week" | "all";

/** Liste della home (task 008: arrivano tutte da una sola richiesta AniList). */
export type HomeLists = {
  hero: HeroItem[];
  trending: MediaCardData[];
  popular: MediaCardData[];
  topRated: MediaCardData[];
  seasonal: MediaCardData[];
  comingSoon: MediaCardData[];
  top: Record<TopPeriod, MediaCardData[]>;
};

const floorDayUnix = (ms: number) => Math.floor(ms / DAY) * (DAY / 1000);

/**
 * Top anime 1-10 (task 006). AniList non ha classifiche per visualizzazioni;
 * approssimazione con l'andamento giornaliero (`mediaTrends.trending`):
 * - "day": trending più alto dell'ultimo giorno disponibile (finestra di 48 h);
 * - "week": somma del trending degli ultimi 7 giorni (le 100 righe più alte);
 * - "all": i più popolari di sempre (POPULARITY_DESC).
 */
export function rankTrends(rows: TrendRowRaw[], period: "day" | "week"): MediaCardData[] {
  const anime = rows.filter((t) => t.media && t.media.type === "ANIME" && !t.media.isAdult);
  const latest = Math.max(...anime.map((r) => r.date));
  const score = new Map<number, { card: MediaCardData; value: number }>();
  for (const r of anime) {
    if (!r.media || (period === "day" && r.date !== latest)) continue;
    const prev = score.get(r.mediaId);
    score.set(r.mediaId, { card: prev?.card ?? toCard(r.media), value: (prev?.value ?? 0) + r.trending });
  }
  return [...score.values()]
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_SIZE)
    .map((s) => s.card);
}

/**
 * Tutte le liste della home con una sola richiesta GraphQL (alias, task 008):
 * la coda AniList (§8.1) non le serializza più a ~2 s l'una. Le finestre dei
 * trend partono dalla mezzanotte UTC (i trend sono giornalieri): la chiave di
 * cache cambia una volta al giorno. Fa l'upsert in `media` di tutti i titoli.
 */
export async function getHomeLists(deps?: AniListDeps, nowMs = Date.now()): Promise<HomeLists> {
  const { season, year } = currentSeason(new Date(nowMs));
  const today = floorDayUnix(nowMs);
  const data = await anilistQuery(
    {
      operation: "home",
      query: Q.HOME,
      timeVariables: { season, seasonYear: year, dayFrom: today - 2 * (DAY / 1000), weekFrom: today - 7 * (DAY / 1000) },
      kind: "list",
      schema: HomeDataSchema,
      isEmpty: (d) => d.hero.media.length === 0 && d.trending.media.length === 0,
    },
    deps,
  );
  const cards = (page: { media: CardRaw[] }) => page.media.filter((m) => !m.isAdult).map(toCard);
  const popular = cards(data.popular);
  const lists: HomeLists = {
    hero: data.hero.media
      .filter((m) => !m.isAdult)
      .map((m) => ({ ...toCard(m), bannerUrl: m.bannerImage, description: plainText(m.description) })),
    trending: cards(data.trending),
    popular,
    topRated: cards(data.topRated),
    seasonal: cards(data.seasonal),
    comingSoon: cards(data.comingSoon),
    top: {
      day: rankTrends(data.trendsDay.mediaTrends, "day"),
      week: rankTrends(
        [...data.trendsWeek1.mediaTrends, ...(data.trendsWeek1.pageInfo.hasNextPage ? data.trendsWeek2.mediaTrends : [])],
        "week",
      ),
      all: popular.slice(0, TOP_SIZE),
    },
  };
  const all = new Map<number, MediaCardData>();
  for (const item of [...lists.hero, ...lists.trending, ...lists.popular, ...lists.topRated, ...lists.seasonal, ...lists.comingSoon, ...lists.top.day, ...lists.top.week]) {
    all.set(item.anilistId, item);
  }
  upsertMany([...all.values()]);
  return lists;
}

/** Inizio dello schedule della home: mezzanotte locale di oggi (anche per il warm-up, task 008). */
export function scheduleStart(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Pagine massime dello schedule (50 uscite l'una). */
export const SCHEDULE_MAX_PAGES = 8;
export const LATEST_SCHEDULE_DAYS = 7;
export const LATEST_SCHEDULE_SCOPE = "latest";

/**
 * Uscite da `fromMs` per `days` giorni (schedule della home, task 006). La
 * finestra è arrotondata all'ora (chiave di cache stabile). Non fa l'upsert in
 * `media` (SPEC §8: "In uscita" no).
 */
export async function getSchedule(fromMs: number, days = 7, deps?: AniListDeps, scope = "upcoming"): Promise<AiringItem[]> {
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
        latestScope: `${scope}:${days}`,
        kind: "airing",
        schema: ScheduleDataSchema,
        isEmpty: (d) => d.Page.airingSchedules.length === 0,
      },
      deps,
    );
    for (const s of data.Page.airingSchedules) {
      if (s.media && !s.media.isAdult) out.push({ episode: s.episode, airingAt: toIso(s.airingAt), media: toCard(s.media), popularity: s.media.popularity });
    }
    if (!data.Page.pageInfo.hasNextPage) break;
  }
  return out;
}

/** L'ultima uscita nota nelle pagine del calendario già consultate dalla home. */
export function cachedAiredEpisode(anilistId: number, nowMs = Date.now()): number | undefined {
  let latest = 0;
  for (const scope of [LATEST_SCHEDULE_SCOPE, "upcoming"]) {
    for (let page = 1; page <= SCHEDULE_MAX_PAGES; page++) {
      const key = latestKeyFor(Q.SCHEDULE, { page, scope: `${scope}:${LATEST_SCHEDULE_DAYS}` });
      const cached = ScheduleDataSchema.safeParse(kvGet<{ data?: unknown }>(key)?.data);
      if (!cached.success) break;
      for (const item of cached.data.Page.airingSchedules) {
        if (item.media?.id === anilistId && item.airingAt * 1000 <= nowMs) latest = Math.max(latest, item.episode);
      }
      if (!cached.data.Page.pageInfo.hasNextPage) break;
    }
  }
  return latest || undefined;
}

export async function getLatestAiredEpisode(anilistId: number): Promise<number> {
  const cached = cachedAiredEpisode(anilistId);
  if (cached !== undefined) return cached;

  const nowMs = Date.now();
  const before = Math.floor(nowMs / MINUTE) * (MINUTE / 1000) + 1;
  const data = await anilistQuery({
    operation: "latestAiredEpisode",
    query: Q.LATEST_AIRED_EPISODE,
    variables: { id: anilistId },
    timeVariables: { before },
    kind: "airing",
    schema: AiredDataSchema,
    isEmpty: (d) => d.Page.airingSchedules.length === 0,
  });
  const latest = data.Page.airingSchedules.find((item) => item.mediaId === anilistId && item.airingAt * 1000 <= nowMs);
  return latest?.episode ?? 0;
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

/**
 * Durata degli episodi in minuti (AniList `duration`) per più anime, una
 * richiesta ogni 50 (cache come il dettaglio, 24 h). Gli anime senza durata
 * non sono nella mappa.
 */
export async function getEpisodeDurations(anilistIds: number[], deps?: AniListDeps): Promise<Map<number, number>> {
  const ids = [...new Set(anilistIds)].sort((a, b) => a - b);
  const out = new Map<number, number>();
  for (let i = 0; i < ids.length; i += 50) {
    const data = await anilistQuery(
      {
        operation: "durations",
        query: Q.DURATIONS,
        variables: { ids: ids.slice(i, i + 50) },
        kind: "detail",
        schema: DurationsDataSchema,
        isEmpty: (d) => d.Page.media.length === 0,
      },
      deps,
    );
    for (const m of data.Page.media) if (m.duration && m.duration > 0) out.set(m.id, m.duration);
  }
  return out;
}

export type ContinueArt = { bannerUrl: string | null; coverUrl: string | null };

/**
 * Immagini delle card di "Continua a guardare" per più anime: `bannerImage`
 * e `coverImage.extraLarge`, una richiesta ogni 50 (cache come il
 * dettaglio, 24 h). Gli anime che AniList non restituisce non sono nella mappa.
 */
export async function getContinueArt(anilistIds: number[], deps?: AniListDeps): Promise<Map<number, ContinueArt>> {
  const ids = [...new Set(anilistIds)].sort((a, b) => a - b);
  const out = new Map<number, ContinueArt>();
  for (let i = 0; i < ids.length; i += 50) {
    const data = await anilistQuery(
      {
        operation: "continueArt",
        query: Q.CONTINUE_ART,
        variables: { ids: ids.slice(i, i + 50) },
        kind: "detail",
        schema: ContinueArtDataSchema,
        isEmpty: (d) => d.Page.media.length === 0,
      },
      deps,
    );
    for (const m of data.Page.media) out.set(m.id, { bannerUrl: m.bannerImage, coverUrl: m.coverImage?.extraLarge ?? null });
  }
  return out;
}

export type AnimeTitles = { romaji: string | null; english: string | null; native: string | null; synonyms: string[]; year: number | null };

/**
 * Titoli (romaji, inglese, nativo, sinonimi) e anno di inizio di un anime
 * (task 015: ricerca nel catalogo To:Tally). Cache e coda AniList come il
 * dettaglio; `null` se AniList non lo conosce.
 */
export async function getAnimeTitles(anilistId: number, deps?: AniListDeps): Promise<AnimeTitles | null> {
  const data = await anilistQuery(
    { operation: "titles", query: Q.TITLES, variables: { id: anilistId }, kind: "detail", schema: TitlesDataSchema, isEmpty: (d) => d.Media === null },
    deps,
  );
  const m = data.Media;
  if (!m) return null;
  return {
    romaji: m.title?.romaji ?? null,
    english: m.title?.english ?? null,
    native: m.title?.native ?? null,
    synonyms: m.synonyms ?? [],
    year: m.startDate?.year ?? m.seasonYear ?? null,
  };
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
/** Relazioni che formano la catena delle stagioni. */
const CHAIN = new Set(["PREQUEL", "SEQUEL"]);
/** Massimo di richieste per una catena: ognuna avanza di due passi in entrambe le direzioni. */
export const FRANCHISE_MAX_REQUESTS = 6;

/** Un riquadro di "Stagioni e correlati" (task 009): solo i dati per etichetta, anno e tooltip. */
export type FranchiseItem = {
  anilistId: number;
  title: string;
  format: string | null;
  startDate: string | null;
  seasonYear: number | null;
  /** Relazione con cui il titolo è stato trovato ("CURRENT" per quello di partenza). */
  relation: string;
  /** Fa parte della catena prequel/sequel (le "stagioni"). */
  inChain: boolean;
  current: boolean;
};
type StoredItem = Omit<FranchiseItem, "current">;

/** Chiave di ordinamento cronologico: data di inizio, poi anno; senza data in fondo. */
const chronoKey = (m: { startDate: string | null; seasonYear: number | null }) =>
  m.startDate ?? (m.seasonYear ? String(m.seasonYear) : "9999");

type RelNode = RelNodeRaw & { relations?: { edges: ({ relationType: string | null; node: RelNode | null } | null)[] } | null };

/**
 * Calcola la catena: parte dal titolo, chiede le sue relazioni e quelle dei
 * vicini (due livelli per richiesta) e prosegue con i titoli della catena di
 * cui non conosce ancora le relazioni, tutti insieme nella stessa richiesta.
 */
async function computeFranchise(anilistId: number, deps?: AniListDeps): Promise<StoredItem[]> {
  const nodes = new Map<number, RelNodeRaw>();
  const relation = new Map<number, string>([[anilistId, "CURRENT"]]);
  const chain = new Set<number>([anilistId]);
  const known = new Set<number>();
  const requested = new Set<number>();

  const visit = (node: RelNode) => {
    nodes.set(node.id, node);
    known.add(node.id);
    for (const edge of node.relations?.edges ?? []) {
      const next = edge?.node;
      const type = edge?.relationType ?? "OTHER";
      if (!next || next.type !== "ANIME" || next.isAdult || NOT_RELATED.has(type)) continue;
      if (!nodes.has(next.id)) nodes.set(next.id, next);
      if (!relation.has(next.id)) relation.set(next.id, type);
      if (!CHAIN.has(type)) continue;
      chain.add(next.id);
      // Vicino della catena con le sue relazioni già nella risposta (secondo livello).
      if (next.relations && !known.has(next.id)) visit(next);
    }
  };

  for (let i = 0; i < FRANCHISE_MAX_REQUESTS; i++) {
    const frontier = [...chain].filter((id) => !known.has(id) && !requested.has(id)).sort((a, b) => a - b);
    if (frontier.length === 0) break;
    for (const id of frontier) requested.add(id);
    const data = await anilistQuery(
      {
        operation: "relations",
        query: Q.RELATIONS,
        variables: { ids: frontier },
        kind: "relations",
        schema: RelationsDataSchema,
        isEmpty: (d) => d.Page.media.length === 0,
      },
      deps,
    );
    for (const m of data.Page.media) if (!m.isAdult) visit(m);
  }

  if (!nodes.has(anilistId)) return [];
  return [...nodes.values()]
    .map((n) => ({
      anilistId: n.id,
      title: n.title.english ?? n.title.romaji ?? `#${n.id}`,
      format: n.format,
      startDate: fuzzyDate(n.startDate),
      seasonYear: n.seasonYear,
      relation: relation.get(n.id) ?? "OTHER",
      inChain: chain.has(n.id),
    }))
    .sort((a, b) => chronoKey(a).localeCompare(chronoKey(b)) || a.anilistId - b.anilistId);
}

const StoredSchema = z.object({
  items: z.array(
    z.object({
      anilistId: z.number().int(),
      title: z.string(),
      format: z.string().nullable(),
      startDate: z.string().nullable(),
      seasonYear: z.number().int().nullable(),
      relation: z.string(),
      inChain: z.boolean(),
    }),
  ),
  freshUntil: z.string(),
});

// Solo lettura: l'anteprima non avvia né aggiorna la catena delle stagioni.
export function cachedSeasons(id: number) {
  const cached = StoredSchema.safeParse(kvGet<unknown>(franchiseKey(id)));
  if (!cached.success) return null;
  const labels = seasonLabels(cached.data.items);
  const label = labels.get(id);
  const count = [...labels.values()].filter((item) => item.kind === "season").length;
  return label?.kind === "season" ? { number: label.number, count } : null;
}

/** Riusa la sinossi del dettaglio o dell'hero senza caricare le liste della home. */
export async function previewInfo(id: number) {
  const row = getMediaByAnilistId(id);
  if (row) {
    const home = kvGet<{ data?: { hero?: unknown } }>(latestKeyFor(Q.HOME, {}));
    const hero = HeroDataSchema.safeParse({ Page: home?.data?.hero });
    const item = hero.success ? hero.data.Page.media.find((m) => m.id === id && !m.isAdult) : undefined;
    if (item?.description) return { mediaId: row.id, media: toCard(item), description: plainText(item.description) };
  }
  const result = await getAnimeDetail(id);
  if (!result) return null;
  const { description, title, anilistId, format, status, seasonYear, score, genres, nextEpisode, episodes } = result.detail;
  return { mediaId: result.mediaId, media: { title, anilistId, format, status, seasonYear, score, genres, nextEpisode, episodes }, description };
}

const franchiseKey = (anilistId: number) => `franchise:${anilistId}`;

type FranchiseInflight = { __anigateFranchise?: Map<number, Promise<StoredItem[]>> };
function franchiseInflight(): Map<number, Promise<StoredItem[]>> {
  const holder = globalThis as typeof globalThis & FranchiseInflight;
  holder.__anigateFranchise ??= new Map();
  return holder.__anigateFranchise;
}

/** Ricalcola e salva la catena per tutti i suoi titoli: aprire un'altra stagione non chiede più nulla. */
function refreshFranchise(anilistId: number, deps?: AniListDeps): Promise<StoredItem[]> {
  const running = franchiseInflight().get(anilistId);
  if (running) return running;
  const task = (async () => {
    try {
      const items = await computeFranchise(anilistId, deps);
      if (items.length > 0) {
        const entry = { items, freshUntil: isoIn(ANILIST_TTL.relations) };
        for (const item of items) {
          if (item.inChain) kvSet(franchiseKey(item.anilistId), entry, ANILIST_TTL.relations + STALE_KEEP_MS);
        }
      }
      return items;
    } finally {
      franchiseInflight().delete(anilistId);
    }
  })();
  franchiseInflight().set(anilistId, task);
  return task;
}

/**
 * "Stagioni e correlati" (task 006; task 009: richieste e cache). Tutte le
 * stagioni della catena prequel/sequel più film, special, OVA e altri anime
 * collegati a una di esse, in ordine cronologico, compreso il titolo attuale
 * (`current`).
 *
 * Richieste: una ogni due passi della catena (relazioni annidate), con tutti i
 * titoli ancora da esplorare insieme. Cache: il risultato vale 7 giorni per
 * ogni titolo della catena, poi altri 7 come dato scaduto (restituito subito,
 * aggiornato in background).
 */
export async function getFranchise(anilistId: number, deps?: AniListDeps): Promise<FranchiseItem[]> {
  const mark = (items: StoredItem[]) => items.map((i) => ({ ...i, current: i.anilistId === anilistId }));
  const cached = StoredSchema.safeParse(kvGet<unknown>(franchiseKey(anilistId)));
  if (cached.success && cached.data.items.some((i) => i.anilistId === anilistId)) {
    if (cached.data.freshUntil <= nowIso()) {
      refreshFranchise(anilistId, deps).catch((error: unknown) => {
        logProblem("anilist", "Catena delle stagioni non aggiornata", { anilistId, ...problemContext(error) });
      });
    }
    return mark(cached.data.items);
  }
  return mark(await refreshFranchise(anilistId, deps));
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
