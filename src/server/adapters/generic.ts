import { z } from "zod";
import { fetchJson, UpstreamError } from "../http";
import type { Adapter, EpisodeRef, Skip, Sub } from "./types";

const Loose = z.record(z.string(), z.unknown());
const ANILIST_URL = "https://graphql.anilist.co";
const COUNT_QUERY = "query ($id: Int) { Media(id: $id) { episodes } }";
const CountSchema = z.object({
  data: z.object({ Media: z.object({ episodes: z.number().nullable() }).nullable() }),
});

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

/** Adapter HTTP generico. La chiave episodio è `<anilistId>:<episodio>`. */
export function createGenericAdapter(name: string, base: string): Adapter {
  const root = base.replace(/\/+$/, "");

  return {
    name,

    async episodes(anilistId: number): Promise<EpisodeRef[]> {
      const data = await fetchJson(
        ANILIST_URL,
        CountSchema,
        { timeoutMs: 12_000 },
        { method: "POST", body: { query: COUNT_QUERY, variables: { id: anilistId } } },
      );
      const count = data.data.Media?.episodes ?? 0;
      if (count <= 0) return [];
      return Array.from({ length: count }, (_, i) => ({
        number: i + 1,
        id: `${anilistId}${SEP}${i + 1}`,
      }));
    },

    async resolve(epId: string) {
      const [rawId, rawEp] = epId.split(SEP);
      const anilistId = Number(rawId);
      const episode = Number(rawEp);
      if (!Number.isInteger(anilistId) || !Number.isInteger(episode)) {
        throw new UpstreamError("invalid", `chiave episodio non valida: ${epId}`);
      }

      const payload = await fetchJson(
        `${root}/api/anime/play?anilistId=${anilistId}&episode=${episode}&audio=jp&format=json`,
        Loose,
        { timeoutMs: 15_000 },
      );

      let m3u8 = pickString(payload, ["m3u8", "hls", "url", "stream"]);
      if (m3u8 === null && Array.isArray(payload.sources)) {
        for (const src of payload.sources) {
          if (src && typeof src === "object") {
            m3u8 = pickString(src as Record<string, unknown>, ["url", "file", "src"]);
            if (m3u8) break;
          }
        }
      }
      if (!m3u8) throw new UpstreamError("invalid", "nessun flusso nella risposta");

      const subs: Sub[] = [];
      const rawSubs = payload.subs ?? payload.subtitles ?? payload.tracks;
      if (Array.isArray(rawSubs)) {
        for (const entry of rawSubs) {
          if (!entry || typeof entry !== "object") continue;
          const obj = entry as Record<string, unknown>;
          const url = pickString(obj, ["url", "file", "src"]);
          if (!url) continue;
          const lang = pickString(obj, ["lang", "language", "code"]) ?? "und";
          const label = pickString(obj, ["label", "name"]) ?? lang;
          subs.push({ lang, label, url });
        }
      }

      return {
        m3u8,
        subs,
        intro: pickSkip(payload, ["intro", "introSkip", "opening", "skipIntro"]),
        outro: pickSkip(payload, ["outro", "outroSkip", "ending", "skipOutro"]),
      };
    },
  };
}