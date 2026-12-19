import { TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { z } from "zod";
import { AnimeInfo } from "@/components/anime/AnimeInfo";
import { SeasonTiles } from "@/components/anime/RelatedMedia";
import { UnavailableNotice } from "@/components/anime/UnavailableNotice";
import { MediaGrid } from "@/components/media/MediaGrid";
import { Section } from "@/components/media/Section";
import { EpisodePanelSkeleton, PlayerSkeleton, SeasonTilesSkeleton } from "@/components/states/Skeletons";
import { ErrorState, InlineMessage } from "@/components/states/StateBlocks";
import { StatusPanel } from "@/components/StatusPanel";
import { EpisodePanel, type PanelEpisode } from "@/components/watch/EpisodePanel";
import { PlayerArea, type SourceLink } from "@/components/watch/PlayerArea";
import { ScrollToInfo } from "@/components/watch/ScrollToInfo";
import { getI18n } from "@/i18n/server";
import { airedEpisodeCount, hasAired } from "@/lib/airing";
import { watchHref } from "@/lib/links";
import { getAnimeDetail, getFranchise } from "@/server/anilist/api";
import type { MediaDetailData } from "@/server/anilist/types";
import { AniListError } from "@/server/anilist/transport";
import { requireUser, type User } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { ensureEpisodes } from "@/server/episodes";
import { getOpeningAt } from "@/server/opening";
import { playbackSources, resolvePlayback } from "@/server/playback";
import { DEFAULT_PREFERENCES, getPreferences } from "@/server/preferences";
import { getResumePosition } from "@/server/progress";
import { getTitleState, manualLinkOf, watchedEpisodesFor } from "@/server/watchlist";

type Props = {
  params: Promise<{ anilistId: string; episode: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const POSITIVE_INT = /^[1-9]\d{0,8}$/;
const SourceParam = z.string().regex(/^[a-z0-9_:-]{1,64}$/).optional().catch(undefined);
/** `?info=1` (pulsante Info del carousel, task 009): card info in vista, niente autoplay per questa apertura. */
const InfoParam = z.literal("1").optional().catch(undefined);
/** Titoli consigliati mostrati nella scheda (task 012). */
const MAX_RECS = 7;

/**
 * Episodi del titolo (adapter, task 009): chiesti una volta per richiesta e
 * condivisi da player ed elenco, che arrivano in streaming senza bloccare la scheda.
 */
const loadEpisodes = cache((mediaId: number, airedCount: number | null) =>
  attempt(async () => {
    if (airedCount === 0) return { status: "ok" as const, episodes: [] };
    const result = await ensureEpisodes(mediaId);
    if (result.status === "unavailable") return result;
    return { ...result, episodes: result.episodes.filter((e) => hasAired(e.number, airedCount)) };
  }),
);

/**
 * Stagioni e correlati (task 009): riquadri nella card info, in streaming
 * dalla cache lunga della catena. Senza altri titoli non compare nulla.
 */
async function SeasonsSection({ anilistId }: { anilistId: number }) {
  const r = await attempt(() => getFranchise(anilistId));
  if (r.ok) return <SeasonTiles items={r.value} />;
  const { t } = await getI18n();
  return (
    <InlineMessage kind="error" className="text-caption">
      {t("seasons.error")}
    </InlineMessage>
  );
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

type Ctx = {
  user: User;
  anilistId: number;
  mediaId: number;
  episode: number;
  source: string | undefined;
  detail: MediaDetailData;
  /** Aperta dal pulsante Info: il player non parte da solo. */
  info: boolean;
};

/** Player e riga opzioni (task 009: in streaming; episodi e sorgente dagli adapter). */
async function PlayerSection({ user, anilistId, mediaId, episode, source, detail, info }: Ctx) {
  const airedCount = airedEpisodeCount(detail.status, detail.nextEpisode?.episode ?? null);
  const future = !hasAired(episode, airedCount);
  const list = await loadEpisodes(mediaId, airedCount);
  const { t, f } = await getI18n();
  const available = list.ok && list.value.status === "ok" ? list.value.episodes : [];
  const previous = available.find((e) => e.number === episode - 1)?.number ?? null;
  const next = available.find((e) => e.number === episode + 1)?.number ?? null;
  const previousHref = previous ? watchHref(anilistId, previous) : null;
  const nextHref = next ? watchHref(anilistId, next) : null;
  const sources = future ? [] : playbackSources(mediaId, episode);
  const [sourceProvider, sourceServer] = (source ?? "").split(":");
  const preferred = sourceProvider && sources.includes(sourceProvider) ? sourceProvider : undefined;
  const providerLinks: SourceLink[] = sources.map((name, i) => ({
    label: t("player.sourceN", { n: i + 1 }),
    href: `${watchHref(anilistId, episode)}?source=${encodeURIComponent(name)}`,
    current: name === sourceProvider,
  }));
  let center: {
    player: Parameters<typeof PlayerArea>[0]["player"];
    unavailable: React.ReactNode;
    current: string | undefined;
    sources: SourceLink[];
  };
  if (future) {
    const date = detail.nextEpisode?.episode === episode ? new Date(detail.nextEpisode.airingAt) : null;
    const message = date
      ? t("episode.airsAt", { n: episode, date: f.slashDate(date), time: f.time(date) })
      : t("episode.notAired", { n: episode });
    center = { player: null, unavailable: <Notice title={t("episode.unavailable")} message={message} />, current: undefined, sources: [] };
  } else if (!list.ok) {
    center = { player: null, unavailable: <ErrorState text={t("episodes.error")} detail={list.error} />, current: undefined, sources: providerLinks };
  } else if (list.value.status === "unavailable") {
    center = { player: null, unavailable: <UnavailableNotice mediaId={mediaId} anilistId={anilistId} since={list.value.since} />, current: undefined, sources: providerLinks };
  } else if (!available.some((e) => e.number === episode)) {
    center = {
      player: null,
      unavailable: <Notice title={t("episode.unavailable")} message={t("episode.notFound", { n: episode })} />,
      current: undefined,
      sources: providerLinks,
    };
  } else {
    const playback = await resolvePlayback(mediaId, episode, {
      provider: preferred,
      server: sourceServer || undefined,
    });
    if (!playback.ok) {
      center = {
        player: null,
        unavailable: <Notice title={t("episode.unavailable")} message={t(playback.reason)} />,
        current: preferred,
        sources: providerLinks,
      };
    } else {
      center = {
        player: {
          mediaId,
          episode,
          src: playback.src,
          subs: playback.subs,
          startAt: await getResumePosition(user, anilistId, episode).catch(() => 0),
          openingAt: await getOpeningAt(user, anilistId).catch(() => null),
          intro: playback.intro ?? null,
          outro: playback.outro ?? null,
          nextEpisode: next,
          nextHref,
        },
        unavailable: null,
        current: playback.sources.find((s) => s.key === source)?.key ?? playback.sources[0]?.key,
        sources: playback.sources.map((s) => ({
          label: s.label,
          href: `${watchHref(anilistId, episode)}?source=${encodeURIComponent(s.key)}`,
          current: s.key === source || (!source && s.key === playback.sources[0]?.key),
        })),
      };
    }
  }
  const sourceLinks = center.sources;
  // Task 013: dati da To:Tally; se non risponde il player parte comunque con i default.
  const prefs = await getPreferences(user).catch(() => DEFAULT_PREFERENCES);
  // Task 014: lo stato di questo titolo solo (traduzione + `by-catalog`), mai la lista intera.
  const listState = await getTitleState(user, anilistId).catch(() => ({ state: null, extraOnly: false }));
  // Task 015: "Non collegato a To:Tally" con "Collega a To:Tally", o "Scollega" se il collegamento è manuale.
  const manual = await manualLinkOf(user, anilistId);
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
      listState={listState.state}
      listExtraOnly={listState.extraOnly}
      link={{ anilistId, query: detail.title, manual }}
      nextAiring={detail.nextEpisode}
      previousHref={previousHref}
      nextHref={nextHref}
      suppressAutoplay={info}
    />
  );
}

/** Elenco episodi a destra del player (task 009: in streaming). */
async function EpisodesSection({ user, anilistId, mediaId, episode, detail }: Ctx) {
  const list = await loadEpisodes(mediaId, airedEpisodeCount(detail.status, detail.nextEpisode?.episode ?? null));
  const available = list.ok && list.value.status === "ok" ? list.value.episodes : [];
  if (available.length === 0) {
    const { t } = await getI18n();
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-line-strong p-6 text-body-sm text-ink-muted">
        {t("episodes.noneFound")}
      </div>
    );
  }
  const watched = await watchedEpisodesFor(user, anilistId).catch(() => new Set<number>());
  const panelEpisodes: PanelEpisode[] = available.map((e) => ({
    number: e.number,
    title: detail.episodeTitles[e.number] ?? null,
    watched: watched.has(e.number),
  }));
  return <EpisodePanel key={`${anilistId}-${episode}`} anilistId={anilistId} mediaId={mediaId} episodes={panelEpisodes} current={episode} />;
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
  const query = await searchParams;
  const source = SourceParam.parse(query.source);
  const info = InfoParam.parse(query.info) === "1";

  const r = await attempt(() => getAnimeDetail(anilistId));
  if (!r.ok) {
    if (r.cause instanceof AniListError && r.cause.notFound) notFound();
    const { t } = await getI18n();
    return <StatusPanel title={t("title.unavailable")} message={t("title.anilistDown", { error: r.error })} />;
  }
  if (!r.value) notFound();
  const { detail, mediaId } = r.value;
  const ctx: Ctx = { user, anilistId, mediaId, episode, source, detail, info };
  const { t } = await getI18n();

  return (
    <div className="flex flex-col gap-6">
      {/*
        Task 012: sotto i 1536 px (telefono, tablet, portatile piccolo) una
        colonna sola: player a tutta larghezza, scheda, elenco episodi. Da
        1536 px player ed episodi affiancati, scheda sotto a tutta larghezza.
      */}
      <div className="grid gap-x-4 gap-y-6 [grid-template-areas:'player'_'info'_'episodes'] 2xl:grid-cols-[minmax(0,1fr)_var(--spacing-rail-right)] 2xl:[grid-template-areas:'player_episodes'_'info_info']">
        <div className="min-w-0 [grid-area:player]">
          <Suspense key={`p-${anilistId}-${episode}-${source ?? ""}-${info}`} fallback={<PlayerSkeleton />}>
            <PlayerSection {...ctx} />
          </Suspense>
        </div>
        {/* Affiancato, il pannello riempie la cella: alto quanto il player, con la lista che scorre dentro. */}
        <div className="relative min-h-80 min-w-0 [grid-area:episodes]">
          <div className="2xl:absolute 2xl:inset-0">
            <Suspense key={`e-${anilistId}`} fallback={<EpisodePanelSkeleton />}>
              <EpisodesSection {...ctx} />
            </Suspense>
          </div>
        </div>
        <div className="min-w-0 [grid-area:info]">
          <AnimeInfo
            detail={detail}
            episode={episode}
            seasons={
              <Suspense key={`s-${anilistId}`} fallback={<SeasonTilesSkeleton />}>
                <SeasonsSection anilistId={anilistId} />
              </Suspense>
            }
          />
        </div>
      </div>
      {info && <ScrollToInfo />}
      <Section id="w-recs" title={t("recs.title")}>
        {/* Task 012: al massimo 7 titoli consigliati. */}
        <MediaGrid items={detail.recommendations.slice(0, MAX_RECS)} columns="7" emptyText={t("recs.empty")} />
      </Section>
    </div>
  );
}
