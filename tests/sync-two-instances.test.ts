import fs from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportBackup, importBackup, parseBackup } from "@/server/account/backup";
import { authenticate, registerUser } from "@/server/account/users";
import { closeDb, openDb } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { notifications, progress, watchlist } from "@/server/db/schema";
import { notificationIdFor, progressIdFor, watchlistIdFor } from "@/server/ids";
import { ensureMediaFromSnapshot } from "@/server/media";
import { listNotifications, markSeen, unseenCount } from "@/server/notifications";
import { getPreferences, savePreferences, DEFAULT_PREFERENCES } from "@/server/preferences";
import { getResumePosition, listContinueWatching, listHistory, saveProgress } from "@/server/progress";
import { exchangeWithPeer, fetchHello, pairWithDevice, SyncError } from "@/server/sync/client";
import { generatePairingCode, PAIRING_CODE_TTL_MS, sign, SIG_HEADERS } from "@/server/sync/crypto";
import { localDeviceId, stamp } from "@/server/sync/meta";
import { getPeer, listPeers } from "@/server/sync/peers";
import { createSyncServer } from "@/server/sync/server";
import { newSyncState, type SyncContext } from "@/server/sync/state";
import { getWatchlistState, listWatchlist, removeFromWatchlist, setWatchlistState } from "@/server/watchlist";
import { clearDb } from "./db-helpers";

/**
 * Task 003: "due istanze su porte diverse con due DB; una modifica su A compare
 * su B, e i conflitti si risolvono come indicato". Due DB SQLite separati, due
 * server di sync veri su due porte (loopback), scambio HTTP firmato e cifrato.
 */

type Node = SyncContext & { server: Server; port: number; id: string; file: string };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anistream-sync-"));

async function startNode(name: string): Promise<Node> {
  const file = path.join(dir, `${name}.db`);
  const db = openDb(file);
  runMigrations(db);
  const state = newSyncState(name, 0);
  const ctx: SyncContext = { db, state };
  const server = createSyncServer(ctx);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  state.port = port;
  return { ...ctx, server, port, id: localDeviceId(db), file };
}

let A: Node;
let B: Node;

beforeAll(async () => {
  A = await startNode("fisso");
  B = await startNode("portatile");
});

afterAll(async () => {
  await Promise.all([A, B].map((n) => new Promise((r) => n.server.close(r))));
  for (const n of [A, B]) closeDb(n.db);
  fs.rmSync(dir, { recursive: true, force: true });
});

const SNAP = (anilistId: number, title = `Anime ${anilistId}`) => ({
  anilistId,
  title,
  coverUrl: null,
  episodesCount: 12,
  status: "RELEASING",
  seasonYear: 2026,
  format: "TV",
  averageScore: 80,
});

const mediaOn = (n: Node, anilistId: number) => ensureMediaFromSnapshot(SNAP(anilistId), n.db);

/** A mostra il codice, B lo inserisce (come in Impostazioni). */
async function pair(): Promise<void> {
  A.state.pairing = { code: generatePairingCode(), expiresAt: Date.now() + PAIRING_CODE_TTL_MS, attempts: 0 };
  await pairWithDevice(B, "127.0.0.1", A.port, A.state.pairing.code);
}

const syncAtoB = () => exchangeWithPeer(A, B.id);
const syncBtoA = () => exchangeWithPeer(B, A.id);

let userId: string;

