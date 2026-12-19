import type { Response as UpstreamResponse } from "undici";
import { z } from "zod";
import { EnvError, getEnv } from "../env";
import {
  buildHeaders,
  DEFAULT_TIMEOUT_MS,
  fetchWithRetry,
  UpstreamError,
  type RetryOptions,
} from "../http";
import { isPlaylist, rewritePlaylist } from "./playlist";
import { proxyPath, verifyUrl } from "./sign";
import { isSrt, isVtt, srtToVtt } from "./subtitles";

export const MAX_REDIRECTS = 5;

const PlaylistBody = z.string().regex(/^\uFEFF?#EXTM3U(?:\r?\n|$)/);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const FORWARDED_REQUEST_HEADERS = ["Range", "Content-Type"] as const;
const PASSTHROUGH_RESPONSE_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
] as const;

function textResponse(status: number, message: string): Response {
  return new Response(status === 304 ? null : message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Legge un body testuale (playlist, sottotitoli) entro il timeout: oltre, annulla lo stream. */
async function readTextWithTimeout(response: UpstreamResponse, timeoutMs: number): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      response.body?.cancel().catch(() => undefined);
      reject(new UpstreamError("timeout", `lettura oltre ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([response.text(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

type FollowResult = { response: UpstreamResponse; finalUrl: URL };

/**
 * Segue i redirect lato server, al massimo MAX_REDIRECTS hop.
 * Il browser non vede mai la destinazione finale.
 */
async function fetchFollowingRedirects(
  start: URL,
  requestHeaders: Headers,
  options: RetryOptions,
): Promise<FollowResult> {
  const headers = buildHeaders(start);
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = requestHeaders.get(name);
    if (value) headers[name] = value;
  }

  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchWithRetry(
      current.href,
      { method: "GET", headers, redirect: "manual" },
      { ...options, timeoutScope: "headers" },
    );

    const location = response.headers.get("location");
    if (REDIRECT_STATUSES.has(response.status) && location) {
      await response.body?.cancel().catch(() => undefined);
      current = new URL(location, current);
      if (current.protocol !== "http:" && current.protocol !== "https:") {
        throw new UpstreamError("invalid", "redirect verso protocollo non supportato");
      }
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new UpstreamError("status", `oltre ${MAX_REDIRECTS} redirect`);
}

export async function handleProxyRequest(
  request: Request,
  options: RetryOptions = {},
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const u = params.get("u");
  const s = params.get("s");

  let secret: string;
  try {
    secret = getEnv().PROXY_SIGNING_SECRET;
  } catch (error) {
    const message = error instanceof EnvError ? error.message : "configurazione non valida";
    return textResponse(500, message);
  }

  if (!u || !s || !verifyUrl(u, s, secret)) {
    return textResponse(403, "firma non valida");
  }

  let target: URL;
  try {
    target = new URL(u);
  } catch {
    return textResponse(400, "url non valido");
  }
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    return textResponse(400, "protocollo non supportato");
  }

  // Segmento media: niente retry lato server (li fa hls.js) e timeout largo,
  // altrimenti la nostra scala di retry supera quella di hls.js.
  const looksLikeMedia = !/\.m3u8$/i.test(target.pathname);
  const fetchOptions: RetryOptions = looksLikeMedia
    ? { ...options, retries: 0, timeoutMs: 30_000 }
    : options;

  let result: FollowResult;
  try {
    result = await fetchFollowingRedirects(target, request.headers, fetchOptions);
  } catch (error) {
    if (error instanceof UpstreamError && error.kind === "timeout") {
      return textResponse(504, "timeout upstream");
    }
    return textResponse(502, "errore upstream");
  }

  const { response, finalUrl } = result;
  const bodyTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const contentType = response.headers.get("content-type");

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return textResponse(response.status, `upstream ${response.status}`);
  }

  try {
    if (isPlaylist(finalUrl, contentType)) {
      const playlist = PlaylistBody.safeParse(await readTextWithTimeout(response, bodyTimeoutMs));
      if (!playlist.success) return textResponse(502, "playlist HLS non valida");
      const rewritten = rewritePlaylist(playlist.data, finalUrl, (abs) => proxyPath(abs, secret));
      return new Response(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl",
          "Cache-Control": "no-store",
        },
      });
    }

    if (isSrt(finalUrl, contentType) || isVtt(finalUrl, contentType)) {
      const text = await readTextWithTimeout(response, bodyTimeoutMs);
      const vtt = isVtt(finalUrl, contentType) ? text : srtToVtt(text);
      return new Response(vtt, {
        status: 200,
        headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  } catch (error) {
    if (error instanceof UpstreamError && error.kind === "timeout") {
      return textResponse(504, error.message);
    }
    return textResponse(502, "lettura upstream fallita");
  }

  const headers = new Headers();
  for (const name of PASSTHROUGH_RESPONSE_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has("content-type")) headers.set("Content-Type", "application/octet-stream");
  // I segmenti non cambiano: lasciarli in cache rende i seek immediati.
  headers.set("Cache-Control", "public, max-age=3600");

  return new Response(response.body as ReadableStream<Uint8Array> | null, {
    status: response.status,
    headers,
  });
}
