import { Agent, request, type Dispatcher } from "undici";
import type { z } from "zod";
import { localDeviceId, currentRev } from "./meta";
import { applyChanges, collectChanges } from "./merge";
import { hostForUrl, isPrivateAddress } from "./net";
import { getPeer, recordSyncFailure, recordSyncSuccess, resetCursors, savePairedPeer, type Peer } from "./peers";
import {
  CURRENT_DIALECT,
  deriveSharedKey,
  generateX25519,
  LEGACY_DIALECT,
  normalizePairingCode,
  open,
  pairingProof,
  readSignature,
  seal,
  sign,
  signatureHeaders,
  verify,
  verifyPairingProof,
} from "./crypto";
import { LEGACY } from "@/lib/legacy-names";
import type { SyncContext } from "./state";
import {
  ErrorBodySchema,
  ExchangeResponseSchema,
  HelloSchema,
  MAX_BODY_BYTES,
  PairResponseSchema,
  type ExchangeRequest,
  type Hello,
} from "./wire";

/**
 * Client del servizio di sync (SPEC §18): parla solo con IP della rete
 * privata, mai attraverso OUTBOUND_PROXY, con timeout espliciti. Ogni risposta
 * passa da Zod.
 */
export const SYNC_TIMEOUT_MS = 8_000;
const MAX_ROUNDS = 50;

export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncError";
  }
}

type Holder = { __anigateSyncAgent?: Dispatcher };

function agent(): Dispatcher {
  const holder = globalThis as typeof globalThis & Holder;
  holder.__anigateSyncAgent ??= new Agent({
    connect: { timeout: SYNC_TIMEOUT_MS },
    headersTimeout: SYNC_TIMEOUT_MS,
    bodyTimeout: SYNC_TIMEOUT_MS,
    keepAliveTimeout: 4_000,
  });
  return holder.__anigateSyncAgent;
}

type RawResponse = { status: number; headers: Record<string, string>; body: Buffer };

async function call(
  host: string,
  port: number,
  method: "GET" | "POST",
  path: string,
  body?: Buffer,
  headers: Record<string, string> = {},
): Promise<RawResponse> {
  if (!isPrivateAddress(host)) throw new SyncError(`indirizzo non privato: ${host}`);
  try {
    const res = await request(`http://${hostForUrl(host)}:${port}${path}`, {
      method,
      body,
      headers: { ...headers, ...(body ? { "content-type": "application/octet-stream" } : {}) },
      dispatcher: agent(),
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS + 2_000),
    });
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_BODY_BYTES) {
        res.body.destroy();
        throw new SyncError("risposta troppo grande");
      }
      chunks.push(buf);
    }
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(res.headers)) if (typeof v === "string") flat[k.toLowerCase()] = v;
    return { status: res.statusCode, headers: flat, body: Buffer.concat(chunks) };
  } catch (error) {
    if (error instanceof SyncError) throw error;
    const msg = error instanceof Error ? error.message : String(error);
    throw new SyncError(`dispositivo non raggiungibile (${hostForUrl(host)}:${port}): ${msg}`);
  }
}

