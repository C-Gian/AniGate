import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getActiveAdapters, getAllAdapters, type RegisteredAdapter } from "./adapters/registry";
import { cachedAiredEpisode } from "./anilist/api";
import { kvDelete, kvGet, kvSet } from "./cache";
import { getDb } from "./db/client";
import { episodes, media } from "./db/schema";
import { logProblem, problemContext } from "./log";
import { getMediaById } from "./media";
import { getProviderStates } from "./providers/state";
import { DAY, nowIso } from "./time";

/** TTL lista episodi (SPEC §8): oltre, al primo accesso si interrogano di nuovo gli adapter. */
export const EPISODES_TTL = DAY;
/** `unavailable` scade dopo 24h (SPEC §3.4). */
export const UNAVAILABLE_TTL = DAY;

const EpisodeRefs = z.array(z.object({ number: z.number().int().positive(), id: z.string().min(1) }));

export type EpisodeListItem = { number: number; providers: string[] };

export type EnsureResult =
  | { status: "ok"; episodes: EpisodeListItem[] }
  | { status: "unavailable"; since: string };

const freshKey = (mediaId: number) => `episodes:fresh:${mediaId}`;
const unavailableAiringKey = (mediaId: number) => `episodes:unavailable-airing:${mediaId}`;

export function listEpisodes(mediaId: number): EpisodeListItem[] {
  const rows = getDb()
    .select({ number: episodes.number, provider: episodes.provider })
    .from(episodes)
    .where(eq(episodes.mediaId, mediaId))
    .orderBy(asc(episodes.number))
    .all();
  const byNumber = new Map<number, string[]>();
  for (const r of rows) byNumber.set(r.number, [...(byNumber.get(r.number) ?? []), r.provider]);
  return [...byNumber.entries()].map(([number, providers]) => ({ number, providers }));
}

export function episodeRows(mediaId: number, number: number) {
  return getDb()
    .select()
    .from(episodes)
    .where(and(eq(episodes.mediaId, mediaId), eq(episodes.number, number)))
    .all();
}

function setAvailability(mediaId: number, unavailableAt: string | null): void {
  getDb()
    .update(media)
    .set({ availability: unavailableAt ? "unavailable" : "ok", unavailableAt })
    .where(eq(media.id, mediaId))
    .run();
}

/**
 * SPEC §3.2–3.4. Interroga gli adapter attivi in ordine di priorità e persiste
 * tutto ciò che risponde. Se alla fine non c'è nessun episodio, il media
 * diventa `unavailable` per 24h.
 */
export function ensureEpisodes(mediaId: number, adapters = getActiveAdapters()): Promise<EnsureResult> {
  const holder = globalThis as typeof globalThis & { __anigateEpisodes?: Map<number, Promise<EnsureResult>> };
  const inflight = holder.__anigateEpisodes ??= new Map();
  const running = inflight.get(mediaId);
  if (running) return running;
  const task = loadEpisodes(mediaId, adapters).finally(() => inflight.delete(mediaId));
  inflight.set(mediaId, task);
  return task;
}

async function loadEpisodes(mediaId: number, adapters: RegisteredAdapter[]): Promise<EnsureResult> {
  const row = getMediaById(mediaId);
  if (!row) throw new Error(`media ${mediaId} inesistente`);
  const missingCount = row.episodesCount === null && row.nextEpisode === null && row.status !== "NOT_YET_RELEASED";
  const aired = missingCount ? cachedAiredEpisode(row.anilistId) ?? 0 : 0;

  if (row.availability === "unavailable" && row.unavailableAt) {
    const retryAt = Date.parse(row.unavailableAt) + UNAVAILABLE_TTL;
    const newAiring = adapters.length > 0 && aired > 0 && aired > (kvGet<number>(unavailableAiringKey(mediaId)) ?? 0);
    if (retryAt > Date.now() && !newAiring) {
      logProblem("provider", "Titolo senza episodi: esito dalla cache", {
        anilistId: row.anilistId,
        title: row.title.slice(0, 160),
        checkedAt: row.unavailableAt,
        retryAt: new Date(retryAt).toISOString(),
      });
      return { status: "unavailable", since: row.unavailableAt };
    }
  }

  if (kvGet<boolean>(freshKey(mediaId))) {
    const existing = listEpisodes(mediaId);
    if (existing.length > 0 && (existing.at(-1)?.number ?? 0) >= aired && adapters.some(({ adapter }) =>
      existing.some((episode) => episode.providers.includes(adapter.name)),
    )) return { status: "ok", episodes: existing };
  }

  let responded = 0;
  const attempts: string[] = [];
  for (const { adapter } of [...adapters].sort((a, b) => a.priority - b.priority)) {
    let phase = "lettura";
    try {
      const refs = EpisodeRefs.parse(await adapter.episodes(row.anilistId));
      phase = "salvataggio";
      getDb().transaction((tx) => {
        for (let i = 0; i < refs.length; i += 200) {
          const batch = refs.slice(i, i + 200).map((ref) => ({
            mediaId, number: ref.number, provider: adapter.name, epId: ref.id,
          }));
          tx.insert(episodes)
            .values(batch)
            .onConflictDoUpdate({
              target: [episodes.mediaId, episodes.number, episodes.provider],
              set: { epId: sql`excluded.ep_id` },
              setWhere: sql`${episodes.epId} <> excluded.ep_id`,
            })
            .run();
        }
      });
      responded++;
      attempts.push(`${adapter.name}: ${refs.length === 0 ? "elenco vuoto" : `${refs.length} episodi`}`);
    } catch (error) {
      const { kind, status } = problemContext(error);
      const reason = error instanceof z.ZodError ? "risposta non valida" : kind;
      const details = [reason, status && `HTTP ${status}`].filter(Boolean).join(", ");
      attempts.push(`${adapter.name}: ${phase} fallita${details ? ` (${details})` : ""}`);
    }
  }

  const after = listEpisodes(mediaId);
  if (after.length === 0) {
    const since = nowIso();
    setAvailability(mediaId, since);
    if (missingCount) kvSet(unavailableAiringKey(mediaId), aired, UNAVAILABLE_TTL);
    const configured = getAllAdapters();
    const health = getProviderStates();
    const disabled = configured.flatMap(({ adapter }) => {
      const state = health.get(adapter.name);
      return state?.enabled === false ? [`${adapter.name} (${state.consecutiveFailures} fallimenti consecutivi)`] : [];
    });
    logProblem("provider", "Nessuna sorgente ha episodi per il titolo", {
      anilistId: row.anilistId,
      title: row.title.slice(0, 160),
      anilistStatus: row.status ?? "assente",
      episodesCount: row.episodesCount ?? "assente",
      nextEpisode: row.nextEpisode ?? "assente",
      lastAiredEpisode: aired || undefined,
      checkedAt: since,
      attempts: attempts.join(" | ") || (configured.length ? "nessun provider attivo" : "nessun provider configurato"),
      disabled: disabled.join(" | ") || undefined,
    });
    return { status: "unavailable", since };
  }
  if (row.availability !== "ok") setAvailability(mediaId, null);
  if (responded > 0) kvSet(freshKey(mediaId), true, EPISODES_TTL);
  return { status: "ok", episodes: after };
}

/** Pulsante "riprova" (SPEC §3.4): azzera subito il flag e ritenta. */
export async function retryEpisodes(
  mediaId: number,
  adapters: RegisteredAdapter[] = getActiveAdapters(),
): Promise<EnsureResult> {
  setAvailability(mediaId, null);
  kvDelete(freshKey(mediaId));
  return ensureEpisodes(mediaId, adapters);
}
