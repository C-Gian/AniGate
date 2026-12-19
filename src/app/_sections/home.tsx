import { ContinueWatchingList } from "@/components/home/ContinueWatchingList";
import { DiscoverTabs } from "@/components/home/DiscoverTabs";
import { HeroCarousel, type HeroSlide } from "@/components/home/HeroCarousel";
import { HeroFrame } from "@/components/home/HeroFrame";
import { ScheduleTabs, type ScheduleDay } from "@/components/home/ScheduleTabs";
import { TopAnimeTabs } from "@/components/home/TopAnimeTabs";
import { MediaGrid } from "@/components/media/MediaGrid";
import { MediaRow } from "@/components/media/MediaRow";
import { MediaCard } from "@/components/media/MediaCard";
import { EmptyState, ErrorState } from "@/components/states/StateBlocks";
import { cache } from "react";
import { currentSeason, getContinueArt, getHomeLists, getSchedule, scheduleStart, type HomeLists } from "@/server/anilist/api";
import { HERO_SIZE } from "@/server/anilist/queries";
import { withWideBanner } from "@/server/banner";
import type { MediaCardData } from "@/server/anilist/types";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { getMediaByAnilistId } from "@/server/media";
import { listContinueWatching, localDay, nextEpisodeFor } from "@/server/progress";
import { slideStates } from "@/server/watchlist";
import { staleSince } from "@/server/totally/read-cache";
import { TotallyStaleNotice } from "@/components/states/TotallyStaleNotice";
import { SCHEDULE_BLOCK, SCHEDULE_DAYS, toScheduleItem, weekSchedule } from "@/server/schedule";
import { searchHref } from "@/lib/links";
import { airedEpisodeCount } from "@/lib/airing";
import { getI18n } from "@/i18n/server";

/**
 * Sezioni della home (task 006), dall'alto in basso. Ognuna carica i suoi dati
 * dalle funzioni server, fallisce da sola e passa ai componenti dati già pronti.
 */

/**
 * Liste della home: una sola richiesta AniList (task 008), condivisa dalle
 * sezioni della stessa pagina (`cache` di React vale per una richiesta).
 */
const homeLists = cache(() => getHomeLists());
const pick = <K extends keyof HomeLists>(key: K) => async () => (await homeLists())[key];

const SYNOPSIS_CHARS = 220;
const shortText = (text: string) => (text.length > SYNOPSIS_CHARS ? `${text.slice(0, SYNOPSIS_CHARS).trimEnd()}…` : text);

/** 1. Hero carousel: trending con episodi in uscita, con stato watchlist ed episodio da cui partire. */
export async function HeroSection() {
  const user = await requireUser();
  const r = await attempt(pick("hero"));
  const { t } = await getI18n();
  if (!r.ok)
    return (
      <HeroFrame centered>
        <ErrorState text={t("home.heroError")} detail={r.error} className="w-full max-w-lg" />
      </HeroFrame>
    );
  // Task 011: solo i titoli con un banner abbastanza largo da riempire l'hero nitido.
  const wide = await withWideBanner(r.value, HERO_SIZE);
  // Task 014: stato in lista con una sola `POST /library/lookup` sulle traduzioni già in cache
  // (mai la libreria intera); senza risposta le slide restano senza stato e si parte dall'episodio 1.
  const states = await attempt(() => slideStates(user, wide.map((h) => h.anilistId)));
  const slides: HeroSlide[] = (
    await Promise.all(
      wide.map(async (h) => {
        const row = getMediaByAnilistId(h.anilistId);
        if (!row) return null;
        const next = await nextEpisodeFor(user, h.anilistId).catch(() => ({ episode: 1, resume: false }));
        return { h, row, next };
      }),
    )
  ).flatMap((x) => {
    if (!x) return [];
    const { h, row, next } = x;
    return [
      {
        anilistId: h.anilistId,
        mediaId: row.id,
        title: h.title,
        format: h.format,
        year: h.seasonYear,
        score: h.score,
        episodes: airedEpisodeCount(h.status, h.nextEpisode?.episode ?? null) ?? h.episodes,
        genres: h.genres,
        synopsis: shortText(h.description),
        bannerUrl: h.bannerUrl,
        coverUrl: h.coverUrl,
        episode: next.episode,
        state: states.ok ? (states.value.get(h.anilistId)?.state ?? null) : null,
        extraOnly: states.ok ? (states.value.get(h.anilistId)?.extraOnly ?? false) : false,
      },
    ];
  });
  return <HeroCarousel slides={slides} />;
}

/**
 * 2. Continua a guardare: almeno due righe (fino a 12 titoli). Immagini da
 * AniList (una richiesta per tutta la sezione, in cache): `bannerImage` e
 * `coverImage.extraLarge`; se AniList non risponde resta la copertina
 * salvata in `media`. Mai le miniature degli episodi.
 */
