import { logProblem, problemContext } from "./log";
import { airedEpisodeCount, hasAired } from "@/lib/airing";
import { callerOf, type User } from "./account/sessions";
import { refreshMediaMeta } from "./anilist/api";
import { kvDelete, kvGet, kvSet } from "./cache";
import { continueHidden, isHiddenFromContinue } from "./continue-watching";
import { getMediaByAnilistId } from "./media";
import { DAY, nowIso } from "./time";
import { getPlayback, getPlaybackFor } from "./totally/api";
import { flushUser, pendingPlayback, queuePlayback } from "./totally/outbox";
import { cachedRead, invalidateRead, peekRead, putRead } from "./totally/read-cache";
import type { PlaybackItem } from "./totally/schemas";
import { watchSecondsByDay } from "./watch-time";

/**
 * Posizioni degli episodi (task 013, blocco F; contratto §1). Il player salva
 * ogni 5 s: la posizione va subito nella coda di uscita (che la fonde con le
 * altre) e parte verso To:Tally al massimo ogni 30 s, o subito alla pausa, al
 * cambio episodio e all'uscita dalla pagina. Le letture uniscono To:Tally e le
 * posizioni ancora in coda (vince la più recente).
 */

/** Intervallo di salvataggio del player (SPEC §3.7). */
export const PROGRESS_SAVE_INTERVAL_MS = 5_000;

/** Un episodio conta come visto oltre questa frazione della durata (task 006; 75% dal task 014). */
export const WATCHED_FRACTION = 0.75;

/**
 * Task 015, punto 5: un episodio entra in Continue watching (e la posizione va
 * a To:Tally) solo dopo almeno 60 s di riproduzione reale di quell'episodio,
 * oppure con la posizione oltre i 3 minuti, oppure al 75% (visto).
 */
export const CONTINUE_MIN_PLAYED_SECONDS = 60;
export const CONTINUE_MIN_POSITION_SECONDS = 180;

/** Settimane dell'activity calendar del profilo (task 006). */
export const ACTIVITY_WEEKS = 60;

export type ProgressEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  episodeNumber: number;
  positionSeconds: number;
  durationSeconds: number | null;
  watchedAt: string | null;
  updatedAt: string;
};

const RECENT = "playback:recent";
const forAnime = (anilistId: number) => `playback:${anilistId}`;
const epKey = (i: Pick<PlaybackItem, "anilistId" | "episode">) => `${i.anilistId}:${i.episode}`;

/** Unisce più elenchi di posizioni: per anime + episodio vince l'aggiornamento più recente. */
function merge(...lists: PlaybackItem[][]): PlaybackItem[] {
  const out = new Map<string, PlaybackItem>();
  for (const item of lists.flat()) {
    const prev = out.get(epKey(item));
    if (!prev || item.updatedAtUtc > prev.updatedAtUtc) out.set(epKey(item), { ...item, watchedAtUtc: prev?.watchedAtUtc ?? item.watchedAtUtc });
    else if (!prev.watchedAtUtc && item.watchedAtUtc) out.set(epKey(item), { ...prev, watchedAtUtc: item.watchedAtUtc });
  }
  return [...out.values()];
}

/** Posizioni di un anime (To:Tally + coda). */
export async function positionsFor(user: User, anilistId: number): Promise<Map<number, PlaybackItem>> {
  const remote = await cachedRead(user, forAnime(anilistId), () => getPlaybackFor(callerOf(user), anilistId));
  const pending = pendingPlayback(user.id).filter((i) => i.anilistId === anilistId);
  return new Map(merge(remote, pending).map((i) => [i.episode, i]));
}

/** Ultime posizioni (tutti gli anime, più recenti prima). */
async function recentPositions(user: User, limit = 50): Promise<PlaybackItem[]> {
  const remote = await cachedRead(user, `${RECENT}:${limit}`, () => getPlayback(callerOf(user), limit));
  return merge(remote, pendingPlayback(user.id)).sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc));
}

/** Dopo un invio riuscito: le posizioni inviate entrano nella cache delle letture. */
export function rememberSentPlayback(user: { id: string }, items: PlaybackItem[]): void {
  for (const anilistId of new Set(items.map((i) => i.anilistId))) {
    const cached = peekRead<PlaybackItem[]>(user, forAnime(anilistId));
    if (cached) putRead(user, forAnime(anilistId), merge(cached, items.filter((i) => i.anilistId === anilistId)));
  }
  invalidateRead(user, `${RECENT}:50`);
  invalidateRead(user, `${RECENT}:200`);
}

