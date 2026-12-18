import { z } from "zod";
import { getProfile, setNickname } from "../totally/api";
import { cachedRead, invalidateRead } from "../totally/read-cache";
import { callerOf, updateSessionDisplayName, type User } from "./sessions";

/**
 * Profilo (task 013, blocco F): il nick è il `nickname` dell'account
 * To:Tally (`GET profile`, `PATCH profile/nickname`). Stesse regole di
 * To:Tally: 3-30 caratteri tra lettere, numeri, spazi, punti, trattini e
 * underscore (altrimenti 400); 409 = già in uso. L'immagine profilo non passa
 * mai di qui: sta solo nel browser (IndexedDB).
 */
export const NICKNAME_INVALID = "Il nickname deve avere da 3 a 30 caratteri: lettere, numeri, spazi, punti, trattini e underscore.";
export const NicknameSchema = z
  .string()
  .trim()
  .min(3, NICKNAME_INVALID)
  .max(30, NICKNAME_INVALID)
  .regex(/^[\p{L}\p{N} ._-]+$/u, NICKNAME_INVALID);

export type Profile = { displayName: string; joinedAt: string | null };

export async function getProfileInfo(user: User): Promise<Profile> {
  const p = await cachedRead(user, "profile", () => getProfile(callerOf(user)));
  return { displayName: p.nickname?.trim() || p.displayName?.trim() || user.displayName, joinedAt: p.createdAtUtc ?? null };
}

/** Nome visualizzato; senza risposta da To:Tally quello salvato con la sessione. */
export async function getDisplayName(user: User): Promise<string> {
  try {
    return (await getProfileInfo(user)).displayName;
  } catch {
    return user.displayName;
  }
}

export async function setDisplayName(user: User, name: string): Promise<void> {
  const value = NicknameSchema.parse(name);
  // La risposta 200 è il profilo aggiornato: vale il suo `nickname`.
  const saved = (await setNickname(callerOf(user), value))?.nickname?.trim() || value;
  updateSessionDisplayName(user.sessionId, saved);
  invalidateRead(user, "profile");
}
