import { ContinueWatchingList } from "@/components/home/ContinueWatchingList";
import { DiscoverTabs } from "@/components/home/DiscoverTabs";
import { HeroCarousel, type HeroSlide } from "@/components/home/HeroCarousel";
import { HeroFrame } from "@/components/home/HeroFrame";
import { ScheduleTabs, type ScheduleDay } from "@/components/home/ScheduleTabs";
import { TopAnimeTabs } from "@/components/home/TopAnimeTabs";
import { MediaGrid } from "@/components/media/MediaGrid";
import { MediaRow } from "@/components/media/MediaRow";
import { ErrorState } from "@/components/states/StateBlocks";
import { cache } from "react";
import { currentSeason, getHomeLists, getSchedule, scheduleStart, type HomeLists } from "@/server/anilist/api";
import type { MediaCardData } from "@/server/anilist/types";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { getMediaByAnilistId } from "@/server/media";
import { listContinueWatching, localDay, nextEpisodeFor } from "@/server/progress";
import { getWatchlistState } from "@/server/watchlist";
import { searchHref } from "@/lib/links";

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
  if (!r.ok)
    return (
      <HeroFrame centered>
        <ErrorState text="Titoli in evidenza non disponibili." detail={r.error} className="w-full max-w-lg" />
      </HeroFrame>
    );
  const slides: HeroSlide[] = r.value.flatMap((h) => {
    const row = getMediaByAnilistId(h.anilistId);
    if (!row) return [];
    const next = nextEpisodeFor(user.id, row.id);
    return [
      {
        anilistId: h.anilistId,
        mediaId: row.id,
        title: h.title,
        format: h.format,
        year: h.seasonYear,
        score: h.score,
        episodes: h.episodes ?? (h.nextEpisode ? h.nextEpisode.episode - 1 : null),
        genres: h.genres,
        synopsis: shortText(h.description),
        imageUrl: h.bannerUrl ?? h.coverUrl,
        episode: next.episode,
        resume: next.resume,
        state: getWatchlistState(user.id, row.id),
      },
    ];
  });
  return <HeroCarousel slides={slides} />;
}

/** 2. Continua a guardare: almeno due righe (fino a 12 titoli). */
export async function ContinueWatchingSection() {
  const user = await requireUser();
  const r = await attempt(() => listContinueWatching(user.id, 12));
  return r.ok ? <ContinueWatchingList items={r.value} /> : <ErrorState detail={r.error} />;
}

async function row(load: () => Promise<MediaCardData[]>, badge?: string) {
  const r = await attempt(load);
  return r.ok ? <MediaRow items={r.value} badge={badge} /> : <ErrorState detail={r.error} />;
}

/** 3. Trending now. */
export const TrendingSection = () => row(pick("trending"));

async function grid(load: () => Promise<MediaCardData[]>) {
  const r = await attempt(load);
  return r.ok ? <MediaGrid items={r.value} /> : <ErrorState detail={r.error} />;
}

/** 4a. Discover: Season / Popular / Top rated, ognuna col suo "Vedi tutti". */
export async function DiscoverSection() {
  const { season, year } = currentSeason();
  const [seasonal, popular, topRated] = await Promise.all([grid(pick("seasonal")), grid(pick("popular")), grid(pick("topRated"))]);
  return (
    <DiscoverTabs
      tabs={[
        { value: "season", label: "Season", href: searchHref({ season, year, sort: "POPULARITY_DESC" }), content: seasonal },
        { value: "popular", label: "Popular", href: searchHref({ sort: "POPULARITY_DESC" }), content: popular },
        { value: "top", label: "Top rated", href: searchHref({ sort: "SCORE_DESC" }), content: topRated },
      ]}
    />
  );
}

/** 4b. Top anime 1-10: Oggi / Settimana / Sempre (approssimazioni in rankTrends). */
export async function TopAnimeSection() {
  const load = async (period: "day" | "week" | "all") => {
    const r = await attempt(async () => (await homeLists()).top[period]);
    return r.ok ? { ok: true as const, items: r.value } : { ok: false as const, error: r.error };
  };
  const [day, week, all] = await Promise.all([load("day"), load("week"), load("all")]);
  return (
    <TopAnimeTabs
      tabs={[
        { value: "day", label: "Oggi", result: day },
        { value: "week", label: "Settimana", result: week },
        { value: "all", label: "Sempre", result: all },
      ]}
    />
  );
}

const WEEKDAY = new Intl.DateTimeFormat("it-IT", { weekday: "short" });
const DAY_MONTH = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short" });
const TIME = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" });

/**
 * 5. Schedule: 7 giorni a partire da oggi (ora locale del PC: server e browser
 * sono sulla stessa macchina), una scheda per giorno.
 */
export async function ScheduleSection() {
  const now = new Date();
  const start = scheduleStart(now);
  const r = await attempt(() => getSchedule(start.getTime(), 7));
  if (!r.ok) return <ErrorState detail={r.error} />;
  const days: ScheduleDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    return {
      key: localDay(date),
      label: i === 0 ? "Oggi" : WEEKDAY.format(date),
      sublabel: DAY_MONTH.format(date),
      items: [],
    };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  for (const item of r.value) {
    const at = new Date(item.airingAt);
    byKey.get(localDay(at))?.items.push({
      anilistId: item.media.anilistId,
      title: item.media.title,
      coverUrl: item.media.coverUrl,
      episode: item.episode,
      airingAt: item.airingAt,
      time: TIME.format(at),
    });
  }
  return <ScheduleTabs days={days} nowIso={now.toISOString()} />;
}

/** 6. Coming soon, con badge "Presto". */
export const ComingSoonSection = () => row(pick("comingSoon"), "Presto");
