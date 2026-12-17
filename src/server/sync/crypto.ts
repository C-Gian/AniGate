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
import { LEGACY } from "@/lib/legacy-names";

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

/**
 * Identificativi del protocollo (etichette HMAC/HKDF e header). Task 010: dal
 * rename quelli nuovi; i PC non ancora aggiornati usano quelli di prima
 * (`LEGACY_DIALECT`), che restano accettati e vengono mandati insieme ai
 * nuovi, così un PC aggiornato e uno no si sincronizzano lo stesso.
 */
export type Dialect = {
  name: "current" | "legacy";
  pairLabel: string;
  keyLabel: string;
  sigLabel: string;
  headers: { device: string; ts: string; nonce: string; sig: string };
};

const headersWith = (prefix: string) => ({
  device: `${prefix}device`,
  ts: `${prefix}ts`,
  nonce: `${prefix}nonce`,
  sig: `${prefix}sig`,
});

export const CURRENT_DIALECT: Dialect = {
  name: "current",
  pairLabel: "ANIGATE-PAIR-1",
  keyLabel: "ANIGATE-SYNC-KEY-1",
  sigLabel: "ANIGATE-SYNC-1",
  headers: headersWith("x-anigate-"),
};

export const LEGACY_DIALECT: Dialect = {
  name: "legacy",
  pairLabel: LEGACY.sync.pairLabel,
  keyLabel: LEGACY.sync.keyLabel,
  sigLabel: LEGACY.sync.sigLabel,
  headers: headersWith(LEGACY.sync.headerPrefix),
};

/** In ricezione: prima i nomi nuovi, poi quelli dei PC non aggiornati. */
export const DIALECTS = [CURRENT_DIALECT, LEGACY_DIALECT] as const;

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
export function pairingProof(code: string, label: string, parts: string[], dialect: Dialect = CURRENT_DIALECT): string {
  return hmac(normalizePairingCode(code), [dialect.pairLabel, label, ...parts].join("\n")).toString("base64url");
}

export function verifyPairingProof(code: string, label: string, parts: string[], proof: string, dialect: Dialect = CURRENT_DIALECT): boolean {
  return safeEqual(Buffer.from(pairingProof(code, label, parts, dialect), "base64url"), Buffer.from(proof, "base64url"));
}

/** Dialetto con cui la prova è valida (nuovo o dei PC non aggiornati), o null. */
export function pairingProofDialect(code: string, label: string, parts: string[], proof: string): Dialect | null {
  return DIALECTS.find((d) => verifyPairingProof(code, label, parts, proof, d)) ?? null;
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
  dialect: Dialect = CURRENT_DIALECT,
): string {
  const peer = createPublicKey({ key: { kty: "OKP", crv: "X25519", x: peerPublicKey }, format: "jwk" });
  const secret = diffieHellman({ privateKey: own.privateKey, publicKey: peer });
  const info = [dialect.keyLabel, ...[deviceA, deviceB].sort()].join("\n");
  return Buffer.from(hkdfSync("sha256", secret, normalizePairingCode(code), info, 64)).toString("base64url");
}

function splitKey(sharedKey: string): { mac: Buffer; enc: Buffer } {
  const raw = Buffer.from(sharedKey, "base64url");
  if (raw.length !== 64) throw new Error("chiave condivisa non valida");
  return { mac: raw.subarray(0, 32), enc: raw.subarray(32) };
}

// --- Richieste firmate --------------------------------------------------------

export const SIG_HEADERS = CURRENT_DIALECT.headers;

/** Finestra di validità di una firma (orologi dei due PC non perfettamente allineati). */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;

export type Signature = { device: string; ts: string; nonce: string; sig: string };

function canonical(kind: "req" | "res", method: string, path: string, s: Omit<Signature, "sig">, body: Buffer, dialect: Dialect): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  return [dialect.sigLabel, kind, method.toUpperCase(), path, s.device, s.ts, s.nonce, bodyHash].join("\n");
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
  dialect: Dialect = CURRENT_DIALECT,
): Signature {
  const base = { device, ts: String(now), nonce: randomBytes(16).toString("base64url") };
  return { ...base, sig: hmac(splitKey(sharedKey).mac, canonical(kind, method, path, base, body, dialect)).toString("base64url") };
}

export function verify(
  sharedKey: string,
  kind: "req" | "res",
  method: string,
  path: string,
  s: Signature,
  body: Buffer,
  now = Date.now(),
  dialect: Dialect = CURRENT_DIALECT,
): { ok: true } | { ok: false; reason: string } {
  const ts = Number(s.ts);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_CLOCK_SKEW_MS) {
    return { ok: false, reason: "orario della richiesta fuori tolleranza (controlla l'ora dei due PC)" };
  }
  const expected = hmac(splitKey(sharedKey).mac, canonical(kind, method, path, s, body, dialect));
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

/** Header HTTP di una firma nel dialetto indicato. */
export function signatureHeaders(s: Signature, dialect: Dialect): Record<string, string> {
  return { [dialect.headers.device]: s.device, [dialect.headers.ts]: s.ts, [dialect.headers.nonce]: s.nonce, [dialect.headers.sig]: s.sig };
}

/** Firma letta dagli header nel primo dialetto presente (nuovo, poi quello dei PC non aggiornati). */
export function readSignature(get: (name: string) => string | undefined): { s: Signature; dialect: Dialect } {
  const dialect = DIALECTS.find((d) => get(d.headers.device)) ?? CURRENT_DIALECT;
  const h = dialect.headers;
  return { s: { device: get(h.device) ?? "", ts: get(h.ts) ?? "", nonce: get(h.nonce) ?? "", sig: get(h.sig) ?? "" }, dialect };
}
