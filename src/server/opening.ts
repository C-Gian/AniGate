import { z } from "zod";
import type { Db } from "./db/client";
import { getUserSetting, setUserSetting } from "./user-settings";

/**
 * "Auto skip" (task 006). AniList non dà i tempi dell'opening: quando
 * l'utente preme "Salta 85 s" si salva, per quell'anime, il secondo in cui
 * l'ha fatto; con Auto skip attivo, negli altri episodi il player salta da solo
 * gli 85 s a partire da quel punto. Sincronizzato in `user_settings`.
 */
export const OPENING_SKIP_SECONDS = 85;

const key = (anilistId: number) => `openingAt.${anilistId}`;
const Seconds = z.number().int().min(0).max(36_000);

export function getOpeningAt(userId: string, anilistId: number, db?: Db): number | null {
  const parsed = Seconds.safeParse(getUserSetting(userId, key(anilistId), db));
  return parsed.success ? parsed.data : null;
}

export function setOpeningAt(userId: string, anilistId: number, seconds: number, db?: Db): boolean {
  return setUserSetting(userId, key(anilistId), Seconds.parse(Math.floor(seconds)), db);
}
