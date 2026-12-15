import { upsertMany, upsertMedia } from "../media";
import { HOUR } from "../time";
import * as Q from "./queries";
import {
  AiredDataSchema,
  DetailDataSchema,
  GenresDataSchema,
  ListDataSchema,
  SearchDataSchema,
  UpcomingDataSchema,
  type CardRaw,
  type DetailRaw,
} from "./schemas";
import { anilistQuery, type AniListDeps } from "./transport";
import type {
  AiringItem,
  MediaCardData,
  MediaDetailData,
  Season,
  SearchFilters,
  SearchResult,
} from "./types";

const toIso = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString();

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

function toDetail(raw: DetailRaw): MediaDetailData {
  const sd = raw.startDate;
  const startDate =
    sd?.year != null
      ? [sd.year, sd.month, sd.day]
          .filter((n): n is number => n != null)
          .map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, "0")))
          .join("-")
      : null;
  return {
    ...toCard(raw),
    bannerUrl: raw.bannerImage,
    description: plainText(raw.description),
    studios: (raw.studios?.nodes ?? []).flatMap((n) => (n ? [n.name] : [])),
    duration: raw.duration,
    startDate,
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

export async function searchAnime(filters: SearchFilters, deps?: AniListDeps): Promise<SearchResult> {
  const q = filters.q?.trim() || undefined;
  const data = await anilistQuery(
    {
      operation: "search",
      query: Q.SEARCH,
      variables: {
        page: filters.page ?? 1,
        search: q,
        genre: filters.genre,
        seasonYear: filters.year,
        season: filters.season,
        format: filters.format,
        status: filters.status,
        sort: q ? ["SEARCH_MATCH"] : ["POPULARITY_DESC"],
      },
      kind: "search",
      schema: SearchDataSchema,
      isEmpty: (d) => d.Page.media.length === 0,
    },
    deps,
  );
  const items = data.Page.media.filter((m) => !m.isAdult).map(toCard);
  upsertMany(items);
  return { items, page: data.Page.pageInfo.currentPage, hasNextPage: data.Page.pageInfo.hasNextPage };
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

export const getTrending = (deps?: AniListDeps) => list("trending", { sort: ["TRENDING_DESC"] }, deps);
export const getPopular = (deps?: AniListDeps) => list("popular", { sort: ["POPULARITY_DESC"] }, deps);
export function getSeasonal(deps?: AniListDeps, now = new Date()) {
  const { season, year } = currentSeason(now);
  return list("seasonal", { sort: ["POPULARITY_DESC"] }, deps, { season, seasonYear: year });
}

/** Episodi in uscita nei prossimi 7 giorni. Finestra arrotondata all'ora (chiave di cache stabile). */
export async function getUpcoming(deps?: AniListDeps, nowMs = Date.now()): Promise<AiringItem[]> {
  const from = floorHourUnix(nowMs);
  const data = await anilistQuery(
    {
      operation: "upcoming",
      query: Q.UPCOMING,
      timeVariables: { from, to: from + 7 * 24 * 3600 },
      kind: "airing",
      schema: UpcomingDataSchema,
      isEmpty: (d) => d.Page.airingSchedules.length === 0,
    },
    deps,
  );
  return data.Page.airingSchedules.flatMap((s) =>
    s.media && !s.media.isAdult
      ? [{ episode: s.episode, airingAt: toIso(s.airingAt), media: toCard(s.media) }]
      : [],
  );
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
    },
    deps,
  );
  const nowSec = Math.floor(nowMs / 1000);
  return data.Page.airingSchedules
    .filter((s) => s.airingAt <= nowSec)
    .map((s) => ({ anilistId: s.mediaId, episode: s.episode, airingAt: toIso(s.airingAt) }));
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
