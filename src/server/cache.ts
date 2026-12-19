import { eq, lt, sql } from "drizzle-orm";
import { getDb } from "./db/client";
import { kvCache } from "./db/schema";
import { isoIn, nowIso } from "./time";

/**
 * Cache chiave/valore in `kv_cache` (SPEC §8). Ogni entry ha sempre una
 * scadenza; le entry scadute non vengono mai restituite.
 */
export function kvGet<T>(key: string): T | undefined {
  const row = getDb().select().from(kvCache).where(eq(kvCache.key, key)).get();
  if (!row) return undefined;
  if (row.expiresAt <= nowIso()) {
    getDb().delete(kvCache).where(eq(kvCache.key, key)).run();
    return undefined;
  }
  try {
    return JSON.parse(row.value) as T;
  } catch {
    getDb().delete(kvCache).where(eq(kvCache.key, key)).run();
    return undefined;
  }
}

export function kvSet(key: string, value: unknown, ttlMs: number): void {
  if (!(ttlMs > 0)) throw new Error("kv_cache: TTL obbligatorio e positivo");
  const row = { key, value: JSON.stringify(value), expiresAt: isoIn(ttlMs) };
  getDb()
    .insert(kvCache)
    .values(row)
    .onConflictDoUpdate({ target: kvCache.key, set: { value: row.value, expiresAt: row.expiresAt } })
    .run();
}

export function kvDelete(key: string): void {
  getDb().delete(kvCache).where(eq(kvCache.key, key)).run();
}

// GLOB con prefisso letterale sfrutta l'indice della chiave primaria.
// Per prefissi con metacaratteri manteniamo il confronto esatto.
function hasPrefix(prefix: string) {
  return prefix.includes("*") || prefix.includes("?") || prefix.includes("[")
    ? sql`substr(${kvCache.key}, 1, ${prefix.length}) = ${prefix}`
    : sql`${kvCache.key} GLOB ${prefix + "*"}`;
}

export function kvDeletePrefix(prefix: string): number {
  return getDb()
    .delete(kvCache)
    .where(hasPrefix(prefix))
    .run().changes;
}

/** Entry valide (non scadute) con un prefisso: chiave e valore letto dal JSON. Solo letture locali. */
export function kvEntries<T>(prefix: string): { key: string; value: T }[] {
  const now = nowIso();
  const out: { key: string; value: T }[] = [];
  for (const row of getDb().select().from(kvCache).where(hasPrefix(prefix)).all()) {
    if (row.expiresAt <= now) continue;
    try {
      out.push({ key: row.key, value: JSON.parse(row.value) as T });
    } catch {
      // valore illeggibile: lo ignora (kvGet lo cancellerà alla prossima lettura)
    }
  }
  return out;
}

/** Svuota tutta la cache. Restituisce quante entry sono state rimosse. */
export function kvClear(): number {
  return getDb().delete(kvCache).run().changes;
}

export function kvPurgeExpired(): number {
  return getDb().delete(kvCache).where(lt(kvCache.expiresAt, nowIso())).run().changes;
}
