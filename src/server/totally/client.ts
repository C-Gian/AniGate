import type { Response } from "undici";
import type { z } from "zod";
import { TOTALLY, TOTALLY_API_PREFIX, totallyBaseUrl } from "@/config/totally";
import { DEFAULT_RETRIES, fetchWithRetry, UpstreamError } from "../http";
import { ProblemSchema, TokenResponseSchema, type TokenResponse } from "./schemas";

/**
 * Client HTTP di To:Tally (task 013, blocco B), solo lato server.
 *
 * - Timeout esplicito e Zod su ogni risposta (via `src/server/http.ts`).
 * - Login, refresh e logout mai ritentati. GET, PUT e DELETE col retry normale;
 *   POST e PATCH no, tranne chi lo chiede esplicitamente (`watch-time`, che
 *   porta un `eventId`).
 * - Access token solo in memoria, per sessione; rinnovato 60 s prima della
 *   scadenza o dopo un 401 (una volta). Un solo refresh alla volta per sessione
 *   (ogni refresh consuma il token: usarlo due volte revoca la sessione).
 * - 429: si rispetta `Retry-After`. Catalogo: richieste in fila, una alla volta,
 *   in due code (task 014): "user" (scritture, titolo aperto) passa sempre
 *   davanti a "lazy" (calcoli a gruppi delle pagine a elenco), che fa al
 *   massimo 30 richieste al minuto. Le altre rotte non passano da nessuna coda.
 * - Task 014: una riga di log per ogni scrittura (metodo, percorso senza query,
 *   esito HTTP, durata; per gli errori il `title` del ProblemDetails).
 * - Token, password e header `Authorization` mai in log né nei messaggi d'errore.
 */

export type TotallyErrorKind = "network" | "timeout" | "status" | "invalid";

export class TotallyError extends Error {
  readonly kind: TotallyErrorKind;
  readonly status?: number;
  readonly retryAfterMs?: number;
  /** `title` del ProblemDetails, se c'era (per i log e i messaggi). */
  readonly problemTitle?: string;

  constructor(kind: TotallyErrorKind, message: string, status?: number, retryAfterMs?: number, problemTitle?: string) {
    super(message);
    this.name = "TotallyError";
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.problemTitle = problemTitle;
  }
}

/** La sessione AniGate non vale più (refresh rifiutato o assente): si torna al login. */
export class TotallySessionExpired extends Error {
  constructor() {
    super("sessione To:Tally scaduta");
    this.name = "TotallySessionExpired";
  }
}

/** Errore che merita la coda di uscita: rete, timeout, 5xx, 429 (non gli altri 4xx). */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof TotallyError)) return false;
  if (error.kind === "network" || error.kind === "timeout") return true;
  return error.kind === "status" && error.status !== undefined && (error.status === 429 || error.status >= 500);
}

/** Dove sta il refresh token di una sessione (DB, cifrato: blocco C). */
export type SessionStore = {
  readRefreshToken(sessionId: string): string | null;
  saveRefreshToken(sessionId: string, refreshToken: string, refreshExpiresAtUtc: string): void;
  closeSession(sessionId: string): void;
};

/** Chi chiama: la sessione AniGate (id della riga in `sessions`) e il suo store. */
export type Caller = { sessionId: string; store: SessionStore };

type AccessToken = { token: string; expiresAt: number };
/** Coda del catalogo (task 014): una richiesta alla volta, "user" prima di "lazy". */
export type CatalogPriority = "user" | "lazy";
type CatalogJob = () => Promise<void>;
type CatalogQueue = { busy: boolean; user: CatalogJob[]; lazy: CatalogJob[]; lazyStarts: number[]; timer: ReturnType<typeof setTimeout> | null };
type ClientState = {
  access: Map<string, AccessToken>;
  refreshing: Map<string, Promise<string>>;
  catalog: CatalogQueue;
};
type StateHolder = { __anigateTotally?: ClientState };

/** Stato in memoria (sopravvive all'HMR di dev). */
function state(): ClientState {
  const holder = globalThis as typeof globalThis & StateHolder;
  holder.__anigateTotally ??= { access: new Map(), refreshing: new Map(), catalog: { busy: false, user: [], lazy: [], lazyStarts: [], timer: null } };
  // Stato creato prima del task 014 (HMR di dev): senza code.
  holder.__anigateTotally.catalog ??= { busy: false, user: [], lazy: [], lazyStarts: [], timer: null };
  return holder.__anigateTotally;
}

/** Ricorda l'access token appena ottenuto (login). */
export function rememberAccessToken(sessionId: string, tokens: TokenResponse): void {
  state().access.set(sessionId, { token: tokens.accessToken, expiresAt: Date.parse(tokens.expiresAtUtc) || 0 });
}

