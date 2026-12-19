"use server";

import { logProblem, problemContext } from "@/server/log";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/account/current";
import { callerOf } from "@/server/account/sessions";
import { kvClear } from "@/server/cache";
import { hideFromContinueWatching } from "@/server/continue-watching";
import { getI18n } from "@/i18n/server";
import { airedEpisodeCount, hasAired } from "@/lib/airing";
import { scheduleBlock, type ScheduleItem } from "@/server/schedule";
import { listEpisodes, retryEpisodes } from "@/server/episodes";
import { runHealthCheck } from "@/server/health";
import { markAllSeen, markSeen } from "@/server/notifications";
import { discardPlayback, prefetchEpisode, resolvePlayback, selectedSource, type Playback } from "@/server/playback";
import { getMediaById } from "@/server/media";
import { flushProgress, localDay, saveProgress } from "@/server/progress";
import { addWatchSeconds, MAX_WATCH_SECONDS_PER_SAVE } from "@/server/watch-time";
import { setPreference } from "@/server/preferences";
import { searchCatalog } from "@/server/totally/api";
import { EXTERNAL_ID, reverseAnilist } from "@/server/totally/mapping";
import { hasWriteRetry } from "@/server/totally/outbox";
import { mappingOf, setEpisodeWatched, setManualLink, setWatchlistState, trackWatched, WATCHLIST_STATES, type WriteOutcome } from "@/server/watchlist";
import { visibleTitleStates, type TitleState } from "@/server/watchlist-index";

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
 * uscita) manda subito. La soglia di visione o il passaggio al successivo
 * dal player inviano subito sia la posizione sia il tracking.
 */
export async function saveProgressAction(
  mediaId: number,
  episode: number,
  positionSeconds: number,
  durationSeconds: number | null = null,
  watchedSeconds = 0,
  flush = false,
  advance = false,
): Promise<{ queued: boolean; title?: TitleState }> {
  const user = await requireUser();
  const input = z
    .object({
      mediaId: Id,
      episode: Id,
      positionSeconds: z.number().finite().min(0),
      durationSeconds: z.number().finite().min(0).max(1_000_000).nullable(),
      watchedSeconds: z.number().finite().min(0).max(MAX_WATCH_SECONDS_PER_SAVE),
      flush: z.boolean(),
      advance: z.boolean(),
    })
    .parse({ mediaId, episode, positionSeconds, durationSeconds, watchedSeconds, flush, advance });
  const media = getMediaById(input.mediaId);
  if (!media) throw new Error(`media ${input.mediaId} inesistente`);
  const { anilistId } = media;
  const aired = airedEpisodeCount(media.status, media.nextEpisode);
  if (!hasAired(input.episode, aired)) return { queued: false };
  const canAdvance = input.advance && hasAired(input.episode + 1, aired)
    && listEpisodes(input.mediaId).some((e) => e.number === input.episode + 1);
  // Task 015: i secondi reali contano anche per la soglia di Continue watching; al calendario vanno comunque.
  const { enteredContinue, nowWatched } = await saveProgress(user, anilistId, input.episode, input.positionSeconds, input.durationSeconds, input.watchedSeconds, canAdvance);
  addWatchSeconds(user, localDay(new Date()), input.watchedSeconds);
  if (enteredContinue) await setWatchlistState(user, anilistId, "watching", { automatic: true });
  if (nowWatched) await trackWatched(user, anilistId, input.episode);
  if (input.flush || nowWatched) await flushProgress(user);
  if ((enteredContinue || nowWatched) && !canAdvance) revalidatePath(`/watch/${anilistId}/${input.episode}`);
  const title = enteredContinue || nowWatched ? visibleTitleStates(user, [anilistId]).states[anilistId] : undefined;
  return { queued: hasWriteRetry(user.id, ["playback", "watch-time", "watchlist", "watched"]), title };
}

export async function refreshPlaybackAction(
  mediaId: number, episode: number, source?: string, refresh = true,
): Promise<Playback & { sourceKey?: string }> {
  await requireUser();
  const input = z.object({
    mediaId: Id,
    episode: Id,
    source: z.string().regex(/^[a-z0-9_:-]{1,64}$/i).optional(),
    refresh: z.boolean(),
  }).parse({ mediaId, episode, source, refresh });
  const media = getMediaById(input.mediaId);
  if (!media || !hasAired(input.episode, airedEpisodeCount(media.status, media.nextEpisode))) {
    return { ok: false, reason: "playback.noSources" };
  }
  const [provider, server] = input.source?.split(":") ?? [];
  const playback = await resolvePlayback(input.mediaId, input.episode, { provider, server, refresh: input.refresh });
  return playback.ok ? { ...playback, sourceKey: selectedSource(playback, input.source) } : playback;
}

export async function prefetchNextAction(mediaId: number, episode: number): Promise<boolean> {
  await requireUser();
  const input = z.object({ mediaId: Id, episode: Id }).parse({ mediaId, episode });
  const media = getMediaById(input.mediaId);
  if (!media || !hasAired(input.episode, airedEpisodeCount(media.status, media.nextEpisode))) return false;
  return prefetchEpisode(input.mediaId, input.episode);
}

export async function discardPlaybackAction(mediaId: number, episode: number): Promise<void> {
  await requireUser();
  const input = z.object({ mediaId: Id, episode: Id }).parse({ mediaId, episode });
  if (getMediaById(input.mediaId)) await discardPlayback(input.mediaId, input.episode);
}

