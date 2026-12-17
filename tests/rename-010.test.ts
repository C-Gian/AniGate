import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { LEGACY } from "@/lib/legacy-names";
import { exportBackup, parseBackup } from "@/server/account/backup";
import { registerUser } from "@/server/account/users";
import { closeDb, openDb } from "@/server/db/client";
import { migrateLegacyDbFile } from "@/server/db/legacy-file";
import { runMigrations } from "@/server/db/migrate";
import { isMockMode } from "@/server/env";
import { exchangeWithPeer, fetchHello, pairWithDevice } from "@/server/sync/client";
import {
  CURRENT_DIALECT,
  deriveSharedKey,
  generatePairingCode,
  generateX25519,
  LEGACY_DIALECT,
  open,
  pairingProof,
  PAIRING_CODE_TTL_MS,
  readSignature,
  seal,
  sign,
  signatureHeaders,
  verify,
  verifyPairingProof,
} from "@/server/sync/crypto";
import { localDeviceId } from "@/server/sync/meta";
import { getPeer } from "@/server/sync/peers";
import { createSyncServer } from "@/server/sync/server";
import { newSyncState, type SyncContext } from "@/server/sync/state";
import { ExchangeRequestSchema } from "@/server/sync/wire";
import { migrateLegacyEnvText } from "../scripts/legacy-env.mjs";

/**
 * Task 010: rename AniStream → AniGate senza perdere dati. File del DB, chiavi
 * del .env, variabile del mock, backup vecchi e sync tra un PC aggiornato e
 * uno no (nei due versi). L'immagine profilo in IndexedDB è coperta dall'e2e.
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anigate-rename-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function legacyDbWithRow(folder: string): void {
  fs.mkdirSync(folder, { recursive: true });
  const db = new Database(path.join(folder, LEGACY.dbFile));
  db.pragma("journal_mode = WAL");
  db.exec("create table nota (testo text)");
  db.prepare("insert into nota values (?)").run("dato di prima");
  db.close();
}

const readNote = (file: string) => {
  const db = new Database(file, { readonly: true });
  try {
    return (db.prepare("select testo from nota").get() as { testo: string }).testo;
  } finally {
    db.close();
  }
};

describe("file del DB", () => {
  it("sposta data/<vecchio>.db su anigate.db una volta, con i dati", () => {
    const folder = path.join(dir, "db1");
    legacyDbWithRow(folder);
    const target = path.join(folder, "anigate.db");
    expect(migrateLegacyDbFile(target)).toBe(true);
    expect(fs.existsSync(path.join(folder, LEGACY.dbFile))).toBe(false);
    expect(readNote(target)).toBe("dato di prima");
    // Seconda volta: niente da fare.
    expect(migrateLegacyDbFile(target)).toBe(false);
  });

  it("non tocca nulla se il DB nuovo c'è già o se il file non è quello dell'app", () => {
    const folder = path.join(dir, "db2");
    legacyDbWithRow(folder);
    fs.writeFileSync(path.join(folder, "anigate.db"), "");
    expect(migrateLegacyDbFile(path.join(folder, "anigate.db"))).toBe(false);
    expect(fs.existsSync(path.join(folder, LEGACY.dbFile))).toBe(true);
    expect(migrateLegacyDbFile(path.join(folder, "e2e.db"))).toBe(false);
  });

  it("openDb la fa da sola (avvio dell'app)", () => {
    const folder = path.join(dir, "db3");
    legacyDbWithRow(folder);
    const db = openDb(path.join(folder, "anigate.db"));
    closeDb(db);
    expect(readNote(path.join(folder, "anigate.db"))).toBe("dato di prima");
  });

  it("anche scripts/migrate.mjs (avvio con start.cmd) e poi applica le migrazioni", () => {
    const folder = path.join(dir, "db4");
    legacyDbWithRow(folder);
    const out = execFileSync(process.execPath, ["scripts/migrate.mjs"], {
      env: { ...process.env, DATABASE_PATH: path.join(folder, "anigate.db") },
      encoding: "utf8",
    });
    expect(out).toMatch(/DB spostato/);
    expect(fs.existsSync(path.join(folder, LEGACY.dbFile))).toBe(false);
    expect(readNote(path.join(folder, "anigate.db"))).toBe("dato di prima");
    const db = new Database(path.join(folder, "anigate.db"), { readonly: true });
    expect(db.prepare("select count(*) as n from sqlite_master where name = 'users'").get()).toEqual({ n: 1 });
    db.close();
  });
});

describe("chiavi", () => {
  it(".env: il vecchio prefisso diventa ANIGATE_, il resto resta com'è", () => {
    const before = `PROXY_SIGNING_SECRET=abc\n${LEGACY.mockEnv}=1\nOUTBOUND_UA=x\n`;
    expect(migrateLegacyEnvText(before)).toBe("PROXY_SIGNING_SECRET=abc\nANIGATE_MOCK=1\nOUTBOUND_UA=x\n");
    // Già migrato: uguale.
    expect(migrateLegacyEnvText("ANIGATE_MOCK=1\n")).toBe("ANIGATE_MOCK=1\n");
    // Chiave nuova già presente: la vecchia resta solo come commento.
    expect(migrateLegacyEnvText(`ANIGATE_MOCK=0\n${LEGACY.mockEnv}=1\n`)).toBe(`ANIGATE_MOCK=0\n# ${LEGACY.mockEnv}=1\n`);
  });

  describe("variabile del provider finto", () => {
    const saved = { now: process.env.ANIGATE_MOCK, old: process.env[LEGACY.mockEnv] };
    afterEach(() => {
      process.env.ANIGATE_MOCK = saved.now;
      if (saved.old === undefined) delete process.env[LEGACY.mockEnv];
      else process.env[LEGACY.mockEnv] = saved.old;
    });
    it("vale anche col vecchio nome finché il .env non è aggiornato", () => {
      process.env.ANIGATE_MOCK = "";
      process.env[LEGACY.mockEnv] = "1";
      expect(isMockMode()).toBe(true);
      process.env[LEGACY.mockEnv] = "0";
      expect(isMockMode()).toBe(false);
    });
  });

  it("backup: si esporta col formato nuovo e si importano anche quelli vecchi", async () => {
    const db = openDb(path.join(dir, "backup.db"));
    runMigrations(db);
    const user = await registerUser("mario", "password-lunga", db);
    const backup = exportBackup(user.id, "mario", db);
    expect(backup.format).toBe("anigate-backup");
    expect(parseBackup(JSON.stringify({ ...backup, format: LEGACY.backupFormat })).watchlist).toEqual(backup.watchlist);
    closeDb(db);
  });
});

/** Istanza aggiornata: DB, stato e server di sync veri su una porta di loopback. */
async function startCurrent(name: string): Promise<SyncContext & { server: http.Server; port: number }> {
  const db = openDb(path.join(dir, `${name}.db`));
  runMigrations(db);
  const state = newSyncState(name, 0);
  const ctx: SyncContext = { db, state };
  const server = createSyncServer(ctx);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  state.port = port;
  return { ...ctx, server, port };
}