export function forgetAccessToken(sessionId: string): void {
  state().access.delete(sessionId);
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

async function send(method: Method, path: string, body: unknown, token: string | undefined, retry: boolean) {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": "AniGate" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetchWithRetry(
      `${totallyBaseUrl()}${TOTALLY_API_PREFIX}${path}`,
      { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
      { timeoutMs: TOTALLY.timeoutMs, retries: retry ? DEFAULT_RETRIES : 0, retryOn429: false },
    );
  } catch (error) {
    if (error instanceof UpstreamError) throw new TotallyError(error.kind === "timeout" ? "timeout" : "network", `To:Tally: ${error.message}`);
    throw error;
  }
}

async function statusError(response: Response, path: string): Promise<TotallyError> {
  let detail = "";
  let title: string | undefined;
  try {
    const problem = ProblemSchema.safeParse(await response.json());
    if (problem.success) {
      detail = problem.data.detail || problem.data.title || "";
      title = problem.data.title || undefined;
    }
  } catch {
    // corpo vuoto o non JSON
  }
  const route = path.split("?")[0];
  return new TotallyError(
    "status",
    `To:Tally ${route}: HTTP ${response.status}${detail ? ` (${detail.slice(0, 200)})` : ""}`,
    response.status,
    parseRetryAfter(response.headers.get("retry-after")),
    title?.slice(0, 200),
  );
}

async function parseBody<T>(response: Response, schema: z.ZodType<T> | undefined, path: string): Promise<T> {
  if (!schema || response.status === 204) {
    await response.body?.cancel().catch(() => undefined);
    return undefined as T;
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new TotallyError("invalid", `To:Tally ${path.split("?")[0]}: risposta non JSON`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new TotallyError("invalid", `To:Tally ${path.split("?")[0]}: forma non valida (${parsed.error.issues.map((i) => i.path.join(".") || "(root)").join(", ")})`);
  }
  return parsed.data;
}

// --- Auth: mai ritentate in automatico --------------------------------------------

async function authCall(path: string, body: unknown): Promise<TokenResponse> {
  const response = await send("POST", path, body, undefined, false);
  if (!response.ok) throw await statusError(response, path);
  return parseBody(response, TokenResponseSchema, path);
}

export function loginRequest(email: string, password: string): Promise<TokenResponse> {
  return authCall("/auth/login", { email, password });
}

function refreshRequest(refreshToken: string): Promise<TokenResponse> {
  return authCall("/auth/refresh", { refreshToken });
}


/**
 * Access token valido per la sessione. `rejected` = token appena rifiutato con
 * 401: se in memoria c'è già un altro token (rinnovato nel frattempo), si usa quello.
 */
async function accessToken(caller: Caller, rejected?: string): Promise<string> {
  const s = state();
  const current = s.access.get(caller.sessionId);
  if (current && current.token !== rejected && current.expiresAt - TOTALLY.refreshMarginMs > Date.now()) return current.token;
  const running = s.refreshing.get(caller.sessionId);
  if (running) return running;
  const task = (async () => {
    const refreshToken = caller.store.readRefreshToken(caller.sessionId);
    if (!refreshToken) {
      caller.store.closeSession(caller.sessionId);
      throw new TotallySessionExpired();
    }
    let tokens: TokenResponse;
    try {
      tokens = await refreshRequest(refreshToken);
    } catch (error) {
      if (error instanceof TotallyError && (error.status === 400 || error.status === 401)) {
        s.access.delete(caller.sessionId);
        caller.store.closeSession(caller.sessionId);
        throw new TotallySessionExpired();
      }
      throw error;
    }
    // Il nuovo refresh token va nel DB prima di usare il nuovo access token.
    caller.store.saveRefreshToken(caller.sessionId, tokens.refreshToken, tokens.refreshExpiresAtUtc);
    rememberAccessToken(caller.sessionId, tokens);
    return tokens.accessToken;
  })().finally(() => s.refreshing.delete(caller.sessionId));
  s.refreshing.set(caller.sessionId, task);
  return task;
}

/** Logout su To:Tally (con Bearer, mai ritentato): best effort, la sessione locale si chiude comunque. */
export async function logoutRequest(caller: Caller): Promise<void> {
  const token = await accessToken(caller);
  const refreshToken = caller.store.readRefreshToken(caller.sessionId);
  if (!refreshToken) return;
  const response = await send("POST", "/auth/logout", { refreshToken }, token, false);
  await response.body?.cancel().catch(() => undefined);
}

export type CallOptions<T> = {
  method?: Method;
  body?: unknown;
  /** Senza schema la risposta non si legge (204 o corpo ignorato). */
  schema?: z.ZodType<T>;
  /** Default: sì per GET/PUT/DELETE, no per POST/PATCH. */
  retry?: boolean;
  /** Richiesta di catalogo: in fila, una alla volta, nella coda indicata (task 014). */
  catalog?: CatalogPriority;
};

/** Scritture: tutto tranne le letture (GET, `POST /library/lookup`) e l'autenticazione. */
const isWrite = (method: Method, path: string) => method !== "GET" && !path.startsWith("/auth/") && path.split("?")[0] !== "/library/lookup";

/** Cosa si scrive, in breve e senza dati sensibili: stato, lista o spunta degli episodi. */
function logDetail(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  if (typeof b.status === "string") return ` ${b.status}`;
  if (typeof b.state === "string") return ` ${b.state}`;
  if (typeof b.watched === "boolean") return ` watched=${b.watched}${Array.isArray(b.episodeIds) ? ` (${b.episodeIds.length})` : ""}`;
  if (Array.isArray(b.items)) return ` (${b.items.length})`;
  return "";
}

/** Una riga per scrittura: `[totally] PATCH /library/<id>/status inProgress → 200 (180 ms)`. */
function logWrite(method: Method, path: string, body: unknown, started: number, outcome: string): void {
  console.warn(`[totally] ${method} ${path.split("?")[0]}${logDetail(body)} → ${outcome} (${Date.now() - started} ms)`);
}

/**
 * Stato nella risposta di una scrittura (task 015, punto 6): ` status=completed`,
 * con "(riportato dal server)" se diverso da quello chiesto.
 */
function responseDetail(body: unknown, result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const got = (result as Record<string, unknown>).status;
  if (typeof got !== "string") return "";
  const asked = body && typeof body === "object" ? (body as Record<string, unknown>).status : undefined;
  return ` status=${got}${typeof asked === "string" && asked !== got ? " (riportato dal server)" : ""}`;
}

function outcomeOf(error: unknown): string {
  if (error instanceof TotallyError) {
    if (error.kind === "status") return `${error.status}${error.problemTitle ? ` "${error.problemTitle}"` : ""}`;
    return error.kind === "timeout" ? "timeout" : error.kind === "invalid" ? "risposta non valida" : "errore di rete";
  }
  return error instanceof TotallySessionExpired ? "sessione scaduta" : "errore";
}

function pumpCatalog(): void {
  const q = state().catalog;
  if (q.busy) return;
  let job = q.user.shift();
  if (!job && q.lazy.length > 0) {
    const now = Date.now();
    q.lazyStarts = q.lazyStarts.filter((t) => now - t < 60_000);
    if (q.lazyStarts.length >= TOTALLY.lazyCatalogPerMinute) {
      // Limite della coda lazy: si riprova quando si libera un posto (le richieste "user" non aspettano il timer).
      if (!q.timer) {
        q.timer = setTimeout(() => {
          q.timer = null;
          pumpCatalog();
        }, q.lazyStarts[0] + 60_000 - now + 10);
        q.timer.unref?.();
      }
      return;
    }
    job = q.lazy.shift();
    q.lazyStarts.push(now);
  }
  if (!job) return;
  q.busy = true;
  void job().finally(() => {
    q.busy = false;
    pumpCatalog();
  });
}

function inCatalogQueue<T>(priority: CatalogPriority, run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    state().catalog[priority].push(() => run().then(resolve, reject));
    pumpCatalog();
  });
}

