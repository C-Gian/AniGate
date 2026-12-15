import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "../env";

/** HMAC-SHA256 base64url di `u` (SPEC §7). */
export function signUrl(u: string, secret: string): string {
  return createHmac("sha256", secret).update(u).digest("base64url");
}

export function verifyUrl(u: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(signUrl(u, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length) return false;
  return timingSafeEqual(expected, given);
}

/** Path locale firmato verso il proxy, per un URL assoluto esterno. */
export function proxyPath(absoluteUrl: string, secret: string = getEnv().PROXY_SIGNING_SECRET): string {
  const s = signUrl(absoluteUrl, secret);
  return `/api/proxy?u=${encodeURIComponent(absoluteUrl)}&s=${s}`;
}
