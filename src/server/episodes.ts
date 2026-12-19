import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getActiveAdapters, type RegisteredAdapter } from "./adapters/registry";
import { kvDelete, kvGet, kvSet } from "./cache";
import { getDb } from "./db/client";
import { episodes, media } from "./db/schema";
import { getMediaById } from "./media";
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

function setAvailability(mediaId: number, unavailable: boolean): void {
  getDb()
    .update(media)
    .set(unavailable ? { availability: "unavailable", unavailableAt: nowIso() } : { availability: "ok", unavailableAt: null })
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

  if (row.availability === "unavailable" && row.unavailableAt) {
    const expired = Date.parse(row.unavailableAt) + UNAVAILABLE_TTL <= Date.now();
    if (!expired) return { status: "unavailable", since: row.unavailableAt };
  }

  if (kvGet<boolean>(freshKey(mediaId))) {
    const existing = listEpisodes(mediaId);
    if (existing.length > 0 && adapters.some(({ adapter }) =>
      existing.some((episode) => episode.providers.includes(adapter.name)),
    )) return { status: "ok", episodes: existing };
  }

  let responded = 0;
  for (const { adapter } of [...adapters].sort((a, b) => a.priority - b.priority)) {
    try {
      const refs = EpisodeRefs.parse(await adapter.episodes(row.anilistId));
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
    } catch {
      // Un adapter che fallisce non blocca gli altri (SPEC §3.3).
    }
  }

  const after = listEpisodes(mediaId);
  if (after.length === 0) {
    setAvailability(mediaId, true);
    return { status: "unavailable", since: nowIso() };
  }
  if (row.availability !== "ok") setAvailability(mediaId, false);
  if (responded > 0) kvSet(freshKey(mediaId), true, EPISODES_TTL);
  return { status: "ok", episodes: after };
}

/** Pulsante "riprova" (SPEC §3.4): azzera subito il flag e ritenta. */
export async function retryEpisodes(
  mediaId: number,
  adapters: RegisteredAdapter[] = getActiveAdapters(),
): Promise<EnsureResult> {
  setAvailability(mediaId, false);
  kvDelete(freshKey(mediaId));
  return ensureEpisodes(mediaId, adapters);
}
