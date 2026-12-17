import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";
import {
  ANILIST_DEFAULT_LIMIT_PER_MIN,
  ANILIST_DEFAULT_RETRY_AFTER_MS,
  ANILIST_ENDPOINT,
  ANILIST_IMAGE_HOST,
  ANILIST_INTERVAL_MARGIN_MS,
  ANILIST_MAX_RETRY_AFTER_MS,
} from "@/config/anilist";
import { kvGet, kvSet } from "../cache";
import { getEnv, isAniListFixtureMode, isAniListRecordMode } from "../env";
import { fetchJson, UpstreamError } from "../http";
import { DAY, HOUR, isoIn, MINUTE, nowIso } from "../time";
import { GraphQLEnvelope } from "./schemas";

/**
 * SPEC §8: per quanto un dato AniList è "fresco", per tipo. Risultato vuoto:
 * 10 minuti. Gli errori non vanno mai in cache (task 008).
 */
export const ANILIST_TTL = {
  search: HOUR,
  detail: 24 * HOUR,
  list: 6 * HOUR,
  airing: HOUR,
  static: 24 * HOUR,
  /** Catena delle stagioni (task 009): cambia di rado. */
  relations: 7 * DAY,
} as const;
export const EMPTY_TTL = 10 * MINUTE;
/**
 * Stale-while-revalidate (task 008): dopo il periodo fresco il dato resta in
 * `kv_cache` per altri 7 giorni; chi lo chiede lo riceve subito e intanto parte
 * l'aggiornamento in background. Poi la entry scade e il job orario la cancella.
 */
export const STALE_KEEP_MS = 7 * DAY;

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

/** 429 da AniList: la coda si ferma per `retryAfterMs` e ritenta una volta. */
export class AniListRateLimited extends AniListError {
  readonly retryAfterMs: number;
  constructor(retryAfterMs: number) {
    super("HTTP 429 (limite di richieste AniList)");
    this.name = "AniListRateLimited";
    this.retryAfterMs = retryAfterMs;
  }
}

/** Header di rate limit di una risposta AniList. */
export type RateInfo = { limit?: number; remaining?: number; resetAtMs?: number; retryAfterMs?: number };

const positiveNumber = (value: string | null): number | undefined => {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function readRateInfo(headers: { get(name: string): string | null }, nowMs: number = Date.now()): RateInfo {
  const retryAfter = headers.get("retry-after");
  let retryAfterMs: number | undefined;
  const seconds = positiveNumber(retryAfter);
  if (seconds !== undefined) retryAfterMs = seconds * 1000;
  else if (retryAfter) {
    const at = Date.parse(retryAfter);
    if (Number.isFinite(at)) retryAfterMs = Math.max(0, at - nowMs);
  }
  const reset = positiveNumber(headers.get("x-ratelimit-reset"));
  return {
    limit: positiveNumber(headers.get("x-ratelimit-limit")),
    remaining: positiveNumber(headers.get("x-ratelimit-remaining")),
    resetAtMs: reset === undefined ? undefined : reset * 1000,
    retryAfterMs,
  };
}

export const intervalForLimit = (limitPerMin: number) =>
  Math.ceil(60_000 / limitPerMin) + ANILIST_INTERVAL_MARGIN_MS;

/**
 * Coda seriale adattiva (SPEC §8): una richiesta alla volta, distanziate di
 * 60 s / limite + margine. Il limite si aggiorna da X-RateLimit-Limit; con
 * X-RateLimit-Remaining = 0 si aspetta X-RateLimit-Reset. Su 429 tutta la coda
 * si ferma per Retry-After (max 60 s) e la richiesta si ritenta una volta.
 */
export function createAniListQueue(
  options: {
    limitPerMin?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  } = {},
) {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let intervalMs = intervalForLimit(options.limitPerMin ?? ANILIST_DEFAULT_LIMIT_PER_MIN);
  let lastStart = -Infinity;
  let pausedUntil = -Infinity;
  let tail: Promise<unknown> = Promise.resolve();

  function observe(info: RateInfo): void {
    if (info.limit && info.limit > 0) intervalMs = intervalForLimit(info.limit);
    if (info.remaining === 0 && info.resetAtMs !== undefined) {
      pausedUntil = Math.max(pausedUntil, Math.min(info.resetAtMs, now() + ANILIST_MAX_RETRY_AFTER_MS));
    }
  }

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        const wait = Math.max(lastStart + intervalMs, pausedUntil) - now();
        if (wait > 0) await sleep(wait);
        lastStart = now();
        try {
          return await task();
        } catch (error) {
          if (!(error instanceof AniListRateLimited)) throw error;
          if (error.retryAfterMs > ANILIST_MAX_RETRY_AFTER_MS) throw error;
          pausedUntil = Math.max(pausedUntil, now() + error.retryAfterMs);
          if (attempt >= 1) throw error;
        }
      }
    };
    const result = tail.then(run, run);
    tail = result.catch(() => undefined);
    return result;
  }

  return { enqueue, observe, intervalMs: () => intervalMs };
}