const post = async (port: number, p: string, body: Buffer | string, headers: Record<string, string> = {}) => {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", body: typeof body === "string" ? body : new Uint8Array(body), headers });
  return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()) };
};

describe("sync tra un PC aggiornato e uno non ancora aggiornato", () => {
  let current: Awaited<ReturnType<typeof startCurrent>>;
  beforeAll(async () => {
    current = await startCurrent("aggiornato");
  });
  afterAll(async () => {
    await new Promise((r) => current.server.close(r));
    closeDb(current.db);
  });

  it("hello col nome nuovo", async () => {
    expect(await fetchHello("127.0.0.1", current.port)).toMatchObject({ app: "anigate" });
  });

  it("PC vecchio → PC aggiornato: associazione e scambio con le etichette e gli header di prima", async () => {
    const code = generatePairingCode();
    current.state.pairing = { code, expiresAt: Date.now() + PAIRING_CODE_TTL_MS, attempts: 0 };
    const oldId = randomUUID();
    const keys = generateX25519();
    const pair = await post(
      current.port,
      "/sync/v1/pair",
      JSON.stringify({
        deviceId: oldId,
        name: "portatile vecchio",
        port: 3210,
        publicKey: keys.publicKey,
        proof: pairingProof(code, "request", [oldId, keys.publicKey], LEGACY_DIALECT),
      }),
    );
    expect(pair.status).toBe(200);
    const answer = JSON.parse(pair.body.toString("utf8")) as { deviceId: string; publicKey: string; proof: string };
    expect(verifyPairingProof(code, "response", [answer.deviceId, answer.publicKey, keys.publicKey], answer.proof, LEGACY_DIALECT)).toBe(true);
    const key = deriveSharedKey(keys, answer.publicKey, code, oldId, answer.deviceId, LEGACY_DIALECT);
    expect(getPeer(current.db, oldId)?.sharedKey).toBe(key);

    // Scambio: solo gli header di prima, come manda un PC non aggiornato.
    const body = seal(key, Buffer.from(JSON.stringify({ since: 0, changes: [], upTo: 0 })));
    const s = sign(key, "req", "POST", "/sync/v1/exchange", oldId, body, Date.now(), LEGACY_DIALECT);
    const res = await post(current.port, "/sync/v1/exchange", body, signatureHeaders(s, LEGACY_DIALECT));
    expect(res.status).toBe(200);
    expect(res.headers.get(CURRENT_DIALECT.headers.sig)).toBeNull();
    const { s: rs, dialect } = readSignature((n) => res.headers.get(n) ?? undefined);
    expect(dialect).toBe(LEGACY_DIALECT);
    expect(rs.device).toBe(answer.deviceId);
    expect(verify(key, "res", "POST", s.nonce, rs, res.body, Date.now(), LEGACY_DIALECT)).toEqual({ ok: true });
    expect(JSON.parse(open(key, res.body).toString("utf8"))).toMatchObject({ ack: 0, more: false });
  });

  it("PC aggiornato → PC vecchio: si associa e sincronizza nel dialetto di prima", async () => {
    // PC non aggiornato simulato: conosce solo nome, etichette e header di prima.
    const oldId = randomUUID();
    const code = generatePairingCode();
    let sharedKey = "";
    const seen: { legacyValid: boolean }[] = [];
    const legacy = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks);
        const json = (status: number, data: unknown) => {
          res.writeHead(status, { "content-type": "application/json" });
          res.end(JSON.stringify(data));
        };
        if (req.url === "/sync/v1/hello") return json(200, { app: LEGACY.sync.app, protocol: 1, deviceId: oldId, name: "fisso vecchio" });
        if (req.url === "/sync/v1/pair") {
          const p = JSON.parse(body.toString("utf8")) as { deviceId: string; publicKey: string; proof: string };
          if (!verifyPairingProof(code, "request", [p.deviceId, p.publicKey], p.proof, LEGACY_DIALECT)) return json(403, { error: "codice errato" });
          const keys = generateX25519();
          sharedKey = deriveSharedKey(keys, p.publicKey, code, oldId, p.deviceId, LEGACY_DIALECT);
          const proof = pairingProof(code, "response", [oldId, keys.publicKey, p.publicKey], LEGACY_DIALECT);
          return json(200, { deviceId: oldId, name: "fisso vecchio", publicKey: keys.publicKey, proof });
        }
        // Scambio: legge solo gli header col vecchio prefisso.
        const h = LEGACY_DIALECT.headers;
        const get = (n: string) => String(req.headers[n] ?? "");
        const s = { device: get(h.device), ts: get(h.ts), nonce: get(h.nonce), sig: get(h.sig) };
        const ok = verify(sharedKey, "req", "POST", "/sync/v1/exchange", s, body, Date.now(), LEGACY_DIALECT).ok;
        seen.push({ legacyValid: ok });
        if (!ok) return json(401, { error: "firma non valida" });
        const r = ExchangeRequestSchema.parse(JSON.parse(open(sharedKey, body).toString("utf8")));
        const out = seal(sharedKey, Buffer.from(JSON.stringify({ changes: [], upTo: 0, more: false, maxRev: 0, ack: r.upTo })));
        const rs = sign(sharedKey, "res", "POST", s.nonce, oldId, out, Date.now(), LEGACY_DIALECT);
        res.writeHead(200, { "content-type": "application/octet-stream", ...signatureHeaders(rs, LEGACY_DIALECT) });
        res.end(out);
      });
    });
    await new Promise<void>((resolve) => legacy.listen(0, "127.0.0.1", resolve));
    const port = (legacy.address() as AddressInfo).port;
    try {
      const peer = await pairWithDevice(current, "127.0.0.1", port, code);
      expect(peer.deviceId).toBe(oldId);
      expect(peer.sharedKey).toBe(sharedKey);
      await expect(exchangeWithPeer(current, oldId)).resolves.toMatchObject({ sent: expect.any(Number) });
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every((x) => x.legacyValid)).toBe(true);
      expect(localDeviceId(current.db)).not.toBe(oldId);
    } finally {
      await new Promise((r) => legacy.close(r));
    }
  });
});
