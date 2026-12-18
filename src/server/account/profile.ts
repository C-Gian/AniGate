import { z } from "zod";
import { getProfile, setNickname } from "../totally/api";
import { cachedRead, invalidateRead } from "../totally/read-cache";
import { callerOf, updateSessionDisplayName, type User } from "./sessions";

/**
 * Profilo (task 013, blocco F): il nick è il `displayName` dell'account
 * To:Tally (`GET/PATCH profile`). L'immagine profilo non passa mai di qui: sta
 * solo nel browser (IndexedDB).
 */
export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, "Il nome visualizzato non può essere vuoto.")
  .max(40, "Il nome visualizzato può avere al massimo 40 caratteri.");

export type Profile = { displayName: string; joinedAt: string | null };

export async function getProfileInfo(user: User): Promise<Profile> {
  const p = await cachedRead(user, "profile", () => getProfile(callerOf(user)));
  return { displayName: p.displayName?.trim() || p.nickname?.trim() || user.displayName, joinedAt: p.createdAtUtc ?? null };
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
  const value = DisplayNameSchema.parse(name);
  await setNickname(callerOf(user), value);
  updateSessionDisplayName(user.sessionId, value);
  invalidateRead(user, "profile");
}