type AniListQueue = ReturnType<typeof createAniListQueue>;
type QueueHolder = { __anistreamAniListQueue?: AniListQueue };
function sharedQueue(): AniListQueue {
  const holder = globalThis as typeof globalThis & QueueHolder;
  holder.__anistreamAniListQueue ??= createAniListQueue();
  return holder.__anistreamAniListQueue;
}

/** Trasporto di rete di default: POST GraphQL via http.ts (timeout, retry, UA). */
export type AniListTransport = (query: string, variables: Vars) => Promise<unknown>;

export const networkTransport: AniListTransport = async (query, variables) => {
  const token = getEnv().ANILIST_TOKEN;
  let envelope: z.infer<typeof GraphQLEnvelope>;
  let rate: RateInfo = {};
  try {
    envelope = await fetchJson(ANILIST_ENDPOINT, GraphQLEnvelope, { retryOn429: false }, {
      body: { query, variables },
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      onResponse: (response) => {
        rate = readRateInfo(response.headers);
        sharedQueue().observe(rate);
      },
    });
  } catch (error) {
    if (error instanceof UpstreamError && error.status === 429) {
      throw new AniListRateLimited(rate.retryAfterMs ?? ANILIST_DEFAULT_RETRY_AFTER_MS);
    }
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
  /**
   * `false` per chi vuole il dato fresco (job notifiche): con un dato scaduto si
   * aspetta AniList e lo scaduto si usa solo se AniList fallisce. Default `true`.
   */
  staleWhileRevalidate?: boolean;
};

/** Entry in `kv_cache`. Senza `freshUntil` (entry di prima del task 008) è fresca fino alla scadenza. */
type Cached<T> = { ok: true; data: T; freshUntil?: string };
/** Errore in cache, scritto prima del task 008: ora si ignora. */
type LegacyError = { ok: false };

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

/** Richieste in corso per chiave di cache: chi chiede lo stesso dato aspetta la stessa richiesta. */
type InflightHolder = { __anistreamAniListInflight?: Map<string, Promise<unknown>> };
function inflight(): Map<string, Promise<unknown>> {
  const holder = globalThis as typeof globalThis & InflightHolder;
  holder.__anistreamAniListInflight ??= new Map();
  return holder.__anistreamAniListInflight;
}

const toAniListError = (error: unknown): AniListError =>
  error instanceof AniListError ? error : new AniListError(error instanceof Error ? error.message : "errore AniList");

/** Chiavi di una richiesta: esatta e, per le query con variabili di tempo, "ultima risposta". */
type Keys = { exact: string; latest?: string };

/**
 * Chiave dell'ultima risposta di una query con variabili di tempo (task 008):
 * `anilist:latest:` + hash di query + variabili stabili. Quando la finestra di
 * tempo cambia (nuovo giorno) la chiave esatta è nuova: l'ultima risposta si
 * mostra subito come dato scaduto mentre arriva quella giusta.
 */
export function latestKeyFor(query: string, stableVariables: Vars): string {
  return cacheKeyFor(query, stableVariables).replace(/^anilist:/, "anilist:latest:");
}

/** Va in rete passando dalla coda, valida con Zod e salva. Un errore non entra mai in cache. */
function fetchAndStore<T>(req: AniListRequest<T>, keys: Keys, allVars: Vars, stableVars: Vars, deps: AniListDeps): Promise<T> {
  const running = inflight().get(keys.exact);
  if (running) return running as Promise<T>;
  const transport = deps.transport ?? networkTransport;
  const enqueue = deps.enqueue ?? sharedQueue().enqueue;
  const task = (async (): Promise<T> => {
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
      if (isAniListRecordMode()) {
        writeFixture(fixtureFileFor(req.operation, req.query, stableVars), req.operation, stableVars, raw);
      }
      const freshMs = req.isEmpty(parsed.data) ? EMPTY_TTL : ANILIST_TTL[req.kind];
      const entry: Cached<T> = { ok: true, data: parsed.data, freshUntil: isoIn(freshMs) };
      kvSet(keys.exact, entry, freshMs + STALE_KEEP_MS);
      if (keys.latest) kvSet(keys.latest, entry, freshMs + STALE_KEEP_MS);
      return parsed.data;
    } catch (error) {
      throw toAniListError(error);
    } finally {
      inflight().delete(keys.exact);
    }
  })();
  inflight().set(keys.exact, task);
  return task;
}

