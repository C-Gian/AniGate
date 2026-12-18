import { z } from "zod";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n";
import type { User } from "./account/sessions";
import { getUserSettings, setUserSetting } from "./user-settings";

/**
 * Preferenze dell'utente nelle impostazioni AniGate su To:Tally (task 013,
 * contratto §2): una chiave per preferenza, valore JSON validato da Zod (un
 * valore non valido torna al default). Task 013: niente più opzioni
 * "notifiche per lista" (le notifiche si gestiscono nell'app To:Tally).
 */
export const QUALITY_OPTIONS = ["auto", "1080", "720", "480", "360", "240"] as const;

export const PreferencesSchema = z.object({
  /** Lingua dell'interfaccia (task 009): inglese di default. */
  language: z.enum(LOCALES),
  /** Qualità preferita del player: "auto" o altezza massima in pixel. */
  preferredQuality: z.enum(QUALITY_OPTIONS),
  /** "Auto next": a fine episodio passa da solo al successivo. */
  autoplayNext: z.boolean(),
  /** Sottotitoli attivi all'avvio (se lo stream li ha). */
  subtitlesEnabled: z.boolean(),
  /** "Auto play": la riproduzione parte da sola all'apertura dell'episodio (task 006). */
  autoplay: z.boolean(),
  /** "Auto skip": salta da solo l'opening dove è già stata saltata a mano (task 006). */
  autoSkip: z.boolean(),
});

export type Preferences = z.infer<typeof PreferencesSchema>;
export type PreferenceKey = keyof Preferences;

export const DEFAULT_PREFERENCES: Preferences = {
  language: DEFAULT_LOCALE,
  preferredQuality: "auto",
  autoplayNext: true,
  subtitlesEnabled: true,
  autoplay: true,
  autoSkip: false,
};

export const PREFERENCE_KEYS = Object.keys(DEFAULT_PREFERENCES) as PreferenceKey[];

export function isPreferenceKey(key: string): key is PreferenceKey {
  return (PREFERENCE_KEYS as string[]).includes(key);
}

function parseValue<K extends PreferenceKey>(key: K, raw: unknown): Preferences[K] {
  const parsed = PreferencesSchema.shape[key].safeParse(raw);
  return parsed.success ? (parsed.data as Preferences[K]) : DEFAULT_PREFERENCES[key];
}

export async function getPreferences(user: User): Promise<Preferences> {
  const settings = await getUserSettings(user);
  const out: Preferences = { ...DEFAULT_PREFERENCES };
  for (const key of PREFERENCE_KEYS) {
    if (settings.has(key)) Object.assign(out, { [key]: parseValue(key, settings.get(key)) });
  }
  return out;
}

/** Salva solo le chiavi cambiate (una scrittura su To:Tally per chiave). */
export async function savePreferences(user: User, next: Preferences): Promise<number> {
  const valid = PreferencesSchema.parse(next);
  const current = await getPreferences(user);
  let changed = 0;
  for (const key of PREFERENCE_KEYS) {
    if (valid[key] === current[key]) continue;
    if (await setUserSetting(user, key, valid[key])) changed++;
  }
  return changed;
}

/** Cambia una sola preferenza (toggle del player). */
export async function setPreference<K extends PreferenceKey>(user: User, key: K, value: Preferences[K]): Promise<number> {
  return savePreferences(user, { ...(await getPreferences(user)), [key]: value });
}
