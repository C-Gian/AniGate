import { notFound, redirect } from "next/navigation";
import { StatusPanel } from "@/components/StatusPanel";
import { getI18n } from "@/i18n/server";
import { airedEpisodeCount, hasAired } from "@/lib/airing";
import { watchHref } from "@/lib/links";
import { getAnimeDetail } from "@/server/anilist/api";
import { AniListError } from "@/server/anilist/transport";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { listEpisodes } from "@/server/episodes";
import { getMediaByAnilistId, getMediaById } from "@/server/media";
import { nextEpisodeFor } from "@/server/progress";

type Props = { params: Promise<{ anilistId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Scheda (task 006): la scheda e il player sono una pagina unica
 * /watch/<id>/<ep>; qui si sceglie l'episodio da riprendere (o il primo) e si
 * rimanda lì.
 */
export default async function AnimePage({ params, searchParams }: Props) {
  const user = await requireUser();
  const { anilistId: raw } = await params;
  if (!/^[1-9]\d{0,8}$/.test(raw)) notFound();
  const anilistId = Number(raw);

  let media = getMediaByAnilistId(anilistId);
  if (!media) {
    const r = await attempt(() => getAnimeDetail(anilistId));
    if (!r.ok) {
      if (r.cause instanceof AniListError && r.cause.notFound) notFound();
      const { t } = await getI18n();
      return <StatusPanel title={t("title.unavailable")} message={t("title.anilistDown", { error: r.error })} />;
    }
    if (!r.value) notFound();
    media = getMediaById(r.value.mediaId);
    if (!media) notFound();
  }

  const next = await nextEpisodeFor(user, anilistId).catch(() => ({ episode: 1, resume: false }));
  const aired = airedEpisodeCount(media.status, media.nextEpisode);
  const known = listEpisodes(media.id).map((e) => e.number).filter((n) => hasAired(n, aired));
  let episode = next.episode;
  // Dopo l'ultimo episodio visto non c'è un "successivo": resta sull'ultimo disponibile.
  if (known.length > 0 && !known.includes(episode)) episode = known.filter((n) => n <= episode).at(-1) ?? known[0];
  // Pulsante Info del carousel (task 009): si passa avanti `info=1` e l'ancora della card.
  const info = (await searchParams).info === "1";
  redirect(info ? `${watchHref(anilistId, episode)}?info=1#info` : watchHref(anilistId, episode));
}
