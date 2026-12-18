"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/account/current";
import { kvClear } from "@/server/cache";
import { hideFromContinueWatching } from "@/server/continue-watching";
import { getI18n } from "@/i18n/server";
import { scheduleBlock, type ScheduleItem } from "@/server/schedule";
import { retryEpisodes } from "@/server/episodes";
import { runHealthCheck } from "@/server/health";
import { markAllSeen, markSeen } from "@/server/notifications";
import { prefetchEpisode, resolvePlayback, type Playback } from "@/server/playback";
import { localDay, saveProgress } from "@/server/progress";
import { addWatchSeconds, MAX_WATCH_SECONDS_PER_SAVE } from "@/server/watch-time";
import { setPreference } from "@/server/preferences";
import { NOTIFY_PREFERENCE, removeFromWatchlist, setWatchlistState, WATCHLIST_STATES } from "@/server/watchlist";

/**
 * Server action: unico punto d'ingresso delle mutazioni dalla UI. Input sempre
 * validato; ogni azione richiede un account (SPEC §18) e agisce solo sui suoi dati.
 */

const Id = z.coerce.number().int().positive();

/**
 * Salvataggio del player: posizione e durata dell'episodio; task 011 anche i
 * secondi di riproduzione reale dall'ultimo salvataggio, sommati al giorno di
 * oggi per l'activity calendar.
 */
export async function saveProgressAction(
  mediaId: number,
  episode: number,
  positionSeconds: number,
  durationSeconds: number | null = null,
  watchedSeconds = 0,
): Promise<void> {
  const user = await requireUser();
  const input = z
    .object({
      mediaId: Id,
      episode: Id,
      positionSeconds: z.number().finite().min(0),
      durationSeconds: z.number().finite().min(0).max(1_000_000).nullable(),
      watchedSeconds: z.number().finite().min(0).max(MAX_WATCH_SECONDS_PER_SAVE),
    })
    .parse({ mediaId, episode, positionSeconds, durationSeconds, watchedSeconds });
  saveProgress(user.id, input.mediaId, input.episode, input.positionSeconds, undefined, input.durationSeconds);
  addWatchSeconds(user.id, localDay(new Date()), input.watchedSeconds);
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

/** Menu "Aggiungi alla lista": una delle 4 liste, oppure "none" per togliere il titolo. */
export async function setWatchlistStateAction(mediaId: number, state: string): Promise<void> {
  const user = await requireUser();
  const input = z.object({ mediaId: Id, state: z.enum([...WATCHLIST_STATES, "none"]) }).parse({ mediaId, state });
  if (input.state === "none") removeFromWatchlist(user.id, input.mediaId);
  else setWatchlistState(user.id, input.mediaId, input.state);
  revalidatePath("/", "layout");
}

/** "Ricevi notifiche per gli elementi di questa lista" (task 006). */
export async function setListNotifyAction(state: string, enabled: boolean): Promise<void> {
  const user = await requireUser();
  const input = z.object({ state: z.enum(WATCHLIST_STATES), enabled: z.boolean() }).parse({ state, enabled });
  setPreference(user.id, NOTIFY_PREFERENCE[input.state], input.enabled);
  revalidatePath("/profile");
}

const PLAYER_OPTIONS = ["autoplay", "autoplayNext", "autoSkip"] as const;

/** Toggle sotto il player: Auto play, Auto next, Auto skip (preferenze sincronizzate). */
export async function setPlayerOptionAction(key: string, enabled: boolean): Promise<void> {
  const user = await requireUser();
  const input = z.object({ key: z.enum(PLAYER_OPTIONS), enabled: z.boolean() }).parse({ key, enabled });
  setPreference(user.id, input.key, input.enabled);
}

export async function retryEpisodesAction(formData: FormData): Promise<void> {
  await requireUser();
  const input = z.object({ mediaId: Id, anilistId: Id }).parse({
    mediaId: formData.get("mediaId"),
    anilistId: formData.get("anilistId"),
  });
  await retryEpisodes(input.mediaId);
  revalidatePath(`/watch/${input.anilistId}`, "layout");
}

export async function markNotificationSeenAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  markSeen(user.id, z.uuid().parse(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function markAllNotificationsSeenAction(): Promise<void> {
  const user = await requireUser();
  markAllSeen(user.id);
  revalidatePath("/", "layout");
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

/**
 * X di "Continua a guardare" (task 009): toglie il titolo solo da lì (chiave
 * sincronizzata con l'ora); watchlist, cronologia e progresso restano.
 */
export async function hideContinueWatchingAction(anilistId: number): Promise<void> {
  const user = await requireUser();
  hideFromContinueWatching(user.id, Id.parse(anilistId));
  revalidatePath("/");
}

/**
 * "Load more" dello schedule (task 009): le successive uscite di un giorno, in
 * ordine di popolarità, lette dallo schedule già in cache sul server.
 */
export async function loadMoreScheduleAction(day: string, offset: number): Promise<{ items: ScheduleItem[]; total: number }> {
  await requireUser();
  const input = z
    .object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), offset: z.number().int().min(0).max(1000) })
    .parse({ day, offset });
  const { f } = await getI18n();
  return scheduleBlock(input.day, input.offset, f);
}
