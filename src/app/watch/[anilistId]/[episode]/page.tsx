import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { z } from "zod";
import { AnimeInfo } from "@/components/anime/AnimeInfo";
import { SeasonTiles } from "@/components/anime/RelatedMedia";
import { UnavailableNotice } from "@/components/anime/UnavailableNotice";
import { MediaGrid } from "@/components/media/MediaGrid";
import { Section } from "@/components/media/Section";
import { EpisodePanelSkeleton, PlayerSkeleton, SeasonTilesSkeleton } from "@/components/states/Skeletons";
import { ErrorState } from "@/components/states/StateBlocks";
import { StatusPanel } from "@/components/StatusPanel";
import { EpisodePanel, type PanelEpisode } from "@/components/watch/EpisodePanel";
import { PlayerArea, type SourceLink } from "@/components/watch/PlayerArea";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { getI18n } from "@/i18n/server";
import { animeHref, watchHref } from "@/lib/links";
import { getAnimeDetail, getFranchise } from "@/server/anilist/api";
import type { MediaDetailData } from "@/server/anilist/types";
import { AniListError } from "@/server/anilist/transport";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { ensureEpisodes } from "@/server/episodes";
import { getOpeningAt } from "@/server/opening";
import { playbackSources, resolvePlayback } from "@/server/playback";
import { getPreferences } from "@/server/preferences";
import { episodeProgress, getResumePosition } from "@/server/progress";
import { getWatchlistState } from "@/server/watchlist";

