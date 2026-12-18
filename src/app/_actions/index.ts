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
import { EXTERNAL_ID, reverseAnilist, translateInBackground, translateLibraryEntry } from "@/server/totally/mapping";
import { setEpisodeWatched, setWatchlistState, trackWatched, WATCHLIST_STATES, type WriteOutcome } from "@/server/watchlist";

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
 * uscita) manda subito. Episodio appena visto (task 014: al 75%): posizione e
 * tracking To:Tally partono subito, non dopo 30 s.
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
  if (input.flush || nowWatched) await flushProgress(user);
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
 * Menu "Aggiungi alla lista": una delle 5 liste, oppure "none" per togliere il
 * titolo. Task 014: togliere un titolo con ID TMDB rimuove la serie da
 * To:Tally (anche dall'app, con gli episodi visti): serve `confirmed`.
 * Restituisce l'esito, che il menu mostra sotto di sé.
 */
export async function setWatchlistStateAction(mediaId: number, state: string, confirmed = false): Promise<WriteOutcome> {
  const user = await requireUser();
  const input = z.object({ mediaId: Id, state: z.enum([...WATCHLIST_STATES, "none"]), confirmed: z.boolean() }).parse({ mediaId, state, confirmed });
  const anilistId = getMediaById(input.mediaId)?.anilistId;
  if (!anilistId) throw new Error(`media ${input.mediaId} inesistente`);
  const result = await setWatchlistState(user, anilistId, input.state, input.confirmed);
  if (result.result !== "needsConfirm") revalidatePath("/", "layout");
  return result;
}

/**
 * Controllo "Visto / Non visto" della lista episodi (task 014, punto 7):
 * segna o toglie la spunta su To:Tally (o solo su AniGate per i titoli senza
 * TMDB) e aggiorna la posizione.
 */
export async function setEpisodeWatchedAction(mediaId: number, episode: number, watched: boolean): Promise<WriteOutcome> {
  const user = await requireUser();
  const input = z.object({ mediaId: Id, episode: Id, watched: z.boolean() }).parse({ mediaId, episode, watched });
  const anilistId = getMediaById(input.mediaId)?.anilistId;
  if (!anilistId) throw new Error(`media ${input.mediaId} inesistente`);
  const result = await setEpisodeWatched(user, anilistId, input.episode, input.watched);
  revalidatePath(`/watch/${anilistId}`, "layout");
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

/**
 * "Controlla traduzione" (task 014): "Calcola" / "Ricalcola" di una riga,
 * subito (coda "user"). Nessuna scrittura su To:Tally.
 */
export async function computeMappingAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const externalId = z.string().regex(EXTERNAL_ID).parse(formData.get("externalId"));
  const refresh = formData.get("refresh") === "1";
  try {
    await translateLibraryEntry(callerOf(user), externalId, { refresh, priority: "user" });
  } catch (error) {
    console.warn(`[mapping] traduzione di ${externalId} non calcolata: ${error instanceof Error ? error.message : String(error)}`);
  }
  revalidatePath("/settings/totally");
}

/** "Calcola questa pagina" (task 014): le righe non calcolate partono in background nella coda lazy. */
export async function computeMappingPageAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const ids = z.array(z.string().regex(EXTERNAL_ID)).max(50).parse(formData.getAll("externalId"));
  translateInBackground(callerOf(user), ids);
  revalidatePath("/settings/totally");
}

/**
 * Watchlist (task 014): anime AniList di una riga visibile della libreria,
 * chiesto dal client una riga alla volta. Legge prima la cache; `undefined` se
 * ora non si può sapere (AniZip non raggiungibile: la riga resta col link
 * `/totally/open/…`).
 */
export async function resolveAnilistAction(externalId: string): Promise<number | null | undefined> {
  await requireUser();
  const id = z.string().regex(EXTERNAL_ID).parse(externalId);
  try {
    return await reverseAnilist(id);
  } catch {
    return undefined;
  }
}
