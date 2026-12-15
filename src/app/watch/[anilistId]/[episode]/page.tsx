import Link from "next/link";
import { notFound } from "next/navigation";
import { Player } from "@/components/player/Player";
import { StatusPanel } from "@/components/StatusPanel";
import { getAnimeDetail } from "@/server/anilist/api";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { ensureEpisodes } from "@/server/episodes";
import { getMediaByAnilistId } from "@/server/media";
import { resolvePlayback } from "@/server/playback";
import { getPreferences } from "@/server/preferences";
import { getResumePosition } from "@/server/progress";

type Props = { params: Promise<{ anilistId: string; episode: string }> };

const POSITIVE_INT = /^[1-9]\d{0,8}$/;

/** Riga in `media` per l'anime: dal DB, altrimenti dal dettaglio AniList. */
async function mediaRow(anilistId: number) {
  const row = getMediaByAnilistId(anilistId);
  if (row) return row;
  const loaded = await getAnimeDetail(anilistId);
  return loaded ? getMediaByAnilistId(anilistId) : undefined;
}

export default async function WatchPage({ params }: Props) {
  const user = await requireUser();
  const { anilistId: rawId, episode: rawEp } = await params;
  if (!POSITIVE_INT.test(rawId) || !POSITIVE_INT.test(rawEp)) notFound();
  const anilistId = Number(rawId);
  const episode = Number(rawEp);

  const loaded = await attempt(() => mediaRow(anilistId));
  if (!loaded.ok) return <StatusPanel title="Player non disponibile" message={loaded.error} />;
  const row = loaded.value;
  if (!row) notFound();

  const list = await ensureEpisodes(row.id);
  if (list.status === "unavailable") {
    return <StatusPanel title="Non disponibile" message="Nessuna sorgente ha episodi per questo titolo." />;
  }
  if (!list.episodes.some((e) => e.number === episode)) {
    return <StatusPanel title="Episodio non disponibile" message={`L'episodio ${episode} non è tra quelli trovati.`} />;
  }

  const playback = await resolvePlayback(row.id, episode);
  if (!playback.ok) {
    return <StatusPanel title="Episodio non disponibile" message={playback.reason} />;
  }

  const next = list.episodes.find((e) => e.number > episode)?.number ?? null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <h1 className="text-base font-semibold">
          <Link href={`/anime/${anilistId}`} className="hover:underline">
            {row.title}
          </Link>{" "}
          — Episodio {episode}
        </h1>
        <span className="text-xs text-muted-foreground">sorgente: {playback.provider}</span>
      </div>
      <Player
        mediaId={row.id}
        episode={episode}
        src={playback.src}
        subs={playback.subs}
        startAt={getResumePosition(user.id, row.id, episode)}
        preferences={getPreferences(user.id)}
        nextEpisode={next}
        nextHref={next ? `/watch/${anilistId}/${next}` : null}
      />
    </div>
  );
}