/**
 * Posizione sotto soglia (task 015): solo nella cache locale (`kv_cache`,
 * chiave `local-playback:<utente>:<anilistId>:<episodio>`, 30 giorni), per
 * riprendere su questo PC; con i secondi di riproduzione reale sommati.
 */
type LocalPosition = { positionSeconds: number; durationSeconds: number | null; playedSeconds: number; updatedAtUtc: string };
const localKey = (user: { id: string }, anilistId: number, episode: number) => `local-playback:${user.id}:${anilistId}:${episode}`;
const LOCAL_TTL_MS = 30 * DAY;

/** Ricontrolla la coda subito prima di calcolare e scrivere la nuova posizione. */
function mergePendingPosition(user: User, anilistId: number, episode: number, stored?: PlaybackItem): PlaybackItem | undefined {
  const pending = pendingPlayback(user.id).filter((p) => p.anilistId === anilistId && p.episode === episode);
  return merge(stored ? [stored] : [], pending)[0];
}

/**
 * Salva la posizione (secondi interi). Task 015: finché l'episodio non ha una
 * posizione su To:Tally (o in coda), resta nella cache locale fino alla soglia
 * (`CONTINUE_MIN_PLAYED_SECONDS` di riproduzione reale sommata, oppure
 * posizione oltre `CONTINUE_MIN_POSITION_SECONDS`, oppure il 75%); da lì va a
 * To:Tally ed entra in Continue watching. Gli episodi già su To:Tally restano come sono. Con la durata l'episodio diventa "visto"
 * la prima volta che la posizione raggiunge la soglia dal basso, oppure
 * quando si passa al successivo col controllo del player o con Auto next.
 * `watchedAtUtc` poi non cambia più: non scatta di nuovo né riguardandolo.
 * Distingue il primo ingresso in Continua a guardare dalla nuova spunta.
 */
export async function saveProgress(
  user: User,
  anilistId: number,
  episode: number,
  positionSeconds: number,
  durationSeconds: number | null = null,
  playedSeconds = 0,
  advance = false,
): Promise<{ enteredContinue: boolean; nowWatched: boolean }> {
  const stored = (await positionsFor(user, anilistId)).get(episode);
  const before = mergePendingPosition(user, anilistId, episode, stored);
  const local = before ? undefined : kvGet<LocalPosition>(localKey(user, anilistId, episode));
  const position = Math.max(0, Math.floor(positionSeconds));
  const now = nowIso();
  const duration =
    durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.round(durationSeconds)
      : (before?.durationSeconds ?? local?.durationSeconds ?? null);
  const previous = before?.positionSeconds ?? local?.positionSeconds ?? 0;
  const crossed = duration !== null && position >= duration * WATCHED_FRACTION && previous < duration * WATCHED_FRACTION;
  const markWatched = crossed || advance;
  if (!before) {
    const played = (local?.playedSeconds ?? 0) + Math.max(0, Math.floor(playedSeconds));
    if (!markWatched && played < CONTINUE_MIN_PLAYED_SECONDS && position <= CONTINUE_MIN_POSITION_SECONDS) {
      kvSet(localKey(user, anilistId, episode), { positionSeconds: position, durationSeconds: duration, playedSeconds: played, updatedAtUtc: now } satisfies LocalPosition, LOCAL_TTL_MS);
      return { enteredContinue: false, nowWatched: false };
    }
    kvDelete(localKey(user, anilistId, episode));
  }
  const watchedAt = before?.watchedAtUtc ?? (markWatched ? now : null);
  queuePlayback(user, { anilistId, episode, positionSeconds: position, durationSeconds: duration, watchedAtUtc: watchedAt, updatedAtUtc: now });
  return { enteredContinue: !before, nowWatched: !before?.watchedAtUtc && watchedAt !== null };
}

/**
 * "Visto" segnato a mano (task 014): la posizione dell'episodio prende
 * `watchedAtUtc` se non l'aveva (la posizione resta quella di prima).
 */
export async function setWatchedPosition(user: User, anilistId: number, episode: number): Promise<boolean> {
  const stored = (await positionsFor(user, anilistId)).get(episode);
  const before = mergePendingPosition(user, anilistId, episode, stored);
  if (before?.watchedAtUtc) return false;
  const at = nowIso();
  const local = before ? undefined : kvGet<LocalPosition>(localKey(user, anilistId, episode));
  queuePlayback(user, {
    anilistId,
    episode,
    positionSeconds: Math.floor(before?.positionSeconds ?? local?.positionSeconds ?? 0),
    durationSeconds: before?.durationSeconds ?? local?.durationSeconds ?? null,
    watchedAtUtc: at,
    updatedAtUtc: at,
  });
  if (local) kvDelete(localKey(user, anilistId, episode));
  return !before;
}