function parseJson<T>(schema: z.ZodType<T>, body: Buffer, what: string): T {
  let data: unknown;
  try {
    data = JSON.parse(body.toString("utf8"));
  } catch {
    throw new SyncError(`${what}: risposta non JSON`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new SyncError(`${what}: risposta in forma non valida`);
  return parsed.data;
}

function errorText(res: RawResponse): string {
  try {
    const parsed = ErrorBodySchema.safeParse(JSON.parse(res.body.toString("utf8")));
    if (parsed.success) return parsed.data.error;
  } catch {
    // corpo non JSON
  }
  return `HTTP ${res.status}`;
}

/** Chi risponde a questo indirizzo? (endpoint pubblico del servizio di sync) */
export async function fetchHello(host: string, port: number): Promise<Hello> {
  const res = await call(host, port, "GET", "/sync/v1/hello");
  if (res.status !== 200) throw new SyncError(`nessun AniGate a questo indirizzo (${errorText(res)})`);
  return parseJson(HelloSchema, res.body, "hello");
}

/**
 * Associazione dal lato di chi inserisce il codice (SPEC §18): scambio X25519
 * autenticato dal codice, poi chiave condivisa salvata in `sync_peers`.
 */
export async function pairWithDevice(ctx: SyncContext, host: string, port: number, rawCode: string): Promise<Peer> {
  const code = normalizePairingCode(rawCode);
  if (!/^[A-Z2-9]{8}$/.test(code)) throw new SyncError("Il codice è di 8 caratteri (es. ABCD-EF23).");
  // Task 010: un PC non ancora aggiornato si presenta col vecchio nome e si associa con le sue etichette.
  const hello = await fetchHello(host, port);
  const dialect = hello.app === LEGACY.sync.app ? LEGACY_DIALECT : CURRENT_DIALECT;
  const deviceId = localDeviceId(ctx.db);
  const keys = generateX25519();
  const payload = {
    deviceId,
    name: ctx.state.deviceName,
    port: ctx.state.port,
    publicKey: keys.publicKey,
    proof: pairingProof(code, "request", [deviceId, keys.publicKey], dialect),
  };
  const res = await call(host, port, "POST", "/sync/v1/pair", Buffer.from(JSON.stringify(payload)));
  if (res.status !== 200) throw new SyncError(`associazione rifiutata: ${errorText(res)}`);
  const answer = parseJson(PairResponseSchema, res.body, "associazione");
  if (answer.deviceId === deviceId) throw new SyncError("questo è lo stesso dispositivo");
  if (!verifyPairingProof(code, "response", [answer.deviceId, answer.publicKey, keys.publicKey], answer.proof, dialect)) {
    throw new SyncError("l'altro dispositivo non conosce il codice: associazione annullata");
  }
  const sharedKey = deriveSharedKey(keys, answer.publicKey, code, deviceId, answer.deviceId, dialect);
  savePairedPeer(ctx.db, { deviceId: answer.deviceId, name: answer.name, host, port, sharedKey });
  const peer = getPeer(ctx.db, answer.deviceId);
  if (!peer) throw new SyncError("associazione non salvata");
  return peer;
}

export type ExchangeResult = { sent: number; received: number; applied: number };

/** Un giro di scambio firmato e cifrato. */
async function exchangeOnce(ctx: SyncContext, peer: Peer, req: ExchangeRequest) {
  const self = localDeviceId(ctx.db);
  const path = "/sync/v1/exchange";
  const body = seal(peer.sharedKey, Buffer.from(JSON.stringify(req)));
  // Task 010: firma doppia, coi nomi nuovi e con quelli di prima: un PC non ancora
  // aggiornato legge i suoi header, uno aggiornato quelli nuovi.
  const sigs = {
    current: sign(peer.sharedKey, "req", "POST", path, self, body, Date.now(), CURRENT_DIALECT),
    legacy: sign(peer.sharedKey, "req", "POST", path, self, body, Date.now(), LEGACY_DIALECT),
  };
  const res = await call(peer.host, peer.port, "POST", path, body, {
    ...signatureHeaders(sigs.current, CURRENT_DIALECT),
    ...signatureHeaders(sigs.legacy, LEGACY_DIALECT),
  });
  if (res.status === 401) throw new SyncError(`l'altro dispositivo non riconosce l'associazione (${errorText(res)}): associali di nuovo`);
  if (res.status !== 200) throw new SyncError(`scambio rifiutato: ${errorText(res)}`);
  const { s: rs, dialect } = readSignature((name) => res.headers[name]);
  if (rs.device !== peer.deviceId) throw new SyncError("risposta da un dispositivo diverso");
  const asked = dialect.name === "legacy" ? sigs.legacy : sigs.current;
  const check = verify(peer.sharedKey, "res", "POST", asked.nonce, rs, res.body, Date.now(), dialect);
  if (!check.ok) throw new SyncError(`risposta non autentica: ${check.reason}`);
  let plain: Buffer;
  try {
    plain = open(peer.sharedKey, res.body);
  } catch {
    throw new SyncError("risposta non decifrabile");
  }
  return parseJson(ExchangeResponseSchema, plain, "scambio");
}

/**
 * Sincronizza con un dispositivo associato: manda le modifiche locali che non
 * ha ancora e riceve le sue, a pagine, finché entrambi sono in pari.
 */
export async function exchangeWithPeer(ctx: SyncContext, deviceId: string): Promise<ExchangeResult> {
  const result: ExchangeResult = { sent: 0, received: 0, applied: 0 };
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const peer = getPeer(ctx.db, deviceId);
      if (!peer) throw new SyncError("dispositivo non più associato");
      if (peer.pushCursor > currentRev(ctx.db)) resetCursors(ctx.db, deviceId, { push: true });
      const mine = collectChanges(ctx.db, Math.min(peer.pushCursor, currentRev(ctx.db)));
      const res = await exchangeOnce(ctx, peer, { since: peer.pullCursor, changes: mine.rows, upTo: mine.upTo });
      result.sent += mine.rows.length;
      if (res.maxRev < peer.pullCursor) {
        // L'altro dispositivo ha un DB più giovane del nostro cursore: si riparte da zero.
        resetCursors(ctx.db, deviceId, { pull: true });
        continue;
      }
      const applied = applyChanges(ctx.db, res.changes);
      result.received += res.changes.length;
      result.applied += applied.applied;
      recordSyncSuccess(ctx.db, deviceId, { pull: res.upTo, push: res.ack });
      if (!res.more && !mine.more) return result;
    }
    return result;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    recordSyncFailure(ctx.db, deviceId, msg);
    throw error instanceof SyncError ? error : new SyncError(msg);
  }
}
