import { and, eq, isNull, like } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "./db/client";
import { userSettings } from "./db/schema";
import { getUserSetting, setUserSetting } from "./user-settings";

/**
 * Tempo di riproduzione reale per giorno (task 011, activity calendar a
 * minuti). Il player conta solo il tempo in cui il video va (niente pausa né
 * salti con la barra) e lo manda con il salvataggio del progresso; qui si
 * somma in `user_settings` con la chiave `watchMinutes.<YYYY-MM-DD>` (giorno
 * locale del PC) e valore `{ "seconds": n }`. Si sincronizza come le altre
 * impostazioni: riga per chiave, vince la modifica più recente (lo stesso
 * giorno guardato su due PC tiene il valore dell'ultimo che ha salvato).
 */
export const WATCH_MINUTES_PREFIX = "watchMinutes.";

/** Secondi accettati in un solo salvataggio (il player salva ogni 5 s). */
export const MAX_WATCH_SECONDS_PER_SAVE = 3_600;

export const watchMinutesKey = (day: string) => `${WATCH_MINUTES_PREFIX}${day}`;

const ValueSchema = z.object({ seconds: z.number().int().min(0) });

/** Aggiunge secondi di riproduzione al giorno indicato (YYYY-MM-DD, ora locale). */
export function addWatchSeconds(userId: string, day: string, seconds: number, db: Db = getDb()): void {
  const add = Math.min(MAX_WATCH_SECONDS_PER_SAVE, Math.max(0, Math.round(seconds)));
  if (add === 0) return;
  const key = watchMinutesKey(day);
  const current = ValueSchema.safeParse(getUserSetting(userId, key, db));
  setUserSetting(userId, key, { seconds: (current.success ? current.data.seconds : 0) + add }, db);
}

/** Secondi guardati per giorno (YYYY-MM-DD) registrati dal player. */
export function watchSecondsByDay(userId: string, db: Db = getDb()): Map<string, number> {
  const rows = db
    .select({ key: userSettings.key, value: userSettings.value })
    .from(userSettings)
    .where(and(eq(userSettings.userId, userId), like(userSettings.key, `${WATCH_MINUTES_PREFIX}%`), isNull(userSettings.deletedAt)))
    .all();
  const out = new Map<string, number>();
  for (const r of rows) {
    const day = r.key.slice(WATCH_MINUTES_PREFIX.length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    let value: unknown;
    try {
      value = JSON.parse(r.value);
    } catch {
      continue;
    }
    const parsed = ValueSchema.safeParse(value);
    if (parsed.success) out.set(day, parsed.data.seconds);
  }
  return out;
}
