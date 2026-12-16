import { z } from "zod";
import { searchAnime } from "./anilist/api";
import type { AniListDeps } from "./anilist/transport";
import { userForSession } from "./account/sessions";

/**
 * Risultati istantanei della ricerca dell'header (task 008). Usa la stessa
 * ricerca AniList della pagina /search (prima pagina, stesso testo): stessa
 * chiave di cache, quindi Invio dopo il menu trova i risultati già pronti.
 */

export const SUGGEST_MIN_CHARS = 2;
export const SUGGEST_LIMIT = 8;
/** Timeout esplicito della route (AGENTS): coda AniList compresa. */
export const SUGGEST_TIMEOUT_MS = 10_000;

export type Suggestion = {
  anilistId: number;
  title: string;
  coverUrl: string | null;
  year: number | null;
  format: string | null;
};

export const SuggestQuerySchema = z.object({ q: z.string().trim().min(SUGGEST_MIN_CHARS).max(100) });

export async function suggest(q: string, deps?: AniListDeps): Promise<Suggestion[]> {
  const result = await searchAnime({ q, genres: [] }, deps);
  return result.items.slice(0, SUGGEST_LIMIT).map((m) => ({
    anilistId: m.anilistId,
    title: m.title,
    coverUrl: m.coverUrl,
    year: m.seasonYear ?? (m.startDate ? Number(m.startDate.slice(0, 4)) : null),
    format: m.format,
  }));
}

class SuggestTimeout extends Error {}

function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SuggestTimeout()), ms);
  });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

export type SuggestResponse = { status: number; body: { items: Suggestion[] } | { error: string } };

/** GET /api/search/suggest?q=…: richiede la sessione; 400 testo non valido, 504 timeout, 502 AniList. */
export async function handleSuggest(
  sessionToken: string | undefined,
  params: URLSearchParams,
  deps?: AniListDeps,
  timeoutMs = SUGGEST_TIMEOUT_MS,
): Promise<SuggestResponse> {
  if (!userForSession(sessionToken)) return { status: 401, body: { error: "accesso richiesto" } };
  const parsed = SuggestQuerySchema.safeParse({ q: params.get("q") ?? "" });
  if (!parsed.success) return { status: 400, body: { error: `testo da ${SUGGEST_MIN_CHARS} a 100 caratteri` } };
  try {
    return { status: 200, body: { items: await withTimeout(suggest(parsed.data.q, deps), timeoutMs) } };
  } catch (error) {
    if (error instanceof SuggestTimeout) return { status: 504, body: { error: "AniList non ha risposto in tempo" } };
    return { status: 502, body: { error: error instanceof Error ? error.message : "errore AniList" } };
  }
}
