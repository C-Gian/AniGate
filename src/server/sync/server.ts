import http from "node:http";
import { applyChanges, collectChanges } from "./merge";
import { localDeviceId } from "./meta";
import { isPrivateAddress } from "./net";
import { getPeer, recordSyncSuccess, savePairedPeer, updatePeerAddress } from "./peers";
import {
  deriveSharedKey,
  generateX25519,
  open,
  pairingProof,
  pairingProofDialect,
  PAIRING_MAX_ATTEMPTS,
  readSignature,
  seal,
  sign,
  signatureHeaders,
  verify,
  MAX_CLOCK_SKEW_MS,
} from "./crypto";
import type { SyncContext } from "./state";
import { ExchangeRequestSchema, MAX_BODY_BYTES, PairRequestSchema, SYNC_PROTOCOL, type ExchangeResponse } from "./wire";

/**
 * Servizio di sync (SPEC §18): server HTTP separato dall'app, nello stesso
 * processo, sulla sua porta. È l'unica parte di AniGate raggiungibile dalla
 * rete locale ed espone SOLO tre endpoint:
 *
 *   GET  /sync/v1/hello     chi sono (id e nome del dispositivo)
 *   POST /sync/v1/pair      associazione con il codice mostrato in Impostazioni
 *   POST /sync/v1/exchange  scambio dati: firmato (HMAC) e cifrato (AES-GCM)
 *
 * Connessioni da indirizzi non privati: chiuse subito.
 */

type Hooks = {
  /** Dopo un'associazione riuscita (l'altro dispositivo ha inserito il nostro codice). */
  onPaired?: (deviceId: string) => void;
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const plainAddress = (raw: string | undefined) => (raw ?? "").replace(/^::ffff:/i, "");

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, "corpo troppo grande"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": body.length, "cache-control": "no-store" });
  res.end(body);
}

function parseJsonBody(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new HttpError(400, "corpo non JSON");
  }
}

/** Anti-replay: ogni nonce vale una volta sola nella finestra di tolleranza. */
function rememberNonce(ctx: SyncContext, key: string): boolean {
  const now = Date.now();
  for (const [k, exp] of ctx.state.seenNonces) if (exp < now) ctx.state.seenNonces.delete(k);
  if (ctx.state.seenNonces.has(key)) return false;
  ctx.state.seenNonces.set(key, now + 2 * MAX_CLOCK_SKEW_MS);
  return true;
}

function handleHello(ctx: SyncContext, res: http.ServerResponse): void {
  sendJson(res, 200, { app: "anigate", protocol: SYNC_PROTOCOL, deviceId: localDeviceId(ctx.db), name: ctx.state.deviceName });
}

async function handlePair(ctx: SyncContext, req: http.IncomingMessage, res: http.ServerResponse, hooks: Hooks) {
  const parsed = PairRequestSchema.safeParse(parseJsonBody(await readBody(req)));
  if (!parsed.success) throw new HttpError(400, "richiesta di associazione non valida");
  const p = parsed.data;
  const pairing = ctx.state.pairing;
  if (!pairing || pairing.expiresAt < Date.now()) {
    ctx.state.pairing = null;
    throw new HttpError(403, "nessun codice attivo: genera un codice nelle Impostazioni dell'altro dispositivo");
  }
  // Task 010: un PC non ancora aggiornato usa le etichette di prima; si risponde nel suo dialetto.
  const dialect = pairingProofDialect(pairing.code, "request", [p.deviceId, p.publicKey], p.proof);
  if (!dialect) {
    pairing.attempts++;
    if (pairing.attempts >= PAIRING_MAX_ATTEMPTS) ctx.state.pairing = null;
    throw new HttpError(403, "codice errato");
  }
  const self = localDeviceId(ctx.db);
  if (p.deviceId === self) throw new HttpError(400, "questo è lo stesso dispositivo");
  const keys = generateX25519();
  let sharedKey: string;
  try {
    sharedKey = deriveSharedKey(keys, p.publicKey, pairing.code, self, p.deviceId, dialect);
  } catch {
    throw new HttpError(400, "chiave pubblica non valida");
  }
  savePairedPeer(ctx.db, { deviceId: p.deviceId, name: p.name, host: plainAddress(req.socket.remoteAddress), port: p.port, sharedKey });
  const proof = pairingProof(pairing.code, "response", [self, keys.publicKey, p.publicKey], dialect);
  ctx.state.pairing = null;
  sendJson(res, 200, { deviceId: self, name: ctx.state.deviceName, publicKey: keys.publicKey, proof });
  hooks.onPaired?.(p.deviceId);
}

