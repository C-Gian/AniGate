import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { ANILIST_ENDPOINT, ANILIST_IMAGE_HOST, ANILIST_MIN_INTERVAL_MS } from "@/config/anilist";
import { kvGet, kvSet } from "../cache";
import { getEnv, isAniListFixtureMode, isAniListRecordMode } from "../env";
import { fetchJson, UpstreamError } from "../http";
import { HOUR, MINUTE } from "../time";
import { GraphQLEnvelope } from "./schemas";

/** SPEC §8: TTL per tipo di dato AniList. Vuoti ed errori: 10 minuti. */
export const ANILIST_TTL = {
  search: HOUR,
  detail: 24 * HOUR,
  list: 6 * HOUR,
  airing: HOUR,
  static: 24 * HOUR,
} as const;
export const EMPTY_OR_ERROR_TTL = 10 * MINUTE;

export type AniListKind = keyof typeof ANILIST_TTL;

export const FIXTURE_DIR = path.join(process.cwd(), "fixtures", "anilist");
export const FIXTURE_COVER = "/cover-placeholder.svg";

export class AniListError extends Error {
  readonly notFound: boolean;
  constructor(message: string, notFound = false) {
    super(message);
    this.name = "AniListError";
    this.notFound = notFound;
  }
}

type Vars = Record<string, unknown>;

/** Toglie null/undefined: AniList li tratta come argomenti assenti. */
export function cleanVariables(vars: Vars): Vars {
  return Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== null && v !== undefined));
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Vars).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Chiave di cache = hash di query + variabili (ordine delle chiavi irrilevante). */
export function cacheKeyFor(query: string, variables: Vars): string {
  const hash = createHash("sha256").update(query).update("\n").update(stableStringify(variables));
  return `anilist:${hash.digest("hex")}`;
}

export function fixtureFileFor(operation: string, query: string, stableVariables: Vars): string {
  const hash = createHash("sha256")
    .update(query)
    .update("\n")
    .update(stableStringify(stableVariables))
    .digest("hex")
    .slice(0, 16);
  return path.join(FIXTURE_DIR, `${operation}-${hash}.json`);
}

/** In modalità fixture le immagini AniList diventano un segnaposto locale: niente rete. */
export function replaceImageUrls(value: unknown): unknown {
  if (typeof value === "string") {
    return value.startsWith(`https://${ANILIST_IMAGE_HOST}/`) ? FIXTURE_COVER : value;
  }
  if (Array.isArray(value)) return value.map(replaceImageUrls);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceImageUrls(v)]));
  }
  return value;
}

/** Coda seriale con intervallo minimo tra l'avvio di due richieste. */
export function createSerialQueue(
  minIntervalMs: number,
  now: () => number = Date.now,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = -Infinity;
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = async () => {
      const wait = lastStart + minIntervalMs - now();
      if (wait > 0) await sleep(wait);
      lastStart = now();
      return task();
    };
    const result = tail.then(run, run);
    tail = result.catch(() => undefined);
    return result;
  };
}

type QueueHolder = { __anistreamAniListQueue?: ReturnType<typeof createSerialQueue> };
function queue() {
  const holder = globalThis as typeof globalThis & QueueHolder;
  holder.__anistreamAniListQueue ??= createSerialQueue(ANILIST_MIN_INTERVAL_MS);
  return holder.__anistreamAniListQueue;
}

/** Trasporto di rete di default: POST GraphQL via http.ts (timeout, retry, UA). */
export type AniListTransport = (query: string, variables: Vars) => Promise<unknown>;