type Props = {
  params: Promise<{ anilistId: string; episode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const POSITIVE_INT = /^[1-9]\d{0,8}$/;
const SourceParam = z.string().regex(/^[a-z0-9_-]{1,32}$/).optional().catch(undefined);

/**
 * Episodi del titolo (adapter, task 009): chiesti una volta per richiesta e
 * condivisi da player ed elenco, che arrivano in streaming senza bloccare la scheda.
 */
const loadEpisodes = cache((mediaId: number) => attempt(() => ensureEpisodes(mediaId)));

/** Stagioni e correlati (task 009): in streaming, dalla cache lunga della catena. */
async function SeasonsSection({ anilistId }: { anilistId: number }) {
  const r = await attempt(() => getFranchise(anilistId));
  if (r.ok) return <SeasonTiles items={r.value} />;
  const { t } = await getI18n();
  return <ErrorState text={t("seasons.error")} detail={r.error} plain />;
}

function Notice({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface-100 p-6 text-center">
      <span aria-hidden className="grid size-14 place-items-center rounded-full bg-surface-200 text-danger">
        <TriangleAlert className="size-6" />
      </span>
      <p className="text-title-sm">{title}</p>
      <p className="max-w-md text-body-sm text-ink-muted">{message}</p>
    </div>
  );
}

type Ctx = { userId: string; anilistId: number; mediaId: number; episode: number; source: string | undefined; detail: MediaDetailData };

/** Player e riga opzioni (task 009: in streaming; episodi e sorgente dagli adapter). */
async function PlayerSection({ userId, anilistId, mediaId, episode, source }: Ctx) {
  const list = await loadEpisodes(mediaId);
  const { t } = await getI18n();
  const available = list.ok && list.value.status === "ok" ? list.value.episodes : [];
  const sources = playbackSources(mediaId, episode);
  const preferred = source && sources.includes(source) ? source : undefined;
  let center: { player: Parameters<typeof PlayerArea>[0]["player"]; unavailable: React.ReactNode; current: string | undefined };
  if (!list.ok) {
    center = { player: null, unavailable: <ErrorState text={t("episodes.error")} detail={list.error} />, current: undefined };
  } else if (list.value.status === "unavailable") {
    center = { player: null, unavailable: <UnavailableNotice mediaId={mediaId} anilistId={anilistId} since={list.value.since} />, current: undefined };
  } else if (!available.some((e) => e.number === episode)) {
    center = {
      player: null,
      unavailable: <Notice title={t("episode.unavailable")} message={t("episode.notFound", { n: episode })} />,
      current: undefined,
    };
  } else {
    const playback = await resolvePlayback(mediaId, episode, { provider: preferred });
    if (!playback.ok) {
      center = { player: null, unavailable: <Notice title={t("episode.unavailable")} message={t(playback.reason)} />, current: preferred };
    } else {
      const next = available.find((e) => e.number > episode)?.number ?? null;
      center = {
        player: {
          mediaId,
          episode,
          src: playback.src,
          subs: playback.subs,
          startAt: getResumePosition(userId, mediaId, episode),
          openingAt: getOpeningAt(userId, anilistId),
          nextEpisode: next,
          nextHref: next ? watchHref(anilistId, next) : null,
        },
        unavailable: null,
        current: playback.provider,
      };
    }
  }
  const sourceLinks: SourceLink[] = sources.map((name, i) => ({
    label: t("player.sourceN", { n: i + 1 }),
    href: `${watchHref(anilistId, episode)}?source=${encodeURIComponent(name)}`,
    current: name === center.current,
  }));
  const prefs = getPreferences(userId);
  return (
    <PlayerArea
      player={center.player}
      unavailable={center.unavailable}
      options={{
        preferredQuality: prefs.preferredQuality,
        subtitlesEnabled: prefs.subtitlesEnabled,
        autoplay: prefs.autoplay,
        autoplayNext: prefs.autoplayNext,
        autoSkip: prefs.autoSkip,
      }}
      sources={sourceLinks}
      mediaId={mediaId}
      listState={getWatchlistState(userId, mediaId)}
    />
  );
}

/** Elenco episodi a destra del player (task 009: in streaming). */
async function EpisodesSection({ userId, anilistId, mediaId, episode, detail }: Ctx) {
  const list = await loadEpisodes(mediaId);
  const available = list.ok && list.value.status === "ok" ? list.value.episodes : [];
  if (available.length === 0) {
    const { t } = await getI18n();
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-line-strong p-6 text-body-sm text-ink-muted">
        {t("episodes.noneFound")}
      </div>
    );
  }
  const progressByEp = episodeProgress(userId, mediaId);
  const panelEpisodes: PanelEpisode[] = available.map((e) => ({
    number: e.number,
    title: detail.episodeTitles[e.number] ?? null,
    watched: progressByEp.get(e.number)?.watched ?? false,
  }));
  return <EpisodePanel key={`${anilistId}-${episode}`} anilistId={anilistId} episodes={panelEpisodes} current={episode} />;
}

/**
 * Pagina unica scheda/player (task 006, layout del task 007). Task 009: la
 * pagina aspetta solo il dettaglio AniList (una query) e mostra subito header,
 * scheda e lo spazio del player; player, episodi e "Stagioni e correlati"
 * arrivano in streaming, ognuno col suo skeleton, senza bloccarsi a vicenda.
 */
export default async function WatchPage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { anilistId: rawId, episode: rawEp } = await params;
  if (!POSITIVE_INT.test(rawId) || !POSITIVE_INT.test(rawEp)) notFound();
  const anilistId = Number(rawId);
  const episode = Number(rawEp);
  const source = SourceParam.parse((await searchParams).source);

  const r = await attempt(() => getAnimeDetail(anilistId));
  if (!r.ok) {
    if (r.cause instanceof AniListError && r.cause.notFound) notFound();
    const { t } = await getI18n();
    return <StatusPanel title={t("title.unavailable")} message={t("title.anilistDown", { error: r.error })} />;
  }
  if (!r.value) notFound();
  const { detail, mediaId } = r.value;
  const ctx: Ctx = { userId: user.id, anilistId, mediaId, episode, source, detail };
  const listState = getWatchlistState(user.id, mediaId);
  const { t } = await getI18n();

  return (
    <div className="-mt-2 flex flex-col gap-6">
      <nav aria-label={t("breadcrumb.label")} className="text-body-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="transition-colors hover:text-ink">
              {t("breadcrumb.home")}
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-3.5 text-ink-subtle" />
          </li>
          <li className="min-w-0">
            <Link href={animeHref(anilistId)} className="line-clamp-1 transition-colors hover:text-ink">
              {detail.title}
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-3.5 text-ink-subtle" />
          </li>
          <li aria-current="page" className="font-semibold text-brand">
            {t("common.episodeN", { n: episode })}
          </li>
        </ol>
      </nav>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_var(--spacing-rail-right)]">
        <Suspense key={`p-${anilistId}-${episode}-${source ?? ""}`} fallback={<PlayerSkeleton />}>
          <PlayerSection {...ctx} />
        </Suspense>
        {/* Il pannello riempie la cella: alto quanto il player, con la lista che scorre dentro. */}
        <div className="relative min-h-80">
          <div className="lg:absolute lg:inset-0">
            <Suspense key={`e-${anilistId}`} fallback={<EpisodePanelSkeleton />}>
              <EpisodesSection {...ctx} />
            </Suspense>
          </div>
        </div>
      </div>

      <AnimeInfo detail={detail} episode={episode} actions={<AddToListMenu mediaId={mediaId} state={listState} />} />

      <Section id="w-franchise" title={t("seasons.title")} className="mt-6">
        <Suspense key={`s-${anilistId}`} fallback={<SeasonTilesSkeleton />}>
          <SeasonsSection anilistId={anilistId} />
        </Suspense>
      </Section>
      <Section id="w-recs" title={t("recs.title")}>
        <MediaGrid items={detail.recommendations} columns="7" emptyText={t("recs.empty")} />
      </Section>
    </div>
  );
}
