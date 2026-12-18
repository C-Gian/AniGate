import type { User } from "./account/sessions";
import { nowIso } from "./time";
import { getUserSettings, setUserSetting } from "./user-settings";

/**
 * "Continua a guardare": titoli tolti con la X (task 009). Per ogni titolo una
 * chiave `continueHidden.<anilistId>` con l'ora (ISO UTC) in cui è stato tolto;
 * task 013: nelle impostazioni AniGate su To:Tally. Toglie il titolo solo da
 * qui: watchlist, posizioni ed episodi visti restano. Una posizione salvata
 * dopo quell'ora (l'utente riguarda un episodio) lo fa ricomparire.
 */
export const CONTINUE_HIDDEN_PREFIX = "continueHidden.";

export const continueHiddenKey = (anilistId: number) => `${CONTINUE_HIDDEN_PREFIX}${anilistId}`;

export async function hideFromContinueWatching(user: User, anilistId: number, at: string = nowIso()): Promise<void> {
  await setUserSetting(user, continueHiddenKey(anilistId), at);
}

/** Titoli tolti, per id AniList, con l'ora in cui sono stati tolti. */
export async function continueHidden(user: User): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  for (const [key, value] of await getUserSettings(user)) {
    if (!key.startsWith(CONTINUE_HIDDEN_PREFIX)) continue;
    const id = Number(key.slice(CONTINUE_HIDDEN_PREFIX.length));
    if (Number.isInteger(id) && typeof value === "string") out.set(id, value);
  }
  return out;
}

/** Il titolo resta fuori finché l'ultima posizione non è più recente dell'ora in cui è stato tolto. */
export function isHiddenFromContinue(hidden: Map<number, string>, anilistId: number, lastProgressAt: string): boolean {
  const at = hidden.get(anilistId);
  return at !== undefined && lastProgressAt <= at;
}
