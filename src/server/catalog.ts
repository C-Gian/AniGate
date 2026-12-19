import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { airedEpisodeCount } from "@/lib/airing";
import type { MediaCardData, SearchFilters, SearchResult } from "./anilist/types";
import { getDb, type Db } from "./db/client";
import { media } from "./db/schema";

/**
 * Catalogo locale (task 006): gli anime già salvati in `media` (arrivati da
 * ricerche, home, schede, sync). Serve al filtro per lettera A-Z/#, che AniList
 * non offre: risultati immediati ma limitati a ciò che l'app ha già visto.
 * Si applicano testo, formato, stato, anno e stagione; generi, tag e studio no
 * (non sono nel DB locale) e finiscono in `ignored`.
 */
export const LOCAL_PAGE_SIZE = 24;

const firstChar = sql`upper(substr(${media.title}, 1, 1))`;

/** `%` e `_` del testo cercato non sono jolly. */
const likeEscape = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export function searchLocalCatalog(filters: SearchFilters, db: Db = getDb()): SearchResult {
  const page = filters.page ?? 1;
  const where: SQL[] = [];
  if (filters.letter === "#") where.push(sql`not (${firstChar} between 'A' and 'Z')`);
  else if (filters.letter) where.push(sql`${firstChar} = ${filters.letter}`);
  const q = filters.q?.trim();
  if (q) where.push(sql`${media.title} like ${`%${likeEscape(q)}%`} escape '\\'`);
  if (filters.format) where.push(eq(media.format, filters.format));
  if (filters.status) where.push(eq(media.status, filters.status));
  if (filters.year) where.push(eq(media.seasonYear, filters.year));
  if (filters.season) where.push(eq(media.season, filters.season));
  const cond = where.length > 0 ? and(...where) : undefined;

  const sort = filters.sort;
  const order =
    sort === "SCORE_DESC"
      ? [sql`${media.averageScore} is null`, desc(media.averageScore), asc(media.title)]
      : sort === "START_DATE_DESC"
        ? [sql`${media.seasonYear} is null`, desc(media.seasonYear), asc(media.title)]
        : sort === "START_DATE"
          ? [sql`${media.seasonYear} is null`, asc(media.seasonYear), asc(media.title)]
          : sort === "TITLE_ROMAJI_DESC"
            ? [desc(media.title)]
            : [asc(media.title)];

  const total = db.select({ n: sql<number>`count(*)` }).from(media).where(cond).get()?.n ?? 0;
  const rows = db
    .select()
    .from(media)
    .where(cond)
    .orderBy(...order)
    .limit(LOCAL_PAGE_SIZE)
    .offset((page - 1) * LOCAL_PAGE_SIZE)
    .all();
  const items: MediaCardData[] = rows.map((r) => ({
    anilistId: r.anilistId,
    title: r.title,
    coverUrl: r.coverUrl,
    format: r.format,
    status: r.status,
    episodes: airedEpisodeCount(r.status, r.nextEpisode) ?? r.episodesCount,
    season: r.season,
    seasonYear: r.seasonYear,
    startDate: null,
    score: r.averageScore,
    genres: [],
    nextEpisode: null,
  }));
  const lastPage = Math.max(1, Math.ceil(total / LOCAL_PAGE_SIZE));
  const ignored: SearchResult["ignored"] = [];
  if (filters.genres?.length) ignored.push("genres");
  if (filters.tag) ignored.push("tag");
  if (filters.studio?.trim()) ignored.push("studio");
  if (sort === "POPULARITY_DESC" || sort === "TRENDING_DESC" || sort === "SEARCH_MATCH") ignored.push("sort");
  return { items, page, hasNextPage: page < lastPage, mode: "local", total, totalExact: true, lastPage, ignored };
}

