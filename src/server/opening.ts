import { z } from "zod";
import type { User } from "./account/sessions";
import { getUserSetting, setUserSetting } from "./user-settings";

/**
 * "Auto skip" (task 006). AniList non dà i tempi dell'opening: per un anime si
 * ricorda il secondo in cui inizia (`openingAt.<anilistId>`); con Auto skip
 * attivo il player salta da solo gli 85 s da quel punto. Task 013: la chiave
 * sta nelle impostazioni AniGate su To:Tally.
 */
export const OPENING_SKIP_SECONDS = 85;

const key = (anilistId: number) => `openingAt.${anilistId}`;
const Seconds = z.number().int().min(0).max(36_000);

export async function getOpeningAt(user: User, anilistId: number): Promise<number | null> {
  const parsed = Seconds.safeParse(await getUserSetting(user, key(anilistId)));
  return parsed.success ? parsed.data : null;
}

export async function setOpeningAt(user: User, anilistId: number, seconds: number): Promise<boolean> {
  return setUserSetting(user, key(anilistId), Seconds.parse(Math.floor(seconds)));
}
