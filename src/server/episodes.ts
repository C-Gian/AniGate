import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getActiveAdapters, type RegisteredAdapter } from "./adapters/registry";
import { kvDelete, kvGet, kvSet } from "./cache";
import { getDb } from "./db/client";
import { episodes, media } from "./db/schema";
import { getMediaById } from "./media";
import { DAY, HOUR, nowIso } from "./time";

/** TTL lista episodi (SPEC §8): oltre, al primo accesso si interrogano di nuovo gli adapter. */
export const EPISODES_TTL = DAY;
/** `unavailable` scade dopo 24h (SPEC §3.4). */
export const UNAVAILABLE_TTL = HOUR;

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
export async function ensureEpisodes(
  mediaId: number,
  adapters: RegisteredAdapter[] = getActiveAdapters(),
): Promise<EnsureResult> {
  const row = getMediaById(mediaId);
  if (!row) throw new Error(`media ${mediaId} inesistente`);

  if (row.availability === "unavailable" && row.unavailableAt) {
    const expired = Date.parse(row.unavailableAt) + UNAVAILABLE_TTL <= Date.now();
    if (!expired) return { status: "unavailable", since: row.unavailableAt };
  }

  const existing = listEpisodes(mediaId);
  if (existing.length > 0 && kvGet<boolean>(freshKey(mediaId))) {
    return { status: "ok", episodes: existing };
  }

  let responded = 0;
  for (const { adapter } of [...adapters].sort((a, b) => a.priority - b.priority)) {
    try {
      const refs = EpisodeRefs.parse(await adapter.episodes(row.anilistId));
      responded++;
      getDb().transaction((tx) => {
        for (const ref of refs) {
          tx.insert(episodes)
            .values({ mediaId, number: ref.number, provider: adapter.name, epId: ref.id })
            .onConflictDoUpdate({
              target: [episodes.mediaId, episodes.number, episodes.provider],
              set: { epId: ref.id },
            })
            .run();
        }
      });
    } catch {
      // Un adapter che fallisce non blocca gli altri (SPEC §3.3).
    }
  }

  const after = listEpisodes(mediaId);
  if (after.length === 0) {
    setAvailability(mediaId, true);
    return { status: "unavailable", since: nowIso() };
  }
  setAvailability(mediaId, false);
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
