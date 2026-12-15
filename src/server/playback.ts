import { getAdapters } from "./adapters/registry";
import { proxyPath } from "./proxy/sign";

export type Playback =
  | { ok: true; provider: string; src: string; subs: { lang: string; label: string; src: string }[] }
  | { ok: false; reason: string };

/**
 * Risoluzione minima per lo scaffold: prova gli adapter in ordine, fallback al
 * successivo a ogni errore. Restituisce solo path firmati verso /api/proxy.
 */
export async function resolvePlayback(anilistId: number, episode: number): Promise<Playback> {
  const adapters = getAdapters();
  if (adapters.length === 0) return { ok: false, reason: "Nessuna sorgente configurata." };

  for (const adapter of adapters) {
    try {
      const eps = await adapter.episodes(anilistId);
      const ep = eps.find((e) => e.number === episode);
      if (!ep) continue;
      const { m3u8, subs } = await adapter.resolve(ep.id);
      return {
        ok: true,
        provider: adapter.name,
        src: proxyPath(m3u8),
        subs: subs.map((s) => ({ lang: s.lang, label: s.label, src: proxyPath(s.url) })),
      };
    } catch {
      continue;
    }
  }
  return { ok: false, reason: "Episodio non disponibile." };
}