/** Pausa, cambio episodio, uscita dalla pagina: posizioni e secondi partono subito. */
export async function flushProgress(user: User): Promise<void> {
  await flushUser(user);
}

/** Progresso visibile per episodio, inclusa la posizione precedente alla soglia di Continua a guardare. */
export function episodePosition(user: User, anilistId: number, episode: number, remote: ReadonlyMap<number, PlaybackItem>) {
  return remote.get(episode) ?? kvGet<LocalPosition>(localKey(user, anilistId, episode));
}

/** Posizione da cui riprendere (0 se mai visto). */
export async function getResumePosition(user: User, anilistId: number, episode: number): Promise<number> {
  const remote = await positionsFor(user, anilistId).catch(() => new Map<number, PlaybackItem>());
  return Math.floor(episodePosition(user, anilistId, episode, remote)?.positionSeconds ?? 0);
}

/** Anime che non sono ancora nel catalogo locale: dati AniList in `media` (una richiesta ogni 50). */
async function ensureMedia(anilistIds: number[]): Promise<void> {
  const missing = anilistIds.filter((id) => !getMediaByAnilistId(id));
  if (missing.length === 0) return;
  try {
    await refreshMediaMeta(missing);
  } catch (error) {
    logProblem("anilist", "Metadati di Continua a guardare non disponibili", { titles: missing.length, ...problemContext(error) });
  }
}

/** "Continua a guardare": per ogni anime solo l'ultimo episodio toccato. */
export async function listContinueWatching(user: User, limit = 12): Promise<ProgressEntry[]> {
  const hidden = await continueHidden(user);
  const items = (await recentPositions(user)).filter((i) => !isHiddenFromContinue(hidden, i.anilistId, i.updatedAtUtc));
  await ensureMedia(items.map((i) => i.anilistId));
  const latest = new Map<number, ProgressEntry>();
  for (const i of items) {
    if (latest.has(i.anilistId)) continue;
    const row = getMediaByAnilistId(i.anilistId);
    if (!row || !hasAired(i.episode, airedEpisodeCount(row.status, row.nextEpisode))) continue;
    latest.set(i.anilistId, {
      mediaId: row.id,
      anilistId: i.anilistId,
      title: row.title,
      coverUrl: row.coverUrl,
      episodeNumber: i.episode,
      positionSeconds: Math.floor(i.positionSeconds),
      durationSeconds: i.durationSeconds,
      watchedAt: i.watchedAtUtc,
      updatedAt: i.updatedAtUtc,
    });
    if (latest.size >= limit) break;
  }
  return [...latest.values()];
}

/** Riprende la stessa voce di Continua a guardare, oppure apre il primo episodio. */
export async function nextEpisodeFor(user: User, anilistId: number): Promise<{ episode: number; resume: boolean }> {
  const row = getMediaByAnilistId(anilistId);
  const aired = row ? airedEpisodeCount(row.status, row.nextEpisode) : null;
  const [positions, hidden] = await Promise.all([positionsFor(user, anilistId), continueHidden(user)]);
  const last = [...positions.values()]
    .filter((p) => hasAired(p.episode, aired) && !isHiddenFromContinue(hidden, anilistId, p.updatedAtUtc))
    .sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc))[0];
  return last ? { episode: last.episode, resume: true } : { episode: 1, resume: false };
}

/** Giorno di calendario locale (YYYY-MM-DD) di un istante. */
export function localDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export type ActivityDay = { date: string; minutes: number };
export type Activity = { weeks: ActivityDay[][]; totalMinutes: number };

/**
 * Activity calendar (task 006): ultime 60 settimane, una colonna per settimana
 * (lunedì → domenica, 7 righe), giorni nel fuso del PC. Task 013: minuti dai
 * secondi guardati su To:Tally (`GET watch-time`) più quelli ancora in coda.
 */
export async function activityCalendar(user: User, now: Date = new Date()): Promise<Activity> {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - mondayOffset - (ACTIVITY_WEEKS - 1) * 7);
  const tracked = await watchSecondsByDay(user, localDay(start), localDay(today));
  const weeks: ActivityDay[][] = [];
  let totalMinutes = 0;
  for (let w = 0; w < ACTIVITY_WEEKS; w++) {
    const week: ActivityDay[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      if (date > today) break;
      const key = localDay(date);
      const minutes = Math.round((tracked.get(key) ?? 0) / 60);
      totalMinutes += minutes;
      week.push({ date: key, minutes });
    }
    weeks.push(week);
  }
  return { weeks, totalMinutes };
}
