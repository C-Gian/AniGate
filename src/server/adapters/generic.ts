import { z } from "zod";
import { getLatestAiredEpisode } from "../anilist/api";
import { fetchJson, UpstreamError } from "../http";
import { getMediaByAnilistId } from "../media";
import type { Adapter, EpisodeRef, Skip, SourceRef, Sub } from "./types";

const Loose = z.record(z.string(), z.unknown());
/** Tetto di sicurezza: nessuna serie reale lo supera. */
const MAX_EPISODES = 3_000;

const SEP = ":";

function pickNumber(o: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const raw = o[key];
    if (typeof raw === "number" && Number.isFinite(raw)) return raw;
    if (typeof raw === "string" && raw.trim() !== "" && !Number.isNaN(Number(raw))) {
      return Number(raw);
    }
  }
  return null;
}

function pickString(o: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const raw = o[key];
    if (typeof raw === "string" && raw.trim() !== "") return raw;
  }
  return null;
}

function pickSkip(o: Record<string, unknown>, keys: string[]): Skip | undefined {
  for (const key of keys) {
    const raw = o[key];
    if (Array.isArray(raw) && raw.length >= 2) {
      const start = Number(raw[0]);
      const end = Number(raw[1]);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) return { start, end };
    }
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      const start = pickNumber(obj, ["start", "startTime", "from", "startSec"]);
      const end = pickNumber(obj, ["end", "endTime", "to", "endSec"]);
      if (start !== null && end !== null && end > start) return { start, end };
    }
  }
  return undefined;
}

function collectSubs(o: Record<string, unknown>, root: string): Sub[] {
  const raw = o.subtitles ?? o.subs ?? o.tracks;
  if (!Array.isArray(raw)) return [];
  const out: Sub[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const rawUrl = pickString(obj, ["url", "subtitleUrl", "file", "src", "direct_url"]);
    if (!rawUrl) continue;
    const lang = pickString(obj, ["lang", "language", "code", "id"]) ?? "und";
    const label = pickString(obj, ["label", "name"]) ?? lang;
    out.push({ lang, label, url: new URL(rawUrl, `${root}/`).toString() });
  }
  return out;
}

type Candidate = {
  score: number;
  server: string;
  label: string;
  url: string;
  subs: Sub[];
  intro?: Skip;
  outro?: Skip;
};

/** Adapter HTTP generico. La chiave episodio è `<anilistId>:<episodio>`. */
export function createGenericAdapter(name: string, base: string): Adapter {
  const root = base.replace(/\/+$/, "");

  return {
    name,

    async episodes(anilistId: number): Promise<EpisodeRef[]> {
      const media = getMediaByAnilistId(anilistId);
      if (!media || media.status === "NOT_YET_RELEASED") return [];
      // Se il dettaglio non ha un conteggio, usa le uscite effettive dal calendario AniList.
      const count = media.episodesCount ?? (media.nextEpisode !== null ? media.nextEpisode - 1 : await getLatestAiredEpisode(anilistId));
      if (count <= 0) return [];
      const total = Math.min(count, MAX_EPISODES);
      return Array.from({ length: total }, (_, i) => ({
        number: i + 1,
        id: `${anilistId}${SEP}${i + 1}`,
      }));
    },

    async resolve(epId: string, server?: string) {
      const [rawId, rawEp] = epId.split(SEP);
      const anilistId = Number(rawId);
      const episode = Number(rawEp);
      if (!Number.isInteger(anilistId) || !Number.isInteger(episode)) {
        throw new UpstreamError("invalid", `chiave episodio non valida: ${epId}`);
      }

      const serverParam = server ? `&server=${encodeURIComponent(server)}` : "";
      const payload = await fetchJson(
        `${root}/api/anime/play?anilistId=${anilistId}&episode=${episode}&audio=jp&format=json${serverParam}`,
        Loose,
      );
      if (payload.success === false) {
        throw new UpstreamError("invalid", "nessun flusso disponibile");
      }

      const candidates: Candidate[] = [];

      const topUrl = pickString(payload, ["fullM3u8", "m3u8", "hls", "streamUrl"]);
      if (topUrl) {
        candidates.push({
          score: 1,
          server: pickString(payload, ["server", "serverName"]) ?? "default",
          label: pickString(payload, ["serverName", "server"]) ?? "default",
          url: new URL(topUrl, `${root}/`).toString(),
          subs: collectSubs(payload, root),
          intro: pickSkip(payload, ["intro", "introSkip", "opening", "skipIntro"]),
          outro: pickSkip(payload, ["outro", "outroSkip", "ending", "skipOutro"]),
        });
      }

      const rawSources = payload.sources ?? payload.allServers;
      if (Array.isArray(rawSources)) {
        for (const entry of rawSources) {
          if (!entry || typeof entry !== "object") continue;
          const obj = entry as Record<string, unknown>;
          const rawUrl = pickString(obj, ["videoUrl", "fullM3u8", "m3u8", "url"]);
          if (!rawUrl) continue;
          const subs = collectSubs(obj, root);
          const intro = pickSkip(obj, ["intro", "introSkip", "opening", "skipIntro"]);
          const outro = pickSkip(obj, ["outro", "outroSkip", "ending", "skipOutro"]);
          const type = pickString(obj, ["type", "audio"]);
          let score = 10;
          if (intro) score += 4;
          if (outro) score += 2;
          if (subs.length > 0) score += 3;
          if (type === "SUB" || type === "sub") score += 2;
          // I flussi che passano dal proxy di aniflow fanno un salto in più e
          // sotto carico rispondono 503: meglio le sorgenti dirette.
          if (rawUrl.includes("/api/proxy/")) score -= 4;
          const serverId = pickString(obj, ["id", "server", "serverName"]) ?? `s${candidates.length}`;
          candidates.push({
            score,
            server: serverId,
            label: pickString(obj, ["serverName", "name", "server"]) ?? serverId,
            url: new URL(rawUrl, `${root}/`).toString(),
            subs,
            intro,
            outro,
          });
        }
      }

      if (candidates.length === 0) {
        throw new UpstreamError("invalid", "nessun flusso nella risposta");
      }

      const seen = new Set<string>();
      const sources: SourceRef[] = [];
      // Solo server con almeno un sottotitolo; se nessuno ne ha, si mostrano tutti.
      const withSubs = candidates.filter((c) => c.subs.length > 0);
      for (const c of withSubs.length > 0 ? withSubs : candidates) {
        if (seen.has(c.server)) continue;
        seen.add(c.server);
        sources.push({ key: `${name}:${c.server}`, label: c.label });
      }

      const chosen = server ? candidates.find((c) => c.server === server) : undefined;
      candidates.sort((a, b) => b.score - a.score);
      const best = chosen ?? candidates[0]!;

      // Sottotitoli e sigle sono indipendenti dal flusso: si prendono da
      // qualunque server li abbia, anche se il video arriva da un altro.
      const subsByUrl = new Map<string, Sub>();
      for (const c of candidates) for (const s of c.subs) subsByUrl.set(s.url, s);

      return {
        m3u8: best.url,
        subs: [...subsByUrl.values()],
        intro: best.intro ?? candidates.find((c) => c.intro)?.intro,
        outro: best.outro ?? candidates.find((c) => c.outro)?.outro,
        sources,
      };
    },
  };
}
