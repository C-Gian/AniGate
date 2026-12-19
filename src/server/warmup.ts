import { logProblem, problemContext } from "./log";
import { getGenres, getHomeLists, getSchedule, getTags, scheduleStart } from "./anilist/api";

type WarmupHolder = { __anigateWarmup?: Promise<void>; __anigateHomeWarm?: { done: boolean; ready: Promise<void> } };

const holder = () => globalThis as typeof globalThis & WarmupHolder;

/**
 * Warm-up della cache all'avvio (task 008): liste della home (una richiesta),
 * schedule, poi generi e tag della ricerca. Passa dalla stessa cache e dalla
 * stessa coda AniList delle pagine: se una pagina chiede lo stesso dato nel
 * frattempo, aspetta la stessa richiesta. Con un dato in cache (anche scaduto)
 * le pagine non aspettano. Errori solo loggati.
 */
export async function warmUpCache(now = new Date(), onHomeReady: () => void = () => undefined): Promise<void> {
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
      logProblem("anilist", "Warm-up non riuscito", { operation: name, ...problemContext(error) });
    }
    if (name === "home") onHomeReady();
  }
}

/** Avvia il warm-up una sola volta per processo (guardia su globalThis contro l'HMR). */
export function startWarmup(): void {
  const h = holder();
  if (h.__anigateWarmup) return;
  let markReady = () => undefined as void;
  const ready = new Promise<void>((resolve) => {
    markReady = resolve;
  });
  const state = { done: false, ready };
  h.__anigateHomeWarm = state;
  h.__anigateWarmup = warmUpCache(new Date(), () => {
    state.done = true;
    markReady();
  });
}

/**
 * Task 010: liste della home non ancora arrivate dal warm-up (primo avvio a
 * cache vuota: con un dato in cache, anche scaduto, il passo "home" finisce
 * subito). Promessa da aspettare, o null se non c'è nulla da aspettare.
 */
export function homeWarmup(): Promise<void> | null {
  const state = holder().__anigateHomeWarm;
  return state && !state.done ? state.ready : null;
}
