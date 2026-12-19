import { Check, Play } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AnimeInfo } from "@/components/anime/AnimeInfo";
import { SeasonTiles } from "@/components/anime/RelatedMedia";
import { UnavailableNotice } from "@/components/anime/UnavailableNotice";
import { Section } from "@/components/media/Section";
import { SeasonTilesSkeleton } from "@/components/states/Skeletons";
import { ErrorState } from "@/components/states/StateBlocks";
import { StatusPanel } from "@/components/StatusPanel";
import { Button } from "@/components/ui/button";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { LinkToTotally } from "@/components/watchlist/LinkToTotally";
import { getI18n } from "@/i18n/server";
import { airedEpisodeCount, hasAired } from "@/lib/airing";
import { watchHref } from "@/lib/links";
import { getAnimeDetail, getFranchise } from "@/server/anilist/api";
import { AniListError } from "@/server/anilist/transport";
import type { MediaDetailData } from "@/server/anilist/types";
import { requireUser, type User } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { ensureEpisodes } from "@/server/episodes";
import { episodePosition, nextEpisodeFor, positionsFor } from "@/server/progress";
import type { PlaybackItem } from "@/server/totally/schemas";
import { getTitleState, manualLinkOf, watchedEpisodesFor } from "@/server/watchlist";

async function TitleActions({ user, detail, mediaId }: { user: User; detail: MediaDetailData; mediaId: number }) {
  const { anilistId, title } = detail;
  const [next, list, manual, { t }] = await Promise.all([
    nextEpisodeFor(user, anilistId).catch(() => ({ episode: 1, resume: false })),
    getTitleState(user, anilistId).catch(() => undefined),
    manualLinkOf(user, anilistId).catch(() => null),
    getI18n(),
  ]);
  return (
    <>
      {airedEpisodeCount(detail.status, detail.nextEpisode?.episode ?? null) !== 0 && (
        <Button asChild size="lg" className="rounded-full">
          <Link href={watchHref(anilistId, next.episode)} data-testid="detail-watch">
            <Play aria-hidden className="fill-current" />
            {t(next.resume ? "detail.resume" : "detail.watch", { n: next.episode })}
          </Link>
        </Button>
      )}
      <AddToListMenu mediaId={mediaId} anilistId={anilistId} state={list?.state} extraOnly={list?.extraOnly} variant="compact" />
      <LinkToTotally anilistId={anilistId} query={title} extraOnly={list?.extraOnly ?? false} manual={manual} />
    </>
  );
}

async function Seasons({ anilistId }: { anilistId: number }) {
  const [result, { t }] = await Promise.all([attempt(() => getFranchise(anilistId)), getI18n()]);
  if (result.ok && result.value.length <= 1) return null;
  return (
    <Section id="detail-seasons" title={t("seasons.title")}>
      {result.ok ? <SeasonTiles items={result.value} /> : <ErrorState text={t("seasons.error")} />}
    </Section>
  );
}

async function AvailableEpisodes({ user, detail, mediaId }: { user: User; detail: MediaDetailData; mediaId: number }) {
  const { anilistId } = detail;
  const { t, f } = await getI18n();
  const aired = airedEpisodeCount(detail.status, detail.nextEpisode?.episode ?? null);
  const list = await attempt(() => aired === 0 ? Promise.resolve({ status: "ok" as const, episodes: [] }) : ensureEpisodes(mediaId));
  let content: React.ReactNode = <p className="text-body-sm text-ink-muted">{t("episodes.noneFound")}</p>;
  if (!list.ok) {
    content = <ErrorState text={t("episodes.error")} detail={list.error} />;
  } else if (list.value.status === "unavailable") {
    content = <UnavailableNotice mediaId={mediaId} anilistId={anilistId} since={list.value.since} />;
  } else {
    const episodes = list.value.episodes.filter(({ number }) => hasAired(number, aired));
    if (episodes.length) {
      const [watched, remote] = await Promise.all([
        watchedEpisodesFor(user, anilistId).catch(() => new Set<number>()),
        positionsFor(user, anilistId).catch(() => new Map<number, PlaybackItem>()),
      ]);
      content = (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {episodes.map(({ number }) => {
            const position = episodePosition(user, anilistId, number, remote);
            const percent = position?.durationSeconds ? Math.min(100, Math.round(100 * position.positionSeconds / position.durationSeconds)) : null;
            const label = t("common.episodeN", { n: number });
            return (
              <li key={number} className="min-w-0">
                <Link href={watchHref(anilistId, number)} data-testid="detail-episode" className="block rounded-md border border-line bg-surface-100 px-3 py-2.5 hover:border-brand">
                  <span className="flex items-center justify-between gap-2 text-body-sm font-semibold">
                    {label}
                    {watched.has(number) && <Check aria-label={t("episodes.watched")} role="img" className="size-4 text-success" />}
                  </span>
                  {detail.episodeTitles[number] && <span className="block truncate text-caption text-ink-muted">{detail.episodeTitles[number]}</span>}
                  {position && position.positionSeconds > 0 && (
                    <span className="mt-1 flex items-center gap-2 text-caption text-ink-subtle">
                      {percent !== null && <progress aria-label={label} max={100} value={percent} className="h-1 w-full accent-brand" />}
                      {percent === null ? f.number(position.positionSeconds) + " s" : `${percent}%`}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      );
    }
  }
  return <Section id="detail-episodes" title={t("detail.episodes")}>{content}</Section>;
}

export default async function AnimePage({ params }: { params: Promise<{ anilistId: string }> }) {
  const user = await requireUser();
  const { anilistId: raw } = await params;
  if (!/^[1-9]\d{0,8}$/.test(raw)) notFound();
  const result = await attempt(() => getAnimeDetail(Number(raw)));
  if (!result.ok) {
    if (result.cause instanceof AniListError && result.cause.notFound) notFound();
    const { t } = await getI18n();
    return <StatusPanel title={t("title.unavailable")} message={t("title.anilistDown", { error: result.error })} />;
  }
  if (!result.value) notFound();
  const { detail, mediaId } = result.value;
  return (
    <div className="flex flex-col gap-8">
      <AnimeInfo detail={detail} actions={<Suspense><TitleActions user={user} detail={detail} mediaId={mediaId} /></Suspense>} />
      <Suspense fallback={<SeasonTilesSkeleton />}><Seasons anilistId={detail.anilistId} /></Suspense>
      <Suspense fallback={<SeasonTilesSkeleton />}><AvailableEpisodes user={user} detail={detail} mediaId={mediaId} /></Suspense>
    </div>
  );
}
