import dns from "node:dns";
import net, { type LookupFunction } from "node:net";
import {
  Agent,
  ProxyAgent,
  fetch as undiciFetch,
  type Dispatcher,
  type RequestInit,
  type Response,
} from "undici";
import type { z } from "zod";
import { getEnv } from "./env";
import { createDohLookup } from "./doh";

/** SPEC §6: timeout 8s, retry max 2, backoff esponenziale con jitter. */
export const DEFAULT_TIMEOUT_MS = 8_000;
export const DEFAULT_RETRIES = 2;
const BASE_DELAY_MS = 300;
const MAX_DELAY_MS = 3_000;
const OUTBOUND_ACCEPT_LANGUAGE = "en-US,en;q=0.9";

export type UpstreamErrorKind = "timeout" | "network" | "status" | "invalid";

export class UpstreamError extends Error {
  readonly kind: UpstreamErrorKind;
  readonly status?: number;

  constructor(kind: UpstreamErrorKind, message: string, status?: number) {
    super(message);
    this.name = "UpstreamError";
    this.kind = kind;
    this.status = status;
  }
}

/**
 * Header in uscita per una richiesta verso `url`.
 * User-Agent fisso da `OUTBOUND_UA`; niente Accept-Language (né dal browser né fisso).
 */
export function buildHeaders(url: string | URL): Record<string, string> {
  const target = typeof url === "string" ? new URL(url) : url;
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    throw new UpstreamError("invalid", `protocollo non supportato: ${target.protocol}`);
  }
  const origin = target.origin;
 return {
    "User-Agent": getEnv().OUTBOUND_UA,
    "Accept-Language": OUTBOUND_ACCEPT_LANGUAGE,
    Referer: `${origin}/`,
    Origin: origin,
  };
}

export type DispatcherOptions = {
  /** Risoluzione DNS iniettabile. Default: resolver di sistema. */
  lookup?: LookupFunction;
  /** Se impostato, tutto il traffico esce da questo proxy. */
  proxyUrl?: string;
};

export function createDispatcher(options: DispatcherOptions = {}): Dispatcher {
  if (options.proxyUrl) {
    return new ProxyAgent(options.proxyUrl);
  }
  return new Agent({ connect: { lookup: options.lookup ?? dns.lookup } });
}

/**
 * IP letterale di loopback o della rete privata (10/8, 172.16/12, 192.168/16,
 * 169.254/16, 127/8, ::1, fc00::/7, fe80::/10, anche IPv4 mappati in IPv6).
 * Task 013: era in src/server/sync/net.ts, eliminato con la sync.
 */
export function isPrivateAddress(raw: string | undefined | null): boolean {
  if (!raw) return false;
  let ip = raw.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const zone = ip.indexOf("%");
  if (zone >= 0) ip = ip.slice(0, zone);
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) ip = mapped[1];
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1") return true;
    const first = parseInt(lower.split(":")[0] || "0", 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return false;
}

/**
 * localhost, loopback e rete privata (IP letterali): mai DoH né `OUTBOUND_PROXY`,
 * qualunque sia il .env. Un resolver DoH pubblico non conosce "localhost" e un
 * proxy esterno non raggiunge la rete di casa.
 */
