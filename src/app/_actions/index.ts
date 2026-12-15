"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kvClear } from "@/server/cache";
import { retryEpisodes } from "@/server/episodes";
import { runHealthCheck } from "@/server/health";
import { markAllSeen, markSeen } from "@/server/notifications";
import { prefetchEpisode, resolvePlayback, type Playback } from "@/server/playback";
import { saveProgress } from "@/server/progress";
import { removeFromWatchlist, setWatchlistState, WATCHLIST_STATES } from "@/server/watchlist";

/** Server action: unico punto d'ingresso delle mutazioni dalla UI. Input sempre validato. */

const Id = z.coerce.number().int().positive();

export async function saveProgressAction(mediaId: number, episode: number, positionSeconds: number): Promise<void> {
  const input = z
    .object({ mediaId: Id, episode: Id, positionSeconds: z.number().finite().min(0) })
    .parse({ mediaId, episode, positionSeconds });
  saveProgress(input.mediaId, input.episode, input.positionSeconds);
}

export async function refreshPlaybackAction(mediaId: number, episode: number): Promise<Playback> {
  const input = z.object({ mediaId: Id, episode: Id }).parse({ mediaId, episode });
  return resolvePlayback(input.mediaId, input.episode, { refresh: true });
}

export async function prefetchNextAction(mediaId: number, episode: number): Promise<boolean> {
  const input = z.object({ mediaId: Id, episode: Id }).parse({ mediaId, episode });
  return prefetchEpisode(input.mediaId, input.episode);
}

export async function setWatchlistAction(formData: FormData): Promise<void> {
  const input = z
    .object({ mediaId: Id, anilistId: Id, state: z.enum([...WATCHLIST_STATES, "none"]) })
    .parse({ mediaId: formData.get("mediaId"), anilistId: formData.get("anilistId"), state: formData.get("state") });
  if (input.state === "none") removeFromWatchlist(input.mediaId);
  else setWatchlistState(input.mediaId, input.state);
  revalidatePath(`/anime/${input.anilistId}`);
  revalidatePath("/watchlist");
}

export async function retryEpisodesAction(formData: FormData): Promise<void> {
  const input = z.object({ mediaId: Id, anilistId: Id }).parse({
    mediaId: formData.get("mediaId"),
    anilistId: formData.get("anilistId"),
  });
  await retryEpisodes(input.mediaId);
  revalidatePath(`/anime/${input.anilistId}`);
}

export async function markNotificationSeenAction(formData: FormData): Promise<void> {
  markSeen(Id.parse(formData.get("id")));
  revalidatePath("/notifications");
}

export async function markAllNotificationsSeenAction(): Promise<void> {
  markAllSeen();
  revalidatePath("/notifications");
}

export async function clearCacheAction(): Promise<void> {
  kvClear();
  revalidatePath("/settings");
}

export async function runHealthCheckAction(): Promise<void> {
  await runHealthCheck();
  revalidatePath("/settings");
}
