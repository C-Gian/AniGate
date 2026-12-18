"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/account/current";
import { callerOf } from "@/server/account/sessions";
import { kvClear } from "@/server/cache";
import { hideFromContinueWatching } from "@/server/continue-watching";
import { getI18n } from "@/i18n/server";
import { scheduleBlock, type ScheduleItem } from "@/server/schedule";
import { retryEpisodes } from "@/server/episodes";
import { runHealthCheck } from "@/server/health";
import { markAllSeen, markSeen } from "@/server/notifications";
import { prefetchEpisode, resolvePlayback, type Playback } from "@/server/playback";
import { getMediaById } from "@/server/media";
import { flushProgress, localDay, saveProgress } from "@/server/progress";
import { addWatchSeconds, MAX_WATCH_SECONDS_PER_SAVE } from "@/server/watch-time";
import { setPreference } from "@/server/preferences";
import { getMapping } from "@/server/totally/mapping";
import { setWatchlistState, trackWatched, WATCHLIST_STATES } from "@/server/watchlist";

/**
 * Server action: unico punto d'ingresso delle mutazioni dalla UI. Input sempre
 * validato; ogni azione richiede un account (SPEC §18) e agisce solo sui suoi dati.
 */

const Id = z.coerce.number().int().positive();

/**
 * Salvataggio del player: posizione e durata dell'episodio; task 011 anche i
 * secondi di riproduzione reale dall'ultimo salvataggio, sommati al giorno di
 * oggi per l'activity calendar. Task 013: tutto nella coda di uscita verso
 * To:Tally (al massimo ogni 30 s); `flush` (pausa, fine, cambio episodio,
 * uscita) manda subito. Episodio appena visto (oltre l'80%): tracking To:Tally.
 */
export async function saveProgressAction(
  mediaId: number,
  episode: number,
  positionSeconds: number,
  durationSeconds: number | null = null,
  watchedSeconds = 0,
  flush = false,
): Promise<void> {
  const user = await requireUser();
  const input = z
    .object({
      mediaId: Id,
      episode: Id,
      positionSeconds: z.number().finite().min(0),
      durationSeconds: z.number().finite().min(0).max(1_000_000).nullable(),
      watchedSeconds: z.number().finite().min(0).max(MAX_WATCH_SECONDS_PER_SAVE),
      flush: z.boolean(),
    })
    .parse({ mediaId, episode, positionSeconds, durationSeconds, watchedSeconds, flush });
  const anilistId = getMediaById(input.mediaId)?.anilistId;
  if (!anilistId) throw new Error(`media ${input.mediaId} inesistente`);
  const nowWatched = await saveProgress(user, anilistId, input.episode, input.positionSeconds, input.durationSeconds);
  addWatchSeconds(user, localDay(new Date()), input.watchedSeconds);
  if (nowWatched) await trackWatched(user, anilistId, input.episode);
  if (input.flush) await flushProgress(user);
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

/**
 * Menu "Aggiungi alla lista": una delle 4 liste, oppure "none" per togliere il
 * titolo. Task 013: togliere una stagione che fa parte di una serie con altri
 * episodi visti rimuove tutta la serie da To:Tally: serve `confirmed`.
 */
export async function setWatchlistStateAction(mediaId: number, state: string, confirmed = false): Promise<{ needsConfirm: boolean }> {
  const user = await requireUser();
  const input = z.object({ mediaId: Id, state: z.enum([...WATCHLIST_STATES, "none"]), confirmed: z.boolean() }).parse({ mediaId, state, confirmed });
  const anilistId = getMediaById(input.mediaId)?.anilistId;
  if (!anilistId) throw new Error(`media ${input.mediaId} inesistente`);
  const result = await setWatchlistState(user, anilistId, input.state, input.confirmed);
  if (!result.needsConfirm) revalidatePath("/", "layout");
  return result;
}

const PLAYER_OPTIONS = ["autoplay", "autoplayNext", "autoSkip"] as const;

/** Toggle sotto il player: Auto play, Auto next, Auto skip (preferenze sincronizzate). */
export async function setPlayerOptionAction(key: string, enabled: boolean): Promise<void> {
  const user = await requireUser();
  const input = z.object({ key: z.enum(PLAYER_OPTIONS), enabled: z.boolean() }).parse({ key, enabled });
  await setPreference(user, input.key, input.enabled);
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
  await markSeen(user, z.string().min(1).max(100).parse(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function markAllNotificationsSeenAction(): Promise<void> {
  const user = await requireUser();
  await markAllSeen(user);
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
  await hideFromContinueWatching(user, Id.parse(anilistId));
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

/** "Controlla traduzione" (task 013, blocco H): ricalcola la traduzione di un titolo. Nessuna scrittura su To:Tally. */
export async function recalcMappingAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  await getMapping(callerOf(user), Id.parse(formData.get("anilistId")), { refresh: true });
  revalidatePath("/settings/totally");
}