export function isLocalTarget(url: string | URL): boolean {
  let host: string;
  try {
    host = (typeof url === "string" ? new URL(url) : url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return host === "localhost" || host.endsWith(".localhost") || isPrivateAddress(host);
}

type DispatcherHolder = { __anigateDispatcher?: Dispatcher; __anigateLocalDispatcher?: Dispatcher };

/** Dispatcher diretto col resolver di sistema, per le destinazioni locali. */
export function getLocalDispatcher(): Dispatcher {
  const holder = globalThis as typeof globalThis & DispatcherHolder;
  holder.__anigateLocalDispatcher ??= createDispatcher();
  return holder.__anigateLocalDispatcher;
}

/** Dispatcher condiviso per le destinazioni esterne, costruito da `OUTBOUND_PROXY` / `DOH_URL` al primo uso. */
export function getDispatcher(): Dispatcher {
  const holder = globalThis as typeof globalThis & DispatcherHolder;
  if (!holder.__anigateDispatcher) {
    const env = getEnv();
    holder.__anigateDispatcher = createDispatcher({
      proxyUrl: env.OUTBOUND_PROXY,
      lookup:
        !env.OUTBOUND_PROXY && env.DOH_URL ? createDohLookup(env.DOH_URL) : undefined,
    });
  }
  return holder.__anigateDispatcher;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type RetryOptions = {
  timeoutMs?: number;
  retries?: number;
  /**
   * "full": il timeout copre anche la lettura del body (JSON, playlist).
   * "headers": il timeout copre solo l'arrivo degli header (stream video).
   */
  timeoutScope?: "full" | "headers";
  dispatcher?: Dispatcher;
  fetchImpl?: FetchLike;
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** false = un 429 non si ritenta qui: lo gestisce il chiamante (es. coda AniList con Retry-After). */
  retryOn429?: boolean;
};

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Backoff esponenziale con full jitter: [0, min(max, base * 2^attempt)). */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const cap = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return Math.floor(random() * cap);
}

function isRetryableStatus(status: number, retryOn429: boolean): boolean {
  return (status === 429 && retryOn429) || status >= 500;
}

/**
 * fetch server-side con timeout esplicito, retry e jitter.
 * Ritenta su errori di rete, timeout, 429 e 5xx. Non ritenta su 4xx.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: RetryOptions = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const scope = options.timeoutScope ?? "full";
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? defaultSleep;
  const doFetch: FetchLike =
    options.fetchImpl ??
    ((u, i) =>
      undiciFetch(u, {
        ...i,
        dispatcher: options.dispatcher ?? (isLocalTarget(u) ? getLocalDispatcher() : getDispatcher()),
      }));

  let lastError: UpstreamError = new UpstreamError("network", "nessun tentativo eseguito");

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (init.signal?.aborted) throw new UpstreamError("network", "richiesta annullata");
    const controller = new AbortController();
    const signal = init.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    timer.unref?.();

    try {
      const response = await doFetch(url, { ...init, signal });
      if (scope === "headers") clearTimeout(timer);

      if (isRetryableStatus(response.status, options.retryOn429 ?? true) && attempt < retries) {
        clearTimeout(timer);
        await response.body?.cancel().catch(() => undefined);
        lastError = new UpstreamError("status", `HTTP ${response.status}`, response.status);
        await sleep(backoffDelay(attempt, random));
        continue;
      }
      return response;
    } catch (error) {
      clearTimeout(timer);
      if (init.signal?.aborted) throw new UpstreamError("network", "richiesta annullata");
      lastError = timedOut
        ? new UpstreamError("timeout", `timeout dopo ${timeoutMs}ms`)
        : new UpstreamError(
            "network",
            error instanceof Error ? error.message : "errore di rete",
          );
      if (attempt < retries) {
        await sleep(backoffDelay(attempt, random));
      }
    }
  }
  throw lastError;
}

/** GET JSON validato con Zod. Forma non valida = UpstreamError, mai crash. */
export type JsonRequest = {
  method?: "GET" | "POST";
  /** Serializzato come JSON se presente (implica POST se method manca). */
  body?: unknown;
  headers?: Record<string, string>;
  /** Vede ogni risposta (anche di errore) prima della validazione: es. header di rate limit. */
  onResponse?: (response: Response) => void;
};

export async function fetchJson<T>(
  url: string,
  schema: z.ZodType<T>,
  options: RetryOptions = {},
  request: JsonRequest = {},
): Promise<T> {
  const hasBody = request.body !== undefined;
  const response = await fetchWithRetry(
    url,
    {
      method: request.method ?? (hasBody ? "POST" : "GET"),
      headers: {
        ...buildHeaders(url),
        Accept: "application/json",
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...request.headers,
      },
      body: hasBody ? JSON.stringify(request.body) : undefined,
    },
    options,
  );
  request.onResponse?.(response);
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new UpstreamError("status", `HTTP ${response.status}`, response.status);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new UpstreamError("invalid", "risposta non JSON");
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new UpstreamError(
      "invalid",
      `forma non valida: ${parsed.error.issues.map((i) => i.path.join(".") || "(root)").join(", ")}`,
    );
  }
  return parsed.data;
}
