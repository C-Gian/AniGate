import { logProblem, problemContext, safeLogUrl } from "./log";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { z } from "zod";
import { ANILIST_IMAGE_HOST } from "@/config/anilist";
import { ANIZIP_BASE_URL, TVDB_ARTWORK_HOST } from "@/config/totally";
import { kvGet, kvSet } from "./cache";
import { getEnv } from "./env";
import { fetchJson, fetchWithRetry, UpstreamError } from "./http";
import { DAY } from "./time";

/**
 * Banner dell'hero (task 011): nel carousel solo i titoli con un `bannerImage`
 * largo almeno BANNER_MIN_WIDTH px, così la slide riempie l'hero nitida.
 * AniList non dà le dimensioni del banner: il server legge solo l'intestazione
 * dell'immagine (i primi KB, JPEG/PNG/GIF/WebP) e salva il risultato in
 * `kv_cache` (`banner-size:<url>`, 30 giorni: l'URL del banner cambia se
 * cambia l'immagine). Errori mai in cache: il titolo resta fuori finché non
 * si riesce a misurarlo.
 */
export const BANNER_MIN_WIDTH = 1500;
export const BANNER_SIZE_TTL = 30 * DAY;
const PROBE_TIMEOUT_MS = 5_000;
const HERO_ARTWORK_TIMEOUT_MS = 1_500;
const HERO_ARTWORK_TTL = 7 * DAY;
/** Byte letti al massimo: le dimensioni stanno nell'intestazione. */
const PROBE_BYTES = 64 * 1024;

const SizeSchema = z.object({ width: z.number().int().positive(), height: z.number().int().positive() });
export type ImageSize = z.infer<typeof SizeSchema>;
export type HeroFanart = ImageSize & { url: string };
type HeroArtwork = { fanart: HeroFanart | null; logo: string | null };

const sizeKey = (url: string) => `banner-size:${url}`;
const artworkKey = (anilistId: number) => `hero:artwork:${anilistId}`;
const pendingArtwork = new Map<number, Promise<HeroArtwork>>();
const noArtwork: HeroArtwork = { fanart: null, logo: null };
const ArtworkSchema = z.object({
  images: z.array(z.object({ coverType: z.string().nullish(), url: z.string().nullish() }).nullable()).nullish(),
});

/** Larghezza e altezza dall'intestazione di un'immagine JPEG, PNG, GIF o WebP; `null` se non si ricavano. */
export function imageSize(b: Uint8Array): ImageSize | null {
  const u16 = (o: number) => (b[o] << 8) | b[o + 1];
  const le16 = (o: number) => b[o] | (b[o + 1] << 8);
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const ok = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null);
  // PNG: IHDR subito dopo la firma.
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ok(u32(16), u32(20));
  // GIF.
  if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return ok(le16(6), le16(8));
  // WebP (VP8, VP8L, VP8X).
  if (b.length >= 30 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === "VP8 ") return ok(le16(26) & 0x3fff, le16(28) & 0x3fff);
    if (chunk === "VP8L") return ok(1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)));
    if (chunk === "VP8X") return ok(1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16)));
    return null;
  }
  // JPEG: segmenti fino al primo SOF (C0-CF tranne C4, C8, CC).
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) return null;
      const marker = b[o + 1];
      if (marker === 0xff) {
        o++;
        continue;
      }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return ok(u16(o + 7), u16(o + 5));
      o += 2 + u16(o + 2);
    }
  }
  return null;
}

