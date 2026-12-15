import { and, eq, isNull } from "drizzle-orm";
import { getDb, type Db } from "./db/client";
import { userSettings } from "./db/schema";
import { settingIdFor } from "./ids";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
import { nowIso } from "./time";

/**
 * Valori per account in `user_settings` oltre alle preferenze (task 006):
 * nome visualizzato, punto dell'opening per anime. Sincronizzati come le
 * preferenze (una riga per chiave, id UUIDv5 di utente + chiave). Il valore è JSON.
 */

export function getUserSetting(userId: string, key: string, db: Db = getDb()): unknown {
  const row = db
    .select({ value: userSettings.value })
    .from(userSettings)
    .where(and(eq(userSettings.userId, userId), eq(userSettings.key, key), isNull(userSettings.deletedAt)))
    .get();
  if (!row) return undefined;
  try {
    return JSON.parse(row.value);
  } catch {
    return undefined;
  }
}

/** Scrive (o con `undefined` cancella con tombstone) un valore; nessuna scrittura se non cambia. */
export function setUserSetting(userId: string, key: string, value: unknown, db: Db = getDb()): boolean {
  const current = getUserSetting(userId, key, db);
  if (JSON.stringify(current) === JSON.stringify(value)) return false;
  const now = nowIso();
  if (value === undefined) {
    db.update(userSettings)
      .set({ deletedAt: now, ...stamp(db, now) })
      .where(and(eq(userSettings.userId, userId), eq(userSettings.key, key)))
      .run();
  } else {
    const json = JSON.stringify(value);
    db.insert(userSettings)
      .values({ id: settingIdFor(userId, key), userId, key, value: json, ...stamp(db, now) })
      .onConflictDoUpdate({ target: userSettings.id, set: { value: json, deletedAt: null, ...stamp(db, now) } })
      .run();
  }
  notifyLocalChange();
  return true;
}