async function handleExchange(ctx: SyncContext, req: http.IncomingMessage, res: http.ServerResponse) {
  const header = (name: string) => {
    const v = req.headers[name];
    return typeof v === "string" ? v : "";
  };
  // Task 010: firma coi nomi nuovi o (PC non ancora aggiornato) con quelli di prima; la risposta usa lo stesso dialetto.
  const { s, dialect } = readSignature(header);
  const peer = s.device ? getPeer(ctx.db, s.device) : undefined;
  if (!peer) throw new HttpError(401, "dispositivo non associato");
  const body = await readBody(req);
  const check = verify(peer.sharedKey, "req", "POST", "/sync/v1/exchange", s, body, Date.now(), dialect);
  if (!check.ok) throw new HttpError(401, check.reason);
  if (!rememberNonce(ctx, `${s.device}:${s.nonce}`)) throw new HttpError(401, "richiesta ripetuta");

  let plain: Buffer;
  try {
    plain = open(peer.sharedKey, body);
  } catch {
    throw new HttpError(400, "corpo non decifrabile");
  }
  const parsed = ExchangeRequestSchema.safeParse(parseJsonBody(plain));
  if (!parsed.success) throw new HttpError(400, "richiesta di scambio non valida");
  const r = parsed.data;

  const remote = plainAddress(req.socket.remoteAddress);
  if (remote && remote !== peer.host) updatePeerAddress(ctx.db, peer.deviceId, remote);
  applyChanges(ctx.db, r.changes);
  const mine = collectChanges(ctx.db, r.since);
  // L'altro ha ora le nostre righe fino a `since` e ci ha dato le sue fino a `upTo`.
  recordSyncSuccess(ctx.db, peer.deviceId, { pull: r.upTo, push: r.since });

  const answer: ExchangeResponse = { changes: mine.rows, upTo: mine.upTo, more: mine.more, maxRev: mine.maxRev, ack: r.upTo };
  const out = seal(peer.sharedKey, Buffer.from(JSON.stringify(answer)));
  const rs = sign(peer.sharedKey, "res", "POST", s.nonce, localDeviceId(ctx.db), out, Date.now(), dialect);
  res.writeHead(200, {
    "content-type": "application/octet-stream",
    "content-length": out.length,
    "cache-control": "no-store",
    ...signatureHeaders(rs, dialect),
  });
  res.end(out);
}

export function createSyncServer(ctx: SyncContext, hooks: Hooks = {}): http.Server {
  const server = http.createServer((req, res) => {
    const url = (req.url ?? "").split("?")[0];
    const route =
      req.method === "GET" && url === "/sync/v1/hello"
        ? async () => handleHello(ctx, res)
        : req.method === "POST" && url === "/sync/v1/pair"
          ? () => handlePair(ctx, req, res, hooks)
          : req.method === "POST" && url === "/sync/v1/exchange"
            ? () => handleExchange(ctx, req, res)
            : null;
    if (!route) {
      sendJson(res, 404, { error: "non trovato" });
      return;
    }
    route().catch((error: unknown) => {
      if (res.headersSent) return;
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message });
      } else {
        console.error(`[sync] ${error instanceof Error ? error.message : String(error)}`);
        sendJson(res, 500, { error: "errore interno" });
      }
    });
  });
  // Solo rete privata: le altre connessioni vengono chiuse prima di leggere qualsiasi cosa.
  server.on("connection", (socket) => {
    if (!isPrivateAddress(socket.remoteAddress)) socket.destroy();
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 50;
  return server;
}