/** Legge solo l'inizio della risposta (al massimo PROBE_BYTES) e poi la chiude. */
async function readHead(body: NodeReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (length < PROBE_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      length += value.length;
      if (imageSize(concat(parts, length))) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return concat(parts, length);
}

function concat(parts: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function artworkUrl(url: string, hostname: string): URL | null {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return null;
  }
  return target.origin === `https://${hostname}` && !target.username && !target.password ? target : null;
}

async function artworkSize(
  target: URL, timeoutMs: number, retries: number,
): Promise<ImageSize | null> {
  const url = target.href;
  const cached = SizeSchema.safeParse(kvGet<unknown>(sizeKey(url)));
  if (cached.success) return cached.data;
  try {
    const response = await fetchWithRetry(
      url,
      { headers: { "User-Agent": getEnv().OUTBOUND_UA, Range: `bytes=0-${PROBE_BYTES - 1}` } },
      { timeoutMs, retries },
    );
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    const size = imageSize(await readHead(response.body));
    if (size) kvSet(sizeKey(url), size, BANNER_SIZE_TTL);
    return size;
  } catch (error) {
    logProblem(target.hostname === ANILIST_IMAGE_HOST ? "anilist" : "jobs", "Dimensioni del banner non lette", {
      url: safeLogUrl(url), ...problemContext(error),
    });
    return null;
  }
}

/** Dimensioni di un banner AniList (dalla cache, oppure lette dal server). Solo https://s4.anilist.co. */
export async function bannerSize(url: string): Promise<ImageSize | null> {
  const target = artworkUrl(url, ANILIST_IMAGE_HOST);
  return target ? artworkSize(target, PROBE_TIMEOUT_MS, 1) : null;
}

async function readHeroArtwork(anilistId: number, key: string): Promise<HeroArtwork> {
  try {
    const data = await fetchJson(`${ANIZIP_BASE_URL}/mappings?anilist_id=${anilistId}`, ArtworkSchema, {
      timeoutMs: HERO_ARTWORK_TIMEOUT_MS, retries: 0,
    });
    const artwork: HeroArtwork = { fanart: null, logo: null };
    let probeFailed = false;
    for (const image of data.images ?? []) {
      const type = image?.coverType?.toLowerCase();
      if (!image?.url || (type !== "fanart" && type !== "clearlogo")) continue;
      const target = artworkUrl(image.url, TVDB_ARTWORK_HOST);
      if (!target || target.search || target.hash || !target.pathname.startsWith("/banners/")) continue;
      if (type === "clearlogo") {
        // AniZip usa Clearlogo anche per alcune icone di serie.
        if (target.pathname.includes("/clearlogo/")) artwork.logo ??= target.href;
      } else if (!artwork.fanart) {
        const size = await artworkSize(target, HERO_ARTWORK_TIMEOUT_MS, 0);
        if (!size) probeFailed = true;
        else if (size.width >= 1920 && size.height >= 900 && size.width > size.height) {
          artwork.fanart = { url: target.href, ...size };
        }
      }
    }
    if (!probeFailed || artwork.fanart) kvSet(key, artwork, artwork.fanart || artwork.logo ? HERO_ARTWORK_TTL : DAY);
    return artwork;
  } catch (error) {
    if (error instanceof UpstreamError && error.status === 404) kvSet(key, noArtwork, DAY);
    else logProblem("jobs", "Immagini TheTVDB non disponibili", { anilistId, ...problemContext(error) });
  }
  return noArtwork;
}

/** Sfondo e logo del titolo, dalla stessa risposta di AniZip. */
export function getHeroArtwork(anilistId: number): Promise<HeroArtwork> {
  const key = artworkKey(anilistId);
  const cached = kvGet<HeroArtwork>(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const running = pendingArtwork.get(anilistId);
  if (running) return running;
  const task = readHeroArtwork(anilistId, key).finally(() => pendingArtwork.delete(anilistId));
  pendingArtwork.set(anilistId, task);
  return task;
}

/** I primi `limit` titoli con un banner abbastanza largo, con le sue dimensioni native. */
export async function withWideBanner<T extends { bannerUrl: string | null }>(items: T[], limit: number) {
  const sizes = await Promise.all(items.map((item) => (item.bannerUrl ? bannerSize(item.bannerUrl) : Promise.resolve(null))));
  return items.flatMap((item, index) => {
    const size = sizes[index];
    return size && size.width >= BANNER_MIN_WIDTH ? [{ ...item, bannerSize: size }] : [];
  }).slice(0, limit);
}