/** Richiesta autenticata a To:Tally (`path` dopo `/api/v1`). */
export async function totallyFetch<T = undefined>(caller: Caller, path: string, options: CallOptions<T> = {}): Promise<T> {
  const method = options.method ?? "GET";
  const retry = options.retry ?? (method === "GET" || method === "PUT" || method === "DELETE");
  let lastStatus = 0;
  const run = async (): Promise<T> => {
    if (!isWrite(method, path)) return attemptCall();
    const started = Date.now();
    try {
      const result = await attemptCall();
      logWrite(method, path, options.body, started, `${lastStatus}${responseDetail(options.body, result)}`);
      return result;
    } catch (error) {
      logWrite(method, path, options.body, started, outcomeOf(error));
      throw error;
    }
  };
  const attemptCall = async (): Promise<T> => {
    let token = await accessToken(caller);
    let response = await send(method, path, options.body, token, retry);
    if (response.status === 401) {
      await response.body?.cancel().catch(() => undefined);
      token = await accessToken(caller, token);
      response = await send(method, path, options.body, token, retry);
    }
    if (response.status === 429 && retry) {
      const wait = parseRetryAfter(response.headers.get("retry-after")) ?? 1_000;
      if (wait <= TOTALLY.maxRetryAfterMs) {
        await response.body?.cancel().catch(() => undefined);
        await sleep(wait);
        response = await send(method, path, options.body, token, retry);
      }
    }
    lastStatus = response.status;
    if (!response.ok) throw await statusError(response, path);
    return parseBody(response, options.schema, path);
  };
  return options.catalog ? inCatalogQueue(options.catalog, run) : run();
}
