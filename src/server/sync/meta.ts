import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb, type Db } from "../db/client";
import { localDevice, syncMeta } from "../db/schema";
import { nowIso } from "../time";

/**
 * Identità del dispositivo e contatori locali della sync (SPEC §18).
 * Tutte le funzioni accettano il DB come parametro: i test usano due DB
 * (due "istanze") nello stesso processo.
 */

/** device_id di questa installazione (UUIDv4, creato al primo uso). */
export function localDeviceId(db: Db = getDb()): string {
  const row = db.select({ id: localDevice.id }).from(localDevice).get();
  if (row) return row.id;
  const id = randomUUID();
  db.insert(localDevice).values({ id, createdAt: nowIso() }).onConflictDoNothing().run();
  return db.select({ id: localDevice.id }).from(localDevice).get()?.id ?? id;
}

function bump(db: Db, key: string): number {
  const row = db
    .insert(syncMeta)
    .values({ key, value: 1 })
    .onConflictDoUpdate({ target: syncMeta.key, set: { value: sql`${syncMeta.value} + 1` } })
    .returning({ value: syncMeta.value })
    .get();
  return row.value;
}

function read(db: Db, key: string): number {
  return db.select({ value: syncMeta.value }).from(syncMeta).where(eq(syncMeta.key, key)).get()?.value ?? 0;
}

/** Nuova revisione locale: ogni riga sincronizzata scritta qui (o arrivata dalla rete) ne riceve una. */
export const nextRev = (db: Db = getDb()): number => bump(db, "rev");

/** Ultima revisione assegnata. */
export const currentRev = (db: Db = getDb()): number => read(db, "rev");

/** Contatore delle modifiche arrivate da altri dispositivi: la UI lo usa per aggiornarsi. */
export const bumpRemoteVersion = (db: Db = getDb()): number => bump(db, "remote_version");
export const remoteVersion = (db: Db = getDb()): number => read(db, "remote_version");

/** Colonne di sync per una scrittura locale: ora, questo dispositivo, nuova rev. */
export function stamp(db: Db = getDb(), updatedAt: string = nowIso()) {
  return { updatedAt, deviceId: localDeviceId(db), rev: nextRev(db) };
}