beforeEach(async () => {
  vi.useRealTimers();
  for (const n of [A, B]) {
    clearDb(n.db);
    n.state.pairing = null;
    n.state.seenNonces.clear();
  }
  await pair();
  userId = (await registerUser("mario", "password-lunga", A.db)).id;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("associazione", () => {
  it("hello, associazione con codice: entrambi si conoscono con la stessa chiave", async () => {
    expect(await fetchHello("127.0.0.1", A.port)).toMatchObject({ app: "anistream", deviceId: A.id, name: "fisso" });
    const onA = getPeer(A.db, B.id);
    const onB = getPeer(B.db, A.id);
    expect(onA?.sharedKey).toBe(onB?.sharedKey);
    expect(onA).toMatchObject({ name: "portatile", host: "127.0.0.1", port: B.port });
    expect(onB).toMatchObject({ name: "fisso", host: "127.0.0.1", port: A.port });
    expect(A.state.pairing).toBeNull(); // codice usato una volta sola
  });

  it("codice sbagliato rifiutato; dopo 5 tentativi il codice non vale più", async () => {
    A.state.pairing = { code: "ABCDEFGH", expiresAt: Date.now() + PAIRING_CODE_TTL_MS, attempts: 0 };
    for (let i = 0; i < 5; i++) {
      await expect(pairWithDevice(B, "127.0.0.1", A.port, "ZZZZZZZZ")).rejects.toThrow(/codice errato/);
    }
    await expect(pairWithDevice(B, "127.0.0.1", A.port, "ABCDEFGH")).rejects.toThrow(/nessun codice attivo/);
  });

  it("codice scaduto rifiutato", async () => {
    A.state.pairing = { code: "ABCDEFGH", expiresAt: Date.now() - 1, attempts: 0 };
    await expect(pairWithDevice(B, "127.0.0.1", A.port, "ABCDEFGH")).rejects.toThrow(/nessun codice attivo/);
  });

  it("richieste non firmate, firmate male o ripetute: 401", async () => {
    const url = `http://127.0.0.1:${A.port}/sync/v1/exchange`;
    expect((await fetch(url, { method: "POST", body: "x" })).status).toBe(401);
    const key = getPeer(B.db, A.id)!.sharedKey;
    const body = Buffer.from("non cifrato");
    const s = sign(key, "req", "POST", "/sync/v1/exchange", B.id, body);
    const headers = { [SIG_HEADERS.device]: s.device, [SIG_HEADERS.ts]: s.ts, [SIG_HEADERS.nonce]: s.nonce, [SIG_HEADERS.sig]: s.sig };
    const tampered = await fetch(url, { method: "POST", body: Buffer.from("altro corpo"), headers });
    expect(tampered.status).toBe(401);
    const first = await fetch(url, { method: "POST", body, headers });
    expect(first.status).toBe(400); // firma valida, corpo non decifrabile
    const replay = await fetch(url, { method: "POST", body, headers });
    expect(replay.status).toBe(401);
    expect(await replay.json()).toEqual({ error: "richiesta ripetuta" });
  });

  it("espone solo le API di sync", async () => {
    for (const p of ["/", "/api/proxy", "/settings", "/sync/v1/hello/../../etc"]) {
      expect((await fetch(`http://127.0.0.1:${A.port}${p}`)).status).toBe(404);
    }
  });

  it("associazione rimossa dall'altro lato: errore chiaro, nessun crash", async () => {
    A.db.delete((await import("@/server/db/schema")).syncPeers).run();
    await expect(syncBtoA()).rejects.toThrow(SyncError);
    expect(getPeer(B.db, A.id)?.lastError).toMatch(/associali di nuovo/);
  });
});

describe("una modifica su A compare su B", () => {
  it("account: creato su A, si entra anche su B", async () => {
    expect(await authenticate("mario", "password-lunga", B.db)).toBeNull();
    await syncAtoB();
    expect(await authenticate("Mario", "password-lunga", B.db)).toMatchObject({ id: userId, username: "mario" });
    expect(await authenticate("mario", "sbagliata", B.db)).toBeNull();
  });

  it("watchlist, progresso/continua a guardare/cronologia, notifiche lette, preferenze", async () => {
    const m1 = mediaOn(A, 101);
    const m2 = mediaOn(A, 102);
    setWatchlistState(userId, m1, "watching", A.db);
    setWatchlistState(userId, m2, "planning", A.db);
    saveProgress(userId, m1, 3, 754, A.db);
    savePreferences(userId, { ...DEFAULT_PREFERENCES, preferredQuality: "480", autoplayNext: false }, A.db);
    A.db.insert(notifications)
      .values({ id: notificationIdFor(userId, 101, 3), userId, mediaId: m1, episodeNumber: 3, airingAt: "2026-12-15T10:00:00.000Z", seen: false, ...stamp(A.db, "2026-12-15T10:00:00.000Z") })
      .run();
    markSeen(userId, notificationIdFor(userId, 101, 3), A.db);

    const r = await syncBtoA(); // B chiede: riceve tutto
    expect(r.applied).toBeGreaterThan(0);

    const onB = listWatchlist(userId, undefined, B.db).map((e) => [e.anilistId, e.state, e.title]);
    expect(onB.sort()).toEqual([[101, "watching", "Anime 101"], [102, "planning", "Anime 102"]]);
    const mB = ensureMediaFromSnapshot(SNAP(101), B.db);
    expect(getResumePosition(userId, mB, 3, B.db)).toBe(754);
    expect(listContinueWatching(userId, 12, B.db).map((e) => [e.anilistId, e.episodeNumber])).toEqual([[101, 3]]);
    expect(listHistory(userId, 100, B.db)).toHaveLength(1);
    expect(listNotifications(userId, 100, B.db)).toMatchObject([{ anilistId: 101, episodeNumber: 3, seen: true }]);
    expect(unseenCount(userId, B.db)).toBe(0);
    expect(getPreferences(userId, B.db)).toMatchObject({ preferredQuality: "480", autoplayNext: false });
  });

  it("anche nell'altro verso, e lo scambio di uno porta in pari entrambi", async () => {
    await syncAtoB();
    const mB = mediaOn(B, 200);
    setWatchlistState(userId, mB, "dropped", B.db);
    await syncAtoB(); // è A a iniziare, ma riceve la modifica di B
    expect(getWatchlistState(userId, ensureMediaFromSnapshot(SNAP(200), A.db), A.db)).toBe("dropped");
  });

  it("task 006: episodio visto (80%) e durata arrivano all'altro dispositivo", async () => {
    const m = mediaOn(A, 210);
    saveProgress(userId, m, 1, 90, A.db, 100);
    await syncAtoB();
    const mB = ensureMediaFromSnapshot(SNAP(210), B.db);
    const [row] = listHistory(userId, 100, B.db).filter((h) => h.mediaId === mB);
    const onA = listHistory(userId, 100, A.db).find((h) => h.mediaId === m);
    expect(row).toMatchObject({ episodeNumber: 1, positionSeconds: 90, durationSeconds: 100, watchedAt: onA?.watchedAt });
    expect(row.watchedAt).toMatch(/Z$/);
  });

  it("task 006: dispositivo non aggiornato (stato 'paused', progresso senza i campi nuovi)", async () => {
    const { applyChanges } = await import("@/server/sync/merge");
    const { ExchangeRequestSchema } = await import("@/server/sync/wire");
    await syncAtoB();
    const m = mediaOn(B, 220);
    saveProgress(userId, m, 1, 95, B.db, 100); // su B l'episodio è già visto
    const watchedBefore = listHistory(userId, 100, B.db).find((h) => h.mediaId === m)?.watchedAt;
    const oldSnap = { anilistId: 220, title: "Anime 220", coverUrl: null, episodesCount: 12, status: "RELEASING", seasonYear: 2026 };
    // Messaggio come lo manda la versione di prima del task 006: passa dallo stesso Zod della rete.
    const msg = ExchangeRequestSchema.parse({
      since: 0,
      upTo: 1,
      changes: [
        { table: "watchlist", id: watchlistIdFor(userId, 220), userId, media: oldSnap, state: "paused", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2099-01-01T00:00:00.000Z", deviceId: A.id, deletedAt: null },
        { table: "progress", id: progressIdFor(userId, 220, 1), userId, media: oldSnap, episodeNumber: 1, positionSeconds: 10, updatedAt: "2099-01-01T00:00:00.000Z", deviceId: A.id, deletedAt: null },
      ],
    });
    expect(applyChanges(B.db, msg.changes)).toEqual({ applied: 2, skipped: 0 });
    expect(getWatchlistState(userId, m, B.db)).toBe("watching");
    const after = listHistory(userId, 100, B.db).find((h) => h.mediaId === m);
    // Vince la riga più recente (posizione 10), ma "visto il" e durata restano.
    expect(after).toMatchObject({ positionSeconds: 10, durationSeconds: 100, watchedAt: watchedBefore });
  });

  it("cancellazione = tombstone che arriva all'altro dispositivo", async () => {
    const m = mediaOn(A, 300);
    setWatchlistState(userId, m, "watching", A.db);
    await syncAtoB();
    const mB = ensureMediaFromSnapshot(SNAP(300), B.db);
    expect(getWatchlistState(userId, mB, B.db)).toBe("watching");
    removeFromWatchlist(userId, m, A.db);
    await syncAtoB();
    expect(getWatchlistState(userId, mB, B.db)).toBeNull();
    const row = B.db.select().from(watchlist).get();
    expect(row?.deletedAt).not.toBeNull();
  });

  it("molte modifiche: lo scambio procede a pagine fino a essere in pari", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => mediaOn(A, 1000 + i));
    for (const id of ids) for (let ep = 1; ep <= 40; ep++) saveProgress(userId, id, ep, ep * 10, A.db);
    const r = await syncBtoA();
    expect(r.received).toBeGreaterThanOrEqual(1200);
    expect(B.db.select().from(progress).all()).toHaveLength(1200);
    const again = await syncBtoA();
    expect(again.applied).toBe(0);
  });
});

describe("conflitti", () => {
  const at = (iso: string) => vi.setSystemTime(new Date(iso));

  it("watchlist modificata offline su entrambi: vince l'ultima modifica, su tutti e due", async () => {
    await syncAtoB();
    vi.useFakeTimers({ toFake: ["Date"] });
    const mA = mediaOn(A, 400);
    const mB = mediaOn(B, 400);
    at("2026-12-15T10:00:00.000Z");
    setWatchlistState(userId, mA, "watching", A.db);
    at("2026-12-15T10:05:00.000Z");
    setWatchlistState(userId, mB, "dropped", B.db); // più recente
    at("2026-12-15T10:06:00.000Z");
    await syncAtoB();
    expect(getWatchlistState(userId, mA, A.db)).toBe("dropped");
    expect(getWatchlistState(userId, mB, B.db)).toBe("dropped");
    // Una modifica successiva su A vince di nuovo.
    at("2026-12-15T10:07:00.000Z");
    setWatchlistState(userId, mA, "completed", A.db);
    await syncBtoA();
    expect(getWatchlistState(userId, mB, B.db)).toBe("completed");
  });

  it("progresso: vince il timestamp più recente, anche se arriva per ultimo quello vecchio", async () => {
    await syncAtoB();
    vi.useFakeTimers({ toFake: ["Date"] });
    const mA = mediaOn(A, 500);
    const mB = mediaOn(B, 500);
    at("2026-12-15T20:00:10.000Z");
    saveProgress(userId, mA, 1, 900, A.db); // visto fino a 900 s sul fisso, più tardi
    at("2026-12-15T20:00:00.000Z");
    saveProgress(userId, mB, 1, 120, B.db); // 120 s sul portatile, prima
    at("2026-12-15T20:01:00.000Z");
    await syncBtoA(); // B manda il suo (vecchio) e riceve quello di A
    expect(getResumePosition(userId, mA, 1, A.db)).toBe(900);
    expect(getResumePosition(userId, mB, 1, B.db)).toBe(900);
    const rows = [A, B].map((n) => n.db.select().from(progress).get());
    expect(rows[0]?.id).toBe(progressIdFor(userId, 500, 1));
    expect(rows[0]).toEqual({ ...rows[1], mediaId: rows[0]?.mediaId, rev: rows[0]?.rev });
  });

  it("notifiche create da tutti e due i dispositivi: una sola riga, e 'letta' non torna 'non letta'", async () => {
    await syncAtoB();
    vi.useFakeTimers({ toFake: ["Date"] });
    const airing = "2026-12-15T09:00:00.000Z";
    const insert = (n: Node) =>
      n.db.insert(notifications)
        .values({ id: notificationIdFor(userId, 600, 7), userId, mediaId: mediaOn(n, 600), episodeNumber: 7, airingAt: airing, seen: false, ...stamp(n.db, airing) })
        .onConflictDoNothing()
        .run();
    at("2026-12-15T09:30:00.000Z");
    insert(A);
    markSeen(userId, notificationIdFor(userId, 600, 7), A.db); // letta su A
    at("2026-12-15T11:00:00.000Z");
    insert(B); // il job di B la crea più tardi, prima della sync
    await syncAtoB();
    for (const n of [A, B]) {
      expect(listNotifications(userId, 100, n.db)).toMatchObject([{ episodeNumber: 7, seen: true }]);
    }
  });

  it("riga con id non coerente con la sua chiave: scartata", async () => {
    const { applyChanges } = await import("@/server/sync/merge");
    const res = applyChanges(B.db, [
      {
        table: "watchlist",
        id: "00000000-0000-5000-8000-000000000000",
        userId,
        media: SNAP(1),
        state: "watching",
        createdAt: "2026-12-15T10:00:00.000Z",
        updatedAt: "2026-12-15T10:00:00.000Z",
        deviceId: A.id,
        deletedAt: null,
      },
    ]);
    expect(res).toEqual({ applied: 0, skipped: 1 });
  });
});

describe("offline e ripresa", () => {
  it("dispositivo spento: errore salvato, le modifiche restano e partono quando torna", async () => {
    await syncAtoB();
    B.server.close();
    await new Promise((r) => setTimeout(r, 50));
    setWatchlistState(userId, mediaOn(A, 700), "watching", A.db);
    await expect(syncAtoB()).rejects.toThrow(/non raggiungibile/);
    expect(getPeer(A.db, B.id)?.lastError).toMatch(/non raggiungibile/);
    await new Promise<void>((resolve) => B.server.listen(B.port, "127.0.0.1", resolve));
    await syncAtoB();
    expect(getWatchlistState(userId, ensureMediaFromSnapshot(SNAP(700), B.db), B.db)).toBe("watching");
    expect(getPeer(A.db, B.id)?.lastError).toBeNull();
    expect(getPeer(A.db, B.id)?.lastSyncAt).toMatch(/Z$/);
  });

  it("DB dell'altro dispositivo ricreato: i cursori ripartono da zero", async () => {
    setWatchlistState(userId, mediaOn(A, 800), "watching", A.db);
    await syncBtoA();
    // B perde tutto (come un DB nuovo) ma mantiene l'associazione.
    const peers = listPeers(B.db);
    clearDb(B.db);
    for (const p of peers) B.db.insert((await import("@/server/db/schema")).syncPeers).values({ ...p, pullCursor: 0, pushCursor: 0 }).run();
    await syncAtoB();
    expect(getWatchlistState(userId, ensureMediaFromSnapshot(SNAP(800), B.db), B.db)).toBe("watching");
  });
});

describe("backup JSON", () => {
  it("export/import: stessi dati nell'altro DB, anche in un altro account", async () => {
    const m = mediaOn(A, 900);
    setWatchlistState(userId, m, "planning", A.db);
    saveProgress(userId, m, 2, 33, A.db);
    savePreferences(userId, { ...DEFAULT_PREFERENCES, subtitlesEnabled: false }, A.db);
    const json = JSON.stringify(exportBackup(userId, "mario", A.db));
    const other = (await registerUser("luigi", "password-lunga", B.db)).id;
    const res = importBackup(other, parseBackup(json), B.db);
    expect(res.applied).toBe(3);
    const mB = ensureMediaFromSnapshot(SNAP(900), B.db);
    expect(getWatchlistState(other, mB, B.db)).toBe("planning");
    expect(getResumePosition(other, mB, 2, B.db)).toBe(33);
    expect(getPreferences(other, B.db).subtitlesEnabled).toBe(false);
    expect(importBackup(other, parseBackup(json), B.db).applied).toBe(0);
    expect(() => parseBackup("{}")).toThrow(/non è un backup/);
    expect(() => parseBackup("non json")).toThrow(/non è JSON/);
  });
});
