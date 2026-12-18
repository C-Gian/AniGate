import { callerOf, type User } from "./account/sessions";
import { getWatchTime } from "./totally/api";
import { pendingWatchSeconds, queueWatchSeconds } from "./totally/outbox";
import { cachedRead } from "./totally/read-cache";

/**
 * Tempo di riproduzione reale per giorno (task 011, activity calendar a
 * minuti). Il player conta solo il tempo in cui il video va e lo manda con il
 * salvataggio della posizione. Task 013 (contratto §3): i secondi si
 * accumulano nella coda di uscita e partono verso To:Tally con
 * `POST watch-time` ogni 30 s (e all'uscita), ognuno col suo `eventId`.
 * Giorno = giorno locale del PC.
 */

/** Secondi accettati in un solo salvataggio (il player salva ogni 5 s). */
export const MAX_WATCH_SECONDS_PER_SAVE = 3_600;

/** Aggiunge secondi di riproduzione al giorno indicato (YYYY-MM-DD, ora locale). */
export function addWatchSeconds(user: User, day: string, seconds: number): void {
  const add = Math.min(MAX_WATCH_SECONDS_PER_SAVE, Math.max(0, Math.round(seconds)));
  if (add > 0) queueWatchSeconds(user, day, add);
}

/** Massimo intervallo di una lettura (contratto §3). */
const MAX_RANGE_DAYS = 400;

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Secondi guardati per giorno (YYYY-MM-DD) tra `from` e `to` compresi: To:Tally più quelli ancora in coda. */
export async function watchSecondsByDay(user: User, from: string, to: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let start = from; start <= to; start = addDays(start, MAX_RANGE_DAYS)) {
    const end = addDays(start, MAX_RANGE_DAYS - 1) < to ? addDays(start, MAX_RANGE_DAYS - 1) : to;
    const items = await cachedRead(user, `watch-time:${start}:${end}`, () => getWatchTime(callerOf(user), start, end));
    for (const i of items) out.set(i.day, (out.get(i.day) ?? 0) + i.seconds);
  }
  for (const [day, seconds] of pendingWatchSeconds(user.id)) {
    if (day >= from && day <= to) out.set(day, (out.get(day) ?? 0) + seconds);
  }
  return out;
}
