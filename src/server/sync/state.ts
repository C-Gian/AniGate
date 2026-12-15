import os from "node:os";
import { getDb, type Db } from "../db/client";
import { getSyncEnv } from "../env";

/**
 * Stato in memoria del servizio di sync, condiviso via `globalThis` tra il
 * bundle di instrumentation.ts (server di sync, timer, mDNS) e quello delle
 * route/server action (Impostazioni).
 */
export type DiscoveredDevice = { deviceId: string; name: string; host: string; port: number; lastSeenAt: string };

export type PairingCode = { code: string; expiresAt: number; attempts: number };

export type SyncState = {
  deviceName: string;
  port: number;
  server: { status: "stopped" | "listening" | "error"; error?: string };
  mdns: { status: "off" | "on" | "error"; error?: string };
  pairing: PairingCode | null;
  discovered: Map<string, DiscoveredDevice>;
  /** Scambi in corso, uno per dispositivo, e al più uno in coda. */
  running: Map<string, Promise<void>>;
  queued: Map<string, Promise<void>>;
  /** Nonce già visti (anti-replay), con scadenza in ms. */
  seenNonces: Map<string, number>;
};

/** Contesto di un'istanza: DB + stato. In produzione uno solo; i test ne creano due. */
export type SyncContext = { db: Db; state: SyncState };

export function newSyncState(deviceName: string, port: number): SyncState {
  return {
    deviceName,
    port,
    server: { status: "stopped" },
    mdns: { status: "off" },
    pairing: null,
    discovered: new Map(),
    running: new Map(),
    queued: new Map(),
    seenNonces: new Map(),
  };
}

type Holder = { __anistreamSyncState?: SyncState };

/** Nome mostrato agli altri dispositivi: SYNC_DEVICE_NAME o il nome del computer. */
function defaultDeviceName(env: { deviceName?: string }): string {
  return (env.deviceName ?? os.hostname()).slice(0, 64) || "AniStream";
}

export function getSyncState(): SyncState {
  const holder = globalThis as typeof globalThis & Holder;
  if (!holder.__anistreamSyncState) {
    const env = getSyncEnv();
    holder.__anistreamSyncState = newSyncState(defaultDeviceName(env), env.port);
  }
  return holder.__anistreamSyncState;
}

export function defaultSyncContext(): SyncContext {
  return { db: getDb(), state: getSyncState() };
}
