import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "./db/client";
import { userSettings } from "./db/schema";
import { settingIdFor } from "./ids";
import { stamp } from "./sync/meta";
import { notifyLocalChange } from "./sync/signal";
import { nowIso } from "./time";

/**
 * Preferenze per account in `user_settings` (SPEC §18), sincronizzate tra i
 * dispositivi. Ogni chiave è una riga (id UUIDv5 di utente + chiave), con
 * valore JSON validato da Zod: un valore non valido torna al default.
 */
export const QUALITY_OPTIONS = ["auto", "1080", "720", "480", "360", "240"] as const;

export const PreferencesSchema = z.object({
  /** Qualità preferita del player: "auto" o altezza massima in pixel. */
  preferredQuality: z.enum(QUALITY_OPTIONS),
  /** A fine episodio passa da solo al successivo. */
  autoplayNext: z.boolean(),
  /** Sottotitoli attivi all'avvio (se lo stream li ha). */
  subtitlesEnabled: z.boolean(),
});

export type Preferences = z.infer<typeof PreferencesSchema>;
export type PreferenceKey = keyof Preferences;

export const DEFAULT_PREFERENCES: Preferences = {
  preferredQuality: "auto",
  autoplayNext: true,
  subtitlesEnabled: true,
};

export const PREFERENCE_KEYS = Object.keys(DEFAULT_PREFERENCES) as PreferenceKey[];

export function isPreferenceKey(key: string): key is PreferenceKey {
  return (PREFERENCE_KEYS as string[]).includes(key);
}

function parseValue<K extends PreferenceKey>(key: K, raw: string): Preferences[K] {
  try {
    const parsed = PreferencesSchema.shape[key].safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as Preferences[K]) : DEFAULT_PREFERENCES[key];
  } catch {
    return DEFAULT_PREFERENCES[key];
  }
}

export function getPreferences(userId: string, db: Db = getDb()): Preferences {
  const rows = db
    .select({ key: userSettings.key, value: userSettings.value })
    .from(userSettings)
    .where(and(eq(userSettings.userId, userId), isNull(userSettings.deletedAt)))
    .all();
  const out: Preferences = { ...DEFAULT_PREFERENCES };
  for (const r of rows) {
    if (isPreferenceKey(r.key)) Object.assign(out, { [r.key]: parseValue(r.key, r.value) });
  }
  return out;
}

/** Salva solo le chiavi cambiate (ognuna diventa una modifica da sincronizzare). */
export function savePreferences(userId: string, next: Preferences, db: Db = getDb()): number {
  const valid = PreferencesSchema.parse(next);
  const current = getPreferences(userId, db);
  const now = nowIso();
  let changed = 0;
  db.transaction(() => {
    for (const key of PREFERENCE_KEYS) {
      if (valid[key] === current[key]) continue;
      const value = JSON.stringify(valid[key]);
      db.insert(userSettings)
        .values({ id: settingIdFor(userId, key), userId, key, value, ...stamp(db, now) })
        .onConflictDoUpdate({ target: userSettings.id, set: { value, deletedAt: null, ...stamp(db, now) } })
        .run();
      changed++;
    }
  });
  if (changed > 0) notifyLocalChange();
  return changed;
}