/**
 * Menu "Aggiungi alla lista": una delle 5 liste, oppure "none" per togliere il
 * titolo. Task 014: togliere un titolo con ID TMDB rimuove la serie da
 * To:Tally (anche dall'app, con gli episodi visti): serve `confirmed`.
 * Restituisce l'esito, che il menu mostra sotto di sé.
 */
export async function setWatchlistStateAction(mediaId: number, state: string, confirmed = false, preview = false): Promise<WriteOutcome> {
  const user = await requireUser();
  const input = z.object({ mediaId: Id, state: z.enum([...WATCHLIST_STATES, "none"]), confirmed: z.boolean() }).parse({ mediaId, state, confirmed });
  const anilistId = getMediaById(input.mediaId)?.anilistId;
  if (!anilistId) throw new Error(`media ${input.mediaId} inesistente`);
  const result = await setWatchlistState(user, anilistId, input.state, { confirmed: input.confirmed });
  if (result.result !== "needsConfirm") {
    if (preview === true) {
      revalidatePath(`/anime/${anilistId}`);
      revalidatePath("/watchlist");
    } else revalidatePath("/", "layout");
  }
  return result;
}

/**
 * Controllo "Visto / Non visto" della lista episodi (task 014, punto 7):
 * segna o toglie la spunta su To:Tally (o solo su AniGate per i titoli senza
 * TMDB) e aggiorna la posizione.
 */
export async function setEpisodeWatchedAction(mediaId: number, episode: number, watched: boolean): Promise<WriteOutcome & { title?: TitleState }> {
  const user = await requireUser();
  const input = z.object({ mediaId: Id, episode: Id, watched: z.boolean() }).parse({ mediaId, episode, watched });
  const anilistId = getMediaById(input.mediaId)?.anilistId;
  if (!anilistId) throw new Error(`media ${input.mediaId} inesistente`);
  const result = await setEpisodeWatched(user, anilistId, input.episode, input.watched);
  revalidatePath(`/watch/${anilistId}`, "layout");
  return { ...result, title: visibleTitleStates(user, [anilistId]).states[anilistId] };
}

const PLAYER_OPTIONS = ["autoplay", "autoplayNext", "autoSkip"] as const;

/** Toggle sotto il player: Auto play, Auto next, Auto skip (preferenze sincronizzate). */
export async function setPlayerOptionAction(key: string, enabled: boolean): Promise<{ queued: boolean }> {
  const user = await requireUser();
  const input = z.object({ key: z.enum(PLAYER_OPTIONS), enabled: z.boolean() }).parse({ key, enabled });
  await setPreference(user, input.key, input.enabled);
  return { queued: hasWriteRetry(user.id, ["setting"]) };
}

export async function retryEpisodesAction(formData: FormData): Promise<void> {
  await requireUser();
  const input = z.object({ mediaId: Id, anilistId: Id }).parse({
    mediaId: formData.get("mediaId"),
    anilistId: formData.get("anilistId"),
  });
  await retryEpisodes(input.mediaId);
  revalidatePath(`/watch/${input.anilistId}`, "layout");
  revalidatePath(`/anime/${input.anilistId}`);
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
 * "Titoli da collegare" (task 015, punto 4): "Ricalcola" di un titolo con
 * episodi non abbinati, subito (coda "user"). Nessuna scrittura su To:Tally.
 */
export async function recomputeMappingAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const anilistId = Id.parse(Number(formData.get("anilistId")));
  try {
    await mappingOf(user, anilistId, { refresh: true, priority: "user" });
  } catch (error) {
    logProblem("totally", "Traduzione del titolo non ricalcolata", { anilistId, ...problemContext(error) });
  }
  revalidatePath("/settings", "layout");
}

/** Risultato della ricerca "Collega a To:Tally": copertina solo da image.tmdb.org (già consentito), altrimenti nessuna. */
export type CatalogChoice = { externalId: string; title: string; year: number | null; artworkUrl: string | null };

/**
 * "Collega a To:Tally" (task 015, punto 2c): ricerca nel catalogo To:Tally
 * (`GET /catalog/search`, coda "user") con la query dell'utente.
 */
export async function searchCatalogAction(query: string): Promise<{ items: CatalogChoice[] } | { error: string }> {
  const user = await requireUser();
  const q = z.string().trim().min(1).max(100).parse(query);
  try {
    const items = await searchCatalog(callerOf(user), q, "user");
    return {
      items: items
        .filter((i) => EXTERNAL_ID.test(i.externalId))
        .slice(0, 20)
        .map((i) => ({
          externalId: i.externalId,
          title: i.title ?? i.originalTitle ?? i.externalId,
          year: i.startDate?.year ?? null,
          artworkUrl: i.artworkUrl?.startsWith("https://image.tmdb.org/") ? i.artworkUrl : null,
        })),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** Salva (o con null toglie, "Scollega") il collegamento manuale `tmdbLink.<anilistId>` (task 015, punto 2c). */
export async function setManualLinkAction(anilistId: number, externalId: string | null): Promise<WriteOutcome> {
  const user = await requireUser();
  const input = z.object({ anilistId: Id, externalId: z.string().regex(EXTERNAL_ID).nullable() }).parse({ anilistId, externalId });
  const result = await setManualLink(user, input.anilistId, input.externalId);
  revalidatePath("/", "layout");
  return result;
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
