import { z } from "zod";
import type { Db } from "../db/client";
import { getUserSetting, setUserSetting } from "../user-settings";

/**
 * Profilo (task 006). Il "nick" è un nome visualizzato sincronizzato in
 * `user_settings`; il nome utente del login non cambia (da lui dipende l'id
 * dell'account, SPEC §18.4). L'immagine profilo non passa mai di qui: sta solo
 * nel browser (IndexedDB).
 */
export const DISPLAY_NAME_KEY = "profile.displayName";

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, "Il nome visualizzato non può essere vuoto.")
  .max(40, "Il nome visualizzato può avere al massimo 40 caratteri.");

/** Nome visualizzato; se non impostato, il nome utente. */
export function getDisplayName(userId: string, username: string, db?: Db): string {
  const parsed = DisplayNameSchema.safeParse(getUserSetting(userId, DISPLAY_NAME_KEY, db));
  return parsed.success ? parsed.data : username;
}

export function setDisplayName(userId: string, name: string, db?: Db): boolean {
  return setUserSetting(userId, DISPLAY_NAME_KEY, DisplayNameSchema.parse(name), db);
}
