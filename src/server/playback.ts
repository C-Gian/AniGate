import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getAllAdapters, type RegisteredAdapter } from "./adapters/registry";
import { kvDeletePrefix, kvGet, kvSet } from "./cache";
import { getDb } from "./db/client";
import { media } from "./db/schema";
import { episodeRows } from "./episodes";
import { logProblem, problemContext } from "./log";
import { isProviderEnabled } from "./providers/state";
import { proxyPath } from "./proxy/sign";
import { HOUR } from "./time";

/** TTL resolve (SPEC §8). */
export const RESOLVE_TTL = HOUR;

const HttpUrl = z.url({ protocol: /^https?$/ });
const SkipSchema = z.object({ start: z.number(), end: z.number() });
const ResolveSchema = z.object({
  m3u8: HttpUrl,
  subs: z.array(z.object({ lang: z.string(), label: z.string(), url: HttpUrl })),
  intro: SkipSchema.optional(),
  outro: SkipSchema.optional(),
  sources: z.array(z.object({ key: z.string(), label: z.string() })).optional(),
});

export type Playback =
  | {
      ok: true;
      provider: string;
      src: string;
      subs: { lang: string; label: string; src: string }[];
	  intro?: { start: number; end: number };
      outro?: { start: number; end: number };
      sources: { key: string; label: string }[];
      serverFallback: boolean;
    }
  | {
      ok: false;
      /** Chiave del dizionario (task 009). */
      reason: "playback.noSources" | "playback.allFailed";
    };

const episodePrefix = (mediaId: number, episode: number) => `resolve:v2:${mediaId}:${episode}:`;
const resolveKey = (mediaId: number, episode: number, provider: string, epId: string, server?: string) =>
  episodePrefix(mediaId, episode) + JSON.stringify([provider, epId, server ?? ""]);

type ResolveHolder = typeof globalThis & { __anigateResolveTail?: Map<string, Promise<void>> };

async function forEpisode<T>(mediaId: number, episode: number, work: () => Promise<T>): Promise<T> {
  const holder = globalThis as ResolveHolder;
  const pending = holder.__anigateResolveTail ??= new Map();
  const key = episodePrefix(mediaId, episode);
  const task = (pending.get(key) ?? Promise.resolve()).then(work);
  const tail = task.then(() => undefined, () => undefined);
  pending.set(key, tail);
  try {
    return await task;
  } finally {
    if (pending.get(key) === tail) pending.delete(key);
  }
}

export async function discardPlayback(mediaId: number, episode: number): Promise<void> {
  await forEpisode(mediaId, episode, async () => {
    kvDeletePrefix(episodePrefix(mediaId, episode));
  });
}

/**
 * Righe di quell'episodio, in ordine di priorità, solo provider attivi con
 * adapter. `preferred` (sorgente scelta a mano, task 006) va per prima.
 */
function candidates(mediaId: number, episode: number, registered: RegisteredAdapter[], preferred?: string) {
  const adapters = new Map(registered.map((r) => [r.adapter.name, r]));
  const rank = (name: string, priority: number) => (name === preferred ? -Infinity : priority);
  return episodeRows(mediaId, episode)
    .flatMap((row) => {
      const reg = adapters.get(row.provider);
      return reg && isProviderEnabled(row.provider) ? [{ row, reg }] : [];
    })
    .sort((a, b) => rank(a.row.provider, a.reg.priority) - rank(b.row.provider, b.reg.priority));
}

/** Sorgenti (provider attivi) che hanno l'episodio, in ordine di priorità: per il selettore del player. */
export function playbackSources(mediaId: number, episode: number, registered: RegisteredAdapter[] = getAllAdapters()): string[] {
  return candidates(mediaId, episode, registered).map((c) => c.row.provider);
}

/** Quale sorgente pubblicare come attiva dopo la scelta o il fallback. */
export function selectedSource(playback: Extract<Playback, { ok: true }>, requested?: string): string {
  const selected = playback.serverFallback ? undefined : playback.sources.find((source) => source.key === requested)?.key;
  return selected ?? playback.sources[0]?.key ?? playback.provider;
}

/**
 * SPEC §3.5: prova i provider che hanno l'episodio, in ordine di priorità,
 * con fallback sul successivo a ogni errore. Restituisce solo path /api/proxy firmati.
 */
type ResolveOptions = { refresh?: boolean; adapters?: RegisteredAdapter[]; provider?: string; server?: string };

export function resolvePlayback(
  mediaId: number,
  episode: number,
  options: ResolveOptions = {},
): Promise<Playback> {
  return forEpisode(mediaId, episode, () => resolveEpisode(mediaId, episode, options));
}

async function resolveEpisode(mediaId: number, episode: number, options: ResolveOptions): Promise<Playback> {
  if (options.refresh) kvDeletePrefix(episodePrefix(mediaId, episode));
  const list = candidates(mediaId, episode, options.adapters ?? getAllAdapters(), options.provider);
  if (list.length === 0) return { ok: false, reason: "playback.noSources" };

  for (const [index, { row, reg }] of list.entries()) {
    const server = row.provider === options.provider ? options.server : undefined;
    const key = resolveKey(mediaId, episode, row.provider, row.epId, server);
    let serverFallback = false;
    try {
      let resolved = ResolveSchema.safeParse(kvGet<unknown>(key)).data;
      if (!resolved) {
        try {
          resolved = ResolveSchema.parse(await reg.adapter.resolve(row.epId, server));
          kvSet(key, resolved, RESOLVE_TTL);
        } catch (error) {
          if (!server) throw error;
          logProblem("provider", "Server richiesto non disponibile, uso della sorgente predefinita", {
            mediaId, episode, server: index + 1, ...problemContext(error),
          });
          serverFallback = true;
          const defaultKey = resolveKey(mediaId, episode, row.provider, row.epId);
          resolved = ResolveSchema.safeParse(kvGet<unknown>(defaultKey)).data;
          if (!resolved) {
            resolved = ResolveSchema.parse(await reg.adapter.resolve(row.epId));
            kvSet(defaultKey, resolved, RESOLVE_TTL);
          }
        }
      }
      getDb().update(media).set({ lastWinningProvider: row.provider })
        .where(and(eq(media.id, mediaId), sql`${media.lastWinningProvider} IS NOT ${row.provider}`)).run();
      return {
        ok: true,
        provider: row.provider,
        src: proxyPath(resolved.m3u8),
        subs: resolved.subs.map((s) => ({ lang: s.lang, label: s.label, src: proxyPath(s.url) })),
        intro: resolved.intro,
        outro: resolved.outro,
        sources: resolved.sources ?? [],
        serverFallback,
      };
    } catch (error) {
      logProblem("provider", "Sorgente episodio non risolta", {
        mediaId, episode, server: index + 1, refresh: !!options.refresh, ...problemContext(error),
      });
    }
  }
  return { ok: false, reason: "playback.allFailed" };
}

type PrefetchHolder = { __anigatePrefetch?: string | null };

/**
 * Prefetch del resolve dell'episodio successivo (SPEC §8: mai più di uno alla volta).
 * Restituisce false se un altro prefetch è già in corso.
 */
export async function prefetchEpisode(
  mediaId: number,
  episode: number,
  adapters?: RegisteredAdapter[],
): Promise<boolean> {
  const holder = globalThis as typeof globalThis & PrefetchHolder;
  if (holder.__anigatePrefetch) return false;
  holder.__anigatePrefetch = `${mediaId}:${episode}`;
  try {
    await resolvePlayback(mediaId, episode, { adapters });
    return true;
  } finally {
    holder.__anigatePrefetch = null;
  }
}
