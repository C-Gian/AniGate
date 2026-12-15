import { AiringList } from "@/components/home/AiringList";
import { ContinueWatchingList } from "@/components/home/ContinueWatchingList";
import { MediaGrid } from "@/components/media/MediaGrid";
import { ErrorState } from "@/components/states/StateBlocks";
import { getPopular, getSeasonal, getTrending, getUpcoming } from "@/server/anilist/api";
import type { MediaCardData } from "@/server/anilist/types";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { listContinueWatching } from "@/server/progress";

/** Sezioni della home: caricano dati dalle funzioni server e scelgono lo stato. */

export async function ContinueWatchingSection() {
  const user = await requireUser();
  const r = await attempt(() => listContinueWatching(user.id));
  return r.ok ? <ContinueWatchingList items={r.value} /> : <ErrorState detail={r.error} />;
}

async function grid(load: () => Promise<MediaCardData[]>) {
  const r = await attempt(load);
  return r.ok ? <MediaGrid items={r.value} /> : <ErrorState detail={r.error} />;
}

export const TrendingSection = () => grid(() => getTrending());
export const SeasonalSection = () => grid(() => getSeasonal());
export const PopularSection = () => grid(() => getPopular());

export async function UpcomingSection() {
  const r = await attempt(() => getUpcoming());
  return r.ok ? <AiringList items={r.value} /> : <ErrorState detail={r.error} />;
}