export const networkTransport: AniListTransport = async (query, variables) => {
  const token = getEnv().ANILIST_TOKEN;
  let envelope: z.infer<typeof GraphQLEnvelope>;
  try {
    envelope = await fetchJson(ANILIST_ENDPOINT, GraphQLEnvelope, {}, {
      body: { query, variables },
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch (error) {
    if (error instanceof UpstreamError && error.status === 404) {
      throw new AniListError("non trovato su AniList", true);
    }
    throw new AniListError(error instanceof Error ? error.message : "errore AniList");
  }
  if (envelope.errors?.length) {
    const notFound = envelope.errors.some((e) => e.status === 404);
    throw new AniListError(envelope.errors.map((e) => e.message).join("; "), notFound);
  }
  return envelope.data ?? null;
};

export type AniListRequest<T> = {
  /** Nome breve dell'operazione, usato nel nome del file di fixture. */
  operation: string;
  query: string;
  variables?: Vars;
  /** Variabili che dipendono dall'ora: fanno parte della chiave di cache, non della fixture. */
  timeVariables?: Vars;
  kind: AniListKind;
  schema: z.ZodType<T>;
  isEmpty: (data: T) => boolean;
};

type Cached<T> = { ok: true; data: T } | { ok: false; error: string; notFound: boolean };

export type AniListDeps = { transport?: AniListTransport; enqueue?: <R>(task: () => Promise<R>) => Promise<R> };

function readFixture(file: string): unknown {
  if (!fs.existsSync(file)) {
    throw new AniListError(`fixture mancante: ${path.relative(process.cwd(), file)} (esegui pnpm fixtures:record)`);
  }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { data?: unknown };
  return replaceImageUrls(parsed.data ?? null);
}

function writeFixture(file: string, operation: string, variables: Vars, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ operation, variables, data }, null, 2)}\n`);
}

/**
 * Esegue una query AniList passando da: cache kv_cache (hash query+variabili),
 * coda seriale (≤ ~85 richieste/min) e validazione Zod.
 * Con ANILIST_FIXTURES=1 legge solo da `fixtures/anilist/` e non usa la rete.
 */
export async function anilistQuery<T>(req: AniListRequest<T>, deps: AniListDeps = {}): Promise<T> {
  const stableVars = cleanVariables(req.variables ?? {});
  const allVars = { ...stableVars, ...cleanVariables(req.timeVariables ?? {}) };
  const fixtureFile = fixtureFileFor(req.operation, req.query, stableVars);

  if (isAniListFixtureMode()) {
    const parsed = req.schema.safeParse(readFixture(fixtureFile));
    if (!parsed.success) throw new AniListError(`fixture non valida: ${req.operation}`);
    return parsed.data;
  }

  const key = cacheKeyFor(req.query, allVars);
  // In registrazione si salta la cache: ogni query deve arrivare dalla rete e finire su disco.
  const cached = isAniListRecordMode() ? undefined : kvGet<Cached<unknown>>(key);
  if (cached) {
    if (!cached.ok) throw new AniListError(cached.error, cached.notFound);
    const parsed = req.schema.safeParse(cached.data);
    if (parsed.success) return parsed.data;
  }

  const transport = deps.transport ?? networkTransport;
  const enqueue = deps.enqueue ?? queue();
  try {
    const raw = await enqueue(() => transport(req.query, allVars));
    const parsed = req.schema.safeParse(raw);
    if (!parsed.success) {
      throw new AniListError(
        `risposta AniList non valida (${req.operation}): ${parsed.error.issues
          .slice(0, 3)
          .map((i) => i.path.join("."))
          .join(", ")}`,
      );
    }
    if (isAniListRecordMode()) writeFixture(fixtureFile, req.operation, stableVars, raw);
    kvSet(key, { ok: true, data: parsed.data }, req.isEmpty(parsed.data) ? EMPTY_OR_ERROR_TTL : ANILIST_TTL[req.kind]);
    return parsed.data;
  } catch (error) {
    const err = error instanceof AniListError ? error : new AniListError(error instanceof Error ? error.message : "errore AniList");
    kvSet(key, { ok: false, error: err.message, notFound: err.notFound }, EMPTY_OR_ERROR_TTL);
    throw err;
  }
}
