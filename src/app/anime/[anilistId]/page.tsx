import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AnimeHeader } from "@/components/anime/AnimeHeader";
import { EpisodeList } from "@/components/anime/EpisodeList";
import { RelationsGrid } from "@/components/anime/RelatedMedia";
import { UnavailableNotice } from "@/components/anime/UnavailableNotice";
import { WatchlistForm } from "@/components/anime/WatchlistForm";
import { MediaGrid } from "@/components/media/MediaGrid";
import { Section } from "@/components/media/Section";
import { ErrorState, LoadingState } from "@/components/states/StateBlocks";
import { StatusPanel } from "@/components/StatusPanel";
import { getAnimeDetail } from "@/server/anilist/api";
import { AniListError } from "@/server/anilist/transport";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { ensureEpisodes } from "@/server/episodes";
import { listHistory } from "@/server/progress";
import { getWatchlistState } from "@/server/watchlist";

type Props = { params: Promise<{ anilistId: string }> };

async function EpisodesSection({ userId, mediaId, anilistId }: { userId: string; mediaId: number; anilistId: number }) {
  const r = await attempt(() => ensureEpisodes(mediaId));
  if (!r.ok) return <ErrorState text="Episodi non disponibili." detail={r.error} />;
  if (r.value.status === "unavailable") {
    return <UnavailableNotice mediaId={mediaId} anilistId={anilistId} since={r.value.since} />;
  }
  const watched = new Map(
    listHistory(userId, 1000)
      .filter((h) => h.mediaId === mediaId)
      .map((h) => [h.episodeNumber, h.positionSeconds]),
  );
  return <EpisodeList anilistId={anilistId} episodes={r.value.episodes} watched={watched} />;
}

export default async function AnimePage({ params }: Props) {
  const user = await requireUser();
  const { anilistId: raw } = await params;
  if (!/^[1-9]\d{0,8}$/.test(raw)) notFound();
  const anilistId = Number(raw);

  const r = await attempt(() => getAnimeDetail(anilistId));
  if (!r.ok) {
    if (r.cause instanceof AniListError && r.cause.notFound) notFound();
    return <StatusPanel title="Scheda non disponibile" message={`AniList non risponde: ${r.error}`} />;
  }
  if (!r.value) notFound();
  const { detail, mediaId } = r.value;

  return (
    <div className="space-y-8">
      <AnimeHeader detail={detail} />
      <WatchlistForm mediaId={mediaId} anilistId={anilistId} state={getWatchlistState(user.id, mediaId)} />
      <Section id="a-episodes" title="Episodi">
        <Suspense fallback={<LoadingState text="Cerco gli episodi…" />}>
          <EpisodesSection userId={user.id} mediaId={mediaId} anilistId={anilistId} />
        </Suspense>
      </Section>
      <Section id="a-relations" title="Relazioni">
        <RelationsGrid relations={detail.relations} />
      </Section>
      <Section id="a-recs" title="Consigliati">
        <MediaGrid items={detail.recommendations} emptyText="Nessun consiglio." />
      </Section>
    </div>
  );
}