export async function ContinueWatchingSection() {
  const user = await requireUser();
  const r = await attempt(() => listContinueWatching(user, 12));
  if (!r.ok) return <ErrorState detail={r.error} />;
  const stale = staleSince();
  const art = await attempt(() => getContinueArt(r.value.map((e) => e.anilistId)));
  const items = r.value.map((e) => {
    const a = art.ok ? art.value.get(e.anilistId) : undefined;
    return { ...e, bannerUrl: a?.bannerUrl ?? null, coverUrl: a?.coverUrl ?? e.coverUrl };
  });
  return (
    <>
      {stale && <TotallyStaleNotice at={stale} />}
      <ContinueWatchingList items={items} />
    </>
  );
}

async function row(load: () => Promise<MediaCardData[]>, badge?: string) {
  const r = await attempt(load);
  return r.ok ? <MediaRow items={r.value} badge={badge} /> : <ErrorState detail={r.error} />;
}

/** 3. Trending now. */
export const TrendingSection = () => row(pick("trending"));

export async function LatestEpisodesSection() {
  const now = new Date();
  const start = scheduleStart(now);
  start.setDate(start.getDate() - 6);
  const result = await attempt(() => getSchedule(start.getTime(), 7));
  if (!result.ok) return <ErrorState detail={result.error} />;
  const latest = new Map<number, (typeof result.value)[number]>();
  for (const item of result.value) {
    if (Date.parse(item.airingAt) > now.getTime()) continue;
    const previous = latest.get(item.media.anilistId);
    if (!previous || item.episode > previous.episode) latest.set(item.media.anilistId, item);
  }
  const items = [...latest.values()].sort((a, b) => b.airingAt.localeCompare(a.airingAt)).slice(0, 12);
  if (!items.length) {
    const { t } = await getI18n();
    return <EmptyState text={t("episodes.noneFound")} />;
  }
  return (
    <ul className="flex snap-x snap-mandatory gap-4 overflow-x-auto scrollbar-none py-1">
      {items.map(({ media, episode }) => (
        <li key={media.anilistId} className="w-poster-sm shrink-0 snap-start sm:w-poster">
          <MediaCard media={media} episode={episode} sizes="(min-width: 640px) 230px, 124px" />
        </li>
      ))}
    </ul>
  );
}

async function grid(load: () => Promise<MediaCardData[]>) {
  const r = await attempt(load);
  return r.ok ? <MediaGrid items={r.value} /> : <ErrorState detail={r.error} />;
}

/** 4a. Discover: Season / Popular / Top rated, ognuna col suo "Vedi tutti". */
export async function DiscoverSection() {
  const { season, year } = currentSeason();
  const { t } = await getI18n();
  const [seasonal, popular, topRated] = await Promise.all([grid(pick("seasonal")), grid(pick("popular")), grid(pick("topRated"))]);
  return (
    <DiscoverTabs
      tabs={[
        { value: "season", label: t("discover.season"), href: searchHref({ season, year, sort: "POPULARITY_DESC" }), content: seasonal },
        { value: "popular", label: t("discover.popular"), href: searchHref({ sort: "POPULARITY_DESC" }), content: popular },
        { value: "top", label: t("discover.topRated"), href: searchHref({ sort: "SCORE_DESC" }), content: topRated },
      ]}
    />
  );
}

/** 4b. Top anime 1-10: Sempre / Settimana / Oggi, aperta su Settimana (task 011; approssimazioni in rankTrends). */
export async function TopAnimeSection() {
  const load = async (period: "day" | "week" | "all") => {
    const r = await attempt(async () => (await homeLists()).top[period]);
    return r.ok ? { ok: true as const, items: r.value } : { ok: false as const, error: r.error };
  };
  const [day, week, all] = await Promise.all([load("day"), load("week"), load("all")]);
  return (
    <TopAnimeTabs
      defaultTab="week"
      tabs={[
        { value: "all", label: "top.allTime", result: all },
        { value: "week", label: "top.week", result: week },
        { value: "day", label: "top.today", result: day },
      ]}
    />
  );
}

/**
 * 5. Schedule: 7 giorni a partire da oggi (ora locale del PC: server e browser
 * sono sulla stessa macchina), una scheda per giorno. Task 009: per giorno le
 * uscite più popolari prima; nella pagina solo le prime SCHEDULE_BLOCK, le
 * altre con "Load more".
 */
export async function ScheduleSection() {
  const now = new Date();
  const r = await attempt(() => weekSchedule(now));
  if (!r.ok) return <ErrorState detail={r.error} />;
  const { start, byDay } = r.value;
  const { t, f } = await getI18n();
  const days: ScheduleDay[] = Array.from({ length: SCHEDULE_DAYS }, (_, i) => {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const key = localDay(date);
    const all = byDay.get(key) ?? [];
    return {
      key,
      label: i === 0 ? t("schedule.today") : f.weekdayShort(date),
      sublabel: f.dayMonth(date),
      items: all.slice(0, SCHEDULE_BLOCK).map((item) => toScheduleItem(item, f)),
      total: all.length,
    };
  });
  return <ScheduleTabs days={days} nowIso={now.toISOString()} />;
}

/** 6. Coming soon, con badge "Presto". */
export async function ComingSoonSection() {
  const { t } = await getI18n();
  return row(pick("comingSoon"), t("home.soon"));
}
