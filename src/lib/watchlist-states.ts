/**
 * Le 4 liste della watchlist (SPEC §5, task 006), nell'ordine delle schede.
 * Solo dati: usabile anche dai componenti client. I codici sono un
 * sottoinsieme di quelli di prima (`planning` resta il codice di "Planned"):
 * un dispositivo non ancora aggiornato li accetta tutti.
 */
export const WATCHLIST_STATES = ["watching", "completed", "dropped", "planning"] as const;
export type WatchlistState = (typeof WATCHLIST_STATES)[number];

export const WATCHLIST_LABELS: Record<WatchlistState, string> = {
  watching: "Watching",
  completed: "Completed",
  dropped: "Dropped",
  planning: "Planned",
};

export function isWatchlistState(v: unknown): v is WatchlistState {
  return typeof v === "string" && (WATCHLIST_STATES as readonly string[]).includes(v);
}
