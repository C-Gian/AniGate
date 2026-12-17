import { and, eq, isNull, like } from "drizzle-orm";
import { getDb, type Db } from "./db/client";
import { userSettings } from "./db/schema";
import { nowIso } from "./time";
import { setUserSetting } from "./user-settings";

/**
 * "Continua a guardare": titoli tolti con la X (task 009). Per ogni titolo una
 * chiave `continueHidden.<anilistId>` in `user_settings` con l'ora (ISO UTC)
 * in cui è stato tolto: si sincronizza come le altre impostazioni (riga per
 * chiave, vince la modifica più recente). Toglie il titolo solo da qui:
 * watchlist, cronologia, progresso ed episodi visti restano com'erano.
 * Un progresso salvato dopo quell'ora (l'utente riguarda un episodio) lo fa
 * ricomparire. L'id AniList, a differenza di quello locale, è uguale su tutti
 * i dispositivi.
 */
export const CONTINUE_HIDDEN_PREFIX = "continueHidden.";

export const continueHiddenKey = (anilistId: number) => `${CONTINUE_HIDDEN_PREFIX}${anilistId}`;

export function hideFromContinueWatching(userId: string, anilistId: number, db: Db = getDb(), at: string = nowIso()): void {
  setUserSetting(userId, continueHiddenKey(anilistId), at, db);
}

/** Titoli tolti, per id AniList, con l'ora in cui sono stati tolti. */
export function continueHidden(userId: string, db: Db = getDb()): Map<number, string> {
  const rows = db
    .select({ key: userSettings.key, value: userSettings.value })
    .from(userSettings)
    .where(and(eq(userSettings.userId, userId), like(userSettings.key, `${CONTINUE_HIDDEN_PREFIX}%`), isNull(userSettings.deletedAt)))
    .all();
  const out = new Map<number, string>();
  for (const r of rows) {
    const id = Number(r.key.slice(CONTINUE_HIDDEN_PREFIX.length));
    let at: unknown;
    try {
      at = JSON.parse(r.value);
    } catch {
      continue;
    }
    if (Number.isInteger(id) && typeof at === "string") out.set(id, at);
  }
  return out;
}

/** Il titolo resta fuori finché l'ultimo progresso non è più recente dell'ora in cui è stato tolto. */
export function isHiddenFromContinue(hidden: Map<number, string>, anilistId: number, lastProgressAt: string): boolean {
  const at = hidden.get(anilistId);
  return at !== undefined && lastProgressAt <= at;
}