/** Legge una entry valida dalla cache (gli errori di prima del task 008 si ignorano). */
function readCached<T>(key: string, schema: z.ZodType<T>): { data: T; fresh: boolean } | undefined {
  const cached = kvGet<Cached<unknown> | LegacyError>(key);
  if (!cached?.ok) return undefined;
  const parsed = schema.safeParse(cached.data);
  if (!parsed.success) return undefined;
  return { data: parsed.data, fresh: !cached.freshUntil || cached.freshUntil > nowIso() };
}

/**
 * Esegue una query AniList passando da: cache kv_cache (hash query+variabili,
 * stale-while-revalidate), coda seriale adattiva al rate limit di AniList e
 * validazione Zod. Con ANILIST_FIXTURES=1 legge solo da `fixtures/anilist/` e
 * non usa la rete.
 *
 * - dato fresco in cache: subito;
 * - dato scaduto (fino a 7 giorni), o l'ultima risposta di una query con
 *   variabili di tempo: subito, e intanto parte l'aggiornamento in background
 *   (una sola richiesta per chiave);
 * - niente in cache: si aspetta AniList; un errore non va in cache.
 */
export async function anilistQuery<T>(req: AniListRequest<T>, deps: AniListDeps = {}): Promise<T> {
  const stableVars = cleanVariables(req.variables ?? {});
  const timeVars = cleanVariables(req.timeVariables ?? {});
  const allVars = { ...stableVars, ...timeVars };

  if (isAniListFixtureMode()) {
    const parsed = req.schema.safeParse(readFixture(fixtureFileFor(req.operation, req.query, stableVars)));
    if (!parsed.success) throw new AniListError(`fixture non valida: ${req.operation}`);
    return parsed.data;
  }

  const keys: Keys = {
    exact: cacheKeyFor(req.query, allVars),
    latest: Object.keys(timeVars).length > 0 ? latestKeyFor(req.query, stableVars) : undefined,
  };
  // In registrazione si salta la cache: ogni query deve arrivare dalla rete e finire su disco.
  if (isAniListRecordMode()) return fetchAndStore(req, keys, allVars, stableVars, deps);

  const swr = req.staleWhileRevalidate !== false;
  const exact = readCached(keys.exact, req.schema);
  if (exact?.fresh) return exact.data;
  const stale = exact ?? (swr && keys.latest ? readCached(keys.latest, req.schema) : undefined);
  if (!stale) return fetchAndStore(req, keys, allVars, stableVars, deps);
  if (swr) {
    fetchAndStore(req, keys, allVars, stableVars, deps).catch((error: unknown) => {
      console.warn(`[anilist] aggiornamento in background non riuscito (${req.operation}): ${toAniListError(error).message}`);
    });
    return stale.data;
  }
  try {
    return await fetchAndStore(req, keys, allVars, stableVars, deps);
  } catch {
    return stale.data;
  }
}
