import { eq } from "drizzle-orm";
import { z } from "zod";
import { getAllAdapters, type RegisteredAdapter } from "./adapters/registry";
import { kvDelete, kvGet, kvSet } from "./cache";
import { getDb } from "./db/client";
import { media } from "./db/schema";
import { episodeRows } from "./episodes";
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
    }
  | {
      ok: false;
      /** Chiave del dizionario (task 009). */
      reason: "playback.noSources" | "playback.allFailed";
    };

const resolveKey = (provider: string, epId: string, server?: string) =>
  `resolve:${provider}:${epId}:${server ?? ""}`;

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
  return playback.sources.find((source) => source.key === requested)?.key ?? playback.sources[0]?.key ?? playback.provider;
}

/**
 * SPEC §3.5: prova i provider che hanno l'episodio, in ordine di priorità,
 * con fallback sul successivo a ogni errore. Restituisce solo path /api/proxy firmati.
 */
export async function resolvePlayback(
  mediaId: number,
  episode: number,
  options: {
    refresh?: boolean;
    adapters?: RegisteredAdapter[];
    provider?: string;
    server?: string;
  } = {},
): Promise<Playback> {
  const list = candidates(mediaId, episode, options.adapters ?? getAllAdapters(), options.provider);
  if (list.length === 0) return { ok: false, reason: "playback.noSources" };

  const server = options.server;

  for (const { row, reg } of list) {
    const key = resolveKey(row.provider, row.epId, server);
    if (options.refresh) kvDelete(key);
    try {
      let resolved = ResolveSchema.safeParse(kvGet<unknown>(key)).data;
      if (!resolved) {
        let fresh;
        try {
          fresh = await reg.adapter.resolve(row.epId, server);
        } catch (error) {
          if (!server) throw error;
          fresh = await reg.adapter.resolve(row.epId);
        }
        resolved = ResolveSchema.parse(fresh);
        kvSet(key, resolved, RESOLVE_TTL);
      }
      getDb().update(media).set({ lastWinningProvider: row.provider }).where(eq(media.id, mediaId)).run();
      return {
        ok: true,
        provider: row.provider,
        src: proxyPath(resolved.m3u8),
        subs: resolved.subs.map((s) => ({ lang: s.lang, label: s.label, src: proxyPath(s.url) })),
        intro: resolved.intro,
        outro: resolved.outro,
        sources: resolved.sources ?? [],
      };
    } catch {
      continue;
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
