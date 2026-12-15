"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/account/current";
import { kvClear } from "@/server/cache";
import { retryEpisodes } from "@/server/episodes";
import { runHealthCheck } from "@/server/health";
import { markAllSeen, markSeen } from "@/server/notifications";
import { prefetchEpisode, resolvePlayback, type Playback } from "@/server/playback";
import { saveProgress } from "@/server/progress";
import { removeFromWatchlist, setWatchlistState, WATCHLIST_STATES } from "@/server/watchlist";

/**
 * Server action: unico punto d'ingresso delle mutazioni dalla UI. Input sempre
 * validato; ogni azione richiede un account (SPEC §18) e agisce solo sui suoi dati.
 */

const Id = z.coerce.number().int().positive();

export async function saveProgressAction(
  mediaId: number,
  episode: number,
  positionSeconds: number,
  durationSeconds: number | null = null,
): Promise<void> {
  const user = await requireUser();
  const input = z
    .object({
      mediaId: Id,
      episode: Id,
      positionSeconds: z.number().finite().min(0),
      durationSeconds: z.number().finite().min(0).max(1_000_000).nullable(),
    })
    .parse({ mediaId, episode, positionSeconds, durationSeconds });
  saveProgress(user.id, input.mediaId, input.episode, input.positionSeconds, undefined, input.durationSeconds);
}

export async function refreshPlaybackAction(mediaId: number, episode: number): Promise<Playback> {
  await requireUser();
  const input = z.object({ mediaId: Id, episode: Id }).parse({ mediaId, episode });
  return resolvePlayback(input.mediaId, input.episode, { refresh: true });
}

export async function prefetchNextAction(mediaId: number, episode: number): Promise<boolean> {
  await requireUser();
  const input = z.object({ mediaId: Id, episode: Id }).parse({ mediaId, episode });
  return prefetchEpisode(input.mediaId, input.episode);
}

export async function setWatchlistAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const input = z
    .object({ mediaId: Id, anilistId: Id, state: z.enum([...WATCHLIST_STATES, "none"]) })
    .parse({ mediaId: formData.get("mediaId"), anilistId: formData.get("anilistId"), state: formData.get("state") });
  if (input.state === "none") removeFromWatchlist(user.id, input.mediaId);
  else setWatchlistState(user.id, input.mediaId, input.state);
  revalidatePath(`/anime/${input.anilistId}`);
  revalidatePath("/watchlist");
}

export async function retryEpisodesAction(formData: FormData): Promise<void> {
  await requireUser();
  const input = z.object({ mediaId: Id, anilistId: Id }).parse({
    mediaId: formData.get("mediaId"),
    anilistId: formData.get("anilistId"),
  });
  await retryEpisodes(input.mediaId);
  revalidatePath(`/anime/${input.anilistId}`);
}

export async function markNotificationSeenAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  markSeen(user.id, z.uuid().parse(formData.get("id")));
  revalidatePath("/notifications");
}

export async function markAllNotificationsSeenAction(): Promise<void> {
  const user = await requireUser();
  markAllSeen(user.id);
  revalidatePath("/notifications");
}

export async function clearCacheAction(): Promise<void> {
  await requireUser();
  kvClear();
  revalidatePath("/settings");
}

export async function runHealthCheckAction(): Promise<void> {
  await requireUser();
  await runHealthCheck();
  revalidatePath("/settings");
}
