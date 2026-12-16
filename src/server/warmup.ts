import { getGenres, getHomeLists, getSchedule, getTags, scheduleStart } from "./anilist/api";

type WarmupHolder = { __anistreamWarmup?: Promise<void> };

/**
 * Warm-up della cache all'avvio (task 008): liste della home (una richiesta),
 * schedule, poi generi e tag della ricerca. Passa dalla stessa cache e dalla
 * stessa coda AniList delle pagine: se una pagina chiede lo stesso dato nel
 * frattempo, aspetta la stessa richiesta. Con un dato in cache (anche scaduto)
 * le pagine non aspettano. Errori solo loggati.
 */
export async function warmUpCache(now = new Date()): Promise<void> {
  const steps: [string, () => Promise<unknown>][] = [
    ["home", () => getHomeLists(undefined, now.getTime())],
    ["schedule", () => getSchedule(scheduleStart(now).getTime(), 7)],
    ["generi", () => getGenres()],
    ["tag", () => getTags()],
  ];
  for (const [name, step] of steps) {
    try {
      await step();
    } catch (error) {
      console.warn(`[warm-up ${name}] ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** Avvia il warm-up una sola volta per processo (guardia su globalThis contro l'HMR). */
export function startWarmup(): void {
  const holder = globalThis as typeof globalThis & WarmupHolder;
  holder.__anistreamWarmup ??= warmUpCache();
}
