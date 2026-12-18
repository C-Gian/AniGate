import { callerOf, type User } from "./account/sessions";
import { deleteAnigateSetting, getAnigateSettings, putAnigateSetting } from "./totally/api";
import { isTransient, type Caller } from "./totally/client";
import { enqueue } from "./totally/outbox";
import { cachedRead, peekRead, putRead } from "./totally/read-cache";

/**
 * Impostazioni dell'utente su To:Tally (task 013, blocco F; contratto §2):
 * preferenze, `openingAt.<anilistId>`, `continueHidden.<anilistId>`. Una
 * chiave per voce, valore JSON in testo. Letture in cache breve (30 s); una
 * scrittura aggiorna subito la cache e, se To:Tally non risponde, va in coda.
 */

const KEY = "settings";
type Raw = Record<string, string>;

async function rawSettings(user: User): Promise<Raw> {
  return cachedRead(user, KEY, async () => Object.fromEntries((await getAnigateSettings(callerOf(user))).map((i) => [i.key, i.value])));
}

function parse(raw: string | undefined): unknown {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Tutte le impostazioni (valori già letti dal JSON). */
export async function getUserSettings(user: User): Promise<Map<string, unknown>> {
  return new Map(Object.entries(await rawSettings(user)).map(([k, v]) => [k, parse(v)]));
}

export async function getUserSetting(user: User, key: string): Promise<unknown> {
  return parse((await rawSettings(user))[key]);
}

/** Scrittura su To:Tally (`null` = cancella). Usata anche dalla coda di uscita. */
export async function writeSetting(caller: Caller, key: string, value: string | null): Promise<void> {
  if (value === null) await deleteAnigateSetting(caller, key);
  else await putAnigateSetting(caller, key, value);
}

/** Scrive (o con `undefined` cancella) un valore; nessuna scrittura se non cambia. */
export async function setUserSetting(user: User, key: string, value: unknown): Promise<boolean> {
  const current = await rawSettings(user);
  const next = value === undefined ? null : JSON.stringify(value);
  if ((current[key] ?? null) === next) return false;
  const updated = { ...(peekRead<Raw>(user, KEY) ?? current) };
  if (next === null) delete updated[key];
  else updated[key] = next;
  putRead(user, KEY, updated);
  try {
    await writeSetting(callerOf(user), key, next);
  } catch (error) {
    if (!isTransient(error)) throw error;
    enqueue(user, "setting", { key, value: next }, error);
  }
  return true;
}
