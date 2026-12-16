import { ChevronRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AnimeInfo } from "@/components/anime/AnimeInfo";
import { FranchiseGrid } from "@/components/anime/RelatedMedia";
import { UnavailableNotice } from "@/components/anime/UnavailableNotice";
import { MediaGrid } from "@/components/media/MediaGrid";
import { Section } from "@/components/media/Section";
import { PosterRowSkeleton } from "@/components/states/Skeletons";
import { ErrorState } from "@/components/states/StateBlocks";
import { StatusPanel } from "@/components/StatusPanel";
import { EpisodePanel, type PanelEpisode } from "@/components/watch/EpisodePanel";
import { PlayerArea, type SourceLink } from "@/components/watch/PlayerArea";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { animeHref, watchHref } from "@/lib/links";
import { getAnimeDetail, getFranchise } from "@/server/anilist/api";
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

/** Sotto la scheda: tutte le stagioni, film, special e OVA della catena. */
async function FranchiseSection({ anilistId }: { anilistId: number }) {
  const r = await attempt(() => getFranchise(anilistId));
  return r.ok ? <FranchiseGrid items={r.value} /> : <ErrorState text="Stagioni e correlati non disponibili." detail={r.error} />;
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

/**
 * Pagina unica scheda/player (task 006, layout del task 007): breadcrumb;
 * player (sorgenti in sovraimpressione, task 008) con la riga opzioni a
 * sinistra e episodi a destra, alti uguali
 * (sotto i 1024px gli episodi vanno sotto il player); sotto, la scheda a tutta
 * larghezza, poi "Stagioni e correlati" e i consigliati.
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
    return <StatusPanel title="Scheda non disponibile" message={`AniList non risponde: ${r.error}`} />;
  }
  if (!r.value) notFound();
  const { detail, mediaId } = r.value;

  const list = await attempt(() => ensureEpisodes(mediaId));
  const available = list.ok && list.value.status === "ok" ? list.value.episodes : [];
  const progressByEp = episodeProgress(user.id, mediaId);
  const panelEpisodes: PanelEpisode[] = available.map((e) => ({
    number: e.number,
    title: detail.episodeTitles[e.number] ?? null,
    watched: progressByEp.get(e.number)?.watched ?? false,
  }));

  const sources = playbackSources(mediaId, episode);
  const preferred = source && sources.includes(source) ? source : undefined;
  let center: { player: Parameters<typeof PlayerArea>[0]["player"]; unavailable: React.ReactNode; current: string | undefined };
  if (!list.ok) {
    center = { player: null, unavailable: <ErrorState text="Episodi non disponibili." detail={list.error} />, current: undefined };
  } else if (list.value.status === "unavailable") {
    center = { player: null, unavailable: <UnavailableNotice mediaId={mediaId} anilistId={anilistId} since={list.value.since} />, current: undefined };
  } else if (!available.some((e) => e.number === episode)) {
    center = {
      player: null,
      unavailable: <Notice title="Episodio non disponibile" message={`L'episodio ${episode} non è tra quelli trovati.`} />,
      current: undefined,
    };
  } else {
    const playback = await resolvePlayback(mediaId, episode, { provider: preferred });
    if (!playback.ok) {
      center = { player: null, unavailable: <Notice title="Episodio non disponibile" message={playback.reason} />, current: preferred };
    } else {
      const next = available.find((e) => e.number > episode)?.number ?? null;
      center = {
        player: {
          mediaId,
          episode,
          src: playback.src,
          subs: playback.subs,
          startAt: getResumePosition(user.id, mediaId, episode),
          openingAt: getOpeningAt(user.id, anilistId),
          nextEpisode: next,
          nextHref: next ? watchHref(anilistId, next) : null,
        },
        unavailable: null,
        current: playback.provider,
      };
    }
  }
  const sourceLinks: SourceLink[] = sources.map((name, i) => ({
    label: `Sorgente ${i + 1}`,
    href: `${watchHref(anilistId, episode)}?source=${encodeURIComponent(name)}`,
    current: name === center.current,
  }));
  const prefs = getPreferences(user.id);
  const listState = getWatchlistState(user.id, mediaId);

  return (
    <div className="-mt-2 flex flex-col gap-6">
      <nav aria-label="Percorso" className="text-body-sm text-ink-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="transition-colors hover:text-ink">
              Home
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
            Episodio {episode}
          </li>
        </ol>
      </nav>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_var(--spacing-rail-right)]">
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
          listState={listState}
        />
        {/* Il pannello riempie la cella: alto quanto il player, con la lista che scorre dentro. */}
        <div className="relative min-h-80">
          <div className="lg:absolute lg:inset-0">
            {available.length > 0 ? (
              <EpisodePanel key={`${anilistId}-${episode}`} anilistId={anilistId} episodes={panelEpisodes} current={episode} />
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-line-strong p-6 text-body-sm text-ink-muted">
                Nessun episodio trovato.
              </div>
            )}
          </div>
        </div>
      </div>

      <AnimeInfo detail={detail} episode={episode} actions={<AddToListMenu mediaId={mediaId} state={listState} />} />

      <Section id="w-franchise" title="Stagioni e correlati" className="mt-6">
        <Suspense fallback={<PosterRowSkeleton label="Cerco stagioni e titoli collegati…" />}>
          <FranchiseSection anilistId={anilistId} />
        </Suspense>
      </Section>
      <Section id="w-recs" title="Consigliati">
        <MediaGrid items={detail.recommendations} columns="7" emptyText="Nessun consiglio." />
      </Section>
    </div>
  );
}
