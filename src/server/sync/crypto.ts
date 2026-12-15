import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
  type KeyObject,
} from "node:crypto";

/**
 * Crittografia della sync (SPEC §18), solo node:crypto.
 *
 * Associazione: codice di 8 caratteri mostrato in Impostazioni (≈40 bit,
 * scade dopo 5 minuti, max 5 tentativi). I due dispositivi scambiano chiavi
 * pubbliche X25519 autenticate dal codice (HMAC); la chiave condivisa è
 * HKDF-SHA256(X25519, salt = codice): 32 byte per l'HMAC delle richieste e 32
 * per cifrare il corpo con AES-256-GCM. Chi intercetta lo scambio non ottiene
 * la chiave (non ha le chiavi private).
 */

export const PAIRING_CODE_TTL_MS = 5 * 60_000;
export const PAIRING_MAX_ATTEMPTS = 5;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // senza 0/O, 1/I

export function generatePairingCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** "abcd-efgh" → "ABCDEFGH": maiuscole, senza spazi e trattini. */
export const normalizePairingCode = (code: string) => code.toUpperCase().replace(/[\s-]/g, "");
export const formatPairingCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text).digest();

export function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Prova di conoscenza del codice, legata alle chiavi pubbliche scambiate. */
export function pairingProof(code: string, label: string, parts: string[]): string {
  return hmac(normalizePairingCode(code), ["ANISTREAM-PAIR-1", label, ...parts].join("\n")).toString("base64url");
}

export function verifyPairingProof(code: string, label: string, parts: string[], proof: string): boolean {
  return safeEqual(Buffer.from(pairingProof(code, label, parts), "base64url"), Buffer.from(proof, "base64url"));
}

export type X25519Pair = { privateKey: KeyObject; publicKey: string };

export function generateX25519(): X25519Pair {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const jwk = publicKey.export({ format: "jwk" });
  if (!jwk.x) throw new Error("chiave X25519 non esportabile");
  return { privateKey, publicKey: jwk.x };
}

/** Chiave condivisa di 64 byte (HMAC 32 + AES 32), uguale sui due dispositivi. */
export function deriveSharedKey(
  own: X25519Pair,
  peerPublicKey: string,
  code: string,
  deviceA: string,
  deviceB: string,
): string {
  const peer = createPublicKey({ key: { kty: "OKP", crv: "X25519", x: peerPublicKey }, format: "jwk" });
  const secret = diffieHellman({ privateKey: own.privateKey, publicKey: peer });
  const info = ["ANISTREAM-SYNC-KEY-1", ...[deviceA, deviceB].sort()].join("\n");
  return Buffer.from(hkdfSync("sha256", secret, normalizePairingCode(code), info, 64)).toString("base64url");
}

function splitKey(sharedKey: string): { mac: Buffer; enc: Buffer } {
  const raw = Buffer.from(sharedKey, "base64url");
  if (raw.length !== 64) throw new Error("chiave condivisa non valida");
  return { mac: raw.subarray(0, 32), enc: raw.subarray(32) };
}

// --- Richieste firmate --------------------------------------------------------

export const SIG_HEADERS = {
  device: "x-anistream-device",
  ts: "x-anistream-ts",
  nonce: "x-anistream-nonce",
  sig: "x-anistream-sig",
} as const;

/** Finestra di validità di una firma (orologi dei due PC non perfettamente allineati). */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;

export type Signature = { device: string; ts: string; nonce: string; sig: string };

function canonical(kind: "req" | "res", method: string, path: string, s: Omit<Signature, "sig">, body: Buffer): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  return ["ANISTREAM-SYNC-1", kind, method.toUpperCase(), path, s.device, s.ts, s.nonce, bodyHash].join("\n");
}

/**
 * Firma HMAC-SHA256 di una richiesta (`kind` "req") o di una risposta ("res":
 * `path` è il nonce della richiesta, così la risposta è legata alla domanda).
 */
export function sign(
  sharedKey: string,
  kind: "req" | "res",
  method: string,
  path: string,
  device: string,
  body: Buffer,
  now = Date.now(),
): Signature {
  const base = { device, ts: String(now), nonce: randomBytes(16).toString("base64url") };
  return { ...base, sig: hmac(splitKey(sharedKey).mac, canonical(kind, method, path, base, body)).toString("base64url") };
}

export function verify(
  sharedKey: string,
  kind: "req" | "res",
  method: string,
  path: string,
  s: Signature,
  body: Buffer,
  now = Date.now(),
): { ok: true } | { ok: false; reason: string } {
  const ts = Number(s.ts);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_CLOCK_SKEW_MS) {
    return { ok: false, reason: "orario della richiesta fuori tolleranza (controlla l'ora dei due PC)" };
  }
  const expected = hmac(splitKey(sharedKey).mac, canonical(kind, method, path, s, body));
  return safeEqual(expected, Buffer.from(s.sig, "base64url")) ? { ok: true } : { ok: false, reason: "firma non valida" };
}

// --- Cifratura del corpo ------------------------------------------------------

/** AES-256-GCM: iv (12) | tag (16) | testo cifrato. */
export function seal(sharedKey: string, plaintext: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", splitKey(sharedKey).enc, iv);
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

export function open(sharedKey: string, sealed: Buffer): Buffer {
  if (sealed.length < 28) throw new Error("corpo cifrato troppo corto");
  const decipher = createDecipheriv("aes-256-gcm", splitKey(sharedKey).enc, sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
}
