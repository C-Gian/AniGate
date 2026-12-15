import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { syncPeers } from "../db/schema";
import { nowIso } from "../time";

/** Dispositivi associati (tabella locale `sync_peers`, mai sincronizzata). */
export type Peer = typeof syncPeers.$inferSelect;

export const listPeers = (db: Db): Peer[] => db.select().from(syncPeers).all();

export const getPeer = (db: Db, deviceId: string): Peer | undefined =>
  db.select().from(syncPeers).where(eq(syncPeers.deviceId, deviceId)).get();

/** Nuova associazione (o rinnovo): chiave nuova e cursori azzerati. */
export function savePairedPeer(
  db: Db,
  p: { deviceId: string; name: string; host: string; port: number; sharedKey: string },
): void {
  const values = { ...p, pairedAt: nowIso(), lastError: null, pullCursor: 0, pushCursor: 0 };
  db.insert(syncPeers).values(values).onConflictDoUpdate({ target: syncPeers.deviceId, set: values }).run();
}

export function removePeer(db: Db, deviceId: string): void {
  db.delete(syncPeers).where(eq(syncPeers.deviceId, deviceId)).run();
}

/** Indirizzo aggiornato (mDNS o richiesta arrivata dal dispositivo). */
export function updatePeerAddress(db: Db, deviceId: string, host: string, port?: number): void {
  db.update(syncPeers)
    .set(port ? { host, port } : { host })
    .where(eq(syncPeers.deviceId, deviceId))
    .run();
}

export function updatePeerName(db: Db, deviceId: string, name: string): void {
  db.update(syncPeers).set({ name }).where(eq(syncPeers.deviceId, deviceId)).run();
}

/** Cursori dopo uno scambio riuscito: non tornano mai indietro (salvo `resetPull`). */
export function recordSyncSuccess(db: Db, deviceId: string, c: { pull?: number; push?: number }): void {
  const now = nowIso();
  db.update(syncPeers)
    .set({
      lastSyncAt: now,
      lastAttemptAt: now,
      lastError: null,
      ...(c.pull !== undefined ? { pullCursor: sql`max(${syncPeers.pullCursor}, ${c.pull})` } : {}),
      ...(c.push !== undefined ? { pushCursor: sql`max(${syncPeers.pushCursor}, ${c.push})` } : {}),
    })
    .where(eq(syncPeers.deviceId, deviceId))
    .run();
}

export function recordSyncFailure(db: Db, deviceId: string, error: string): void {
  db.update(syncPeers)
    .set({ lastAttemptAt: nowIso(), lastError: error.slice(0, 300) })
    .where(eq(syncPeers.deviceId, deviceId))
    .run();
}

/** L'altro dispositivo ha ricominciato da zero (DB nuovo): si riparte dal suo inizio. */
export function resetCursors(db: Db, deviceId: string, which: { pull?: boolean; push?: boolean }): void {
  db.update(syncPeers)
    .set({ ...(which.pull ? { pullCursor: 0 } : {}), ...(which.push ? { pushCursor: 0 } : {}) })
    .where(eq(syncPeers.deviceId, deviceId))
    .run();
}
