import { Check, Clock, Pause, Play, Plus, X } from "lucide-react";

/**
 * Le 5 liste della watchlist, le stesse di To:Tally con gli stessi nomi
 * dell'app (task 014), nell'ordine delle schede. Solo dati: usabile anche dai
 * componenti client. Corrispondenza 1 a 1 con gli stati della libreria
 * To:Tally: watching ↔ inProgress, planning ↔ planned, completed ↔
 * completed, onhold ↔ onHold, dropped ↔ dropped.
 */
export const WATCHLIST_STATES = ["watching", "planning", "completed", "onhold", "dropped"] as const;
export type WatchlistState = (typeof WATCHLIST_STATES)[number];

/**
 * Stati che la extra-watchlist del modulo AniGate (titoli senza ID TMDB)
 * accetta: `onHold` no (contratto v1.1 §4, 400). Per quei titoli "On hold"
 * nel menu è disattivato.
 */
export const EXTRA_STATES = ["watching", "planning", "completed", "dropped"] as const;
export type ExtraState = (typeof EXTRA_STATES)[number];

/** Chiave del dizionario con il nome della lista (Watching… come nell'app; "On hold" / "In pausa"). */
export const WATCHLIST_LABEL_KEYS = {
  watching: "list.state.watching",
  planning: "list.state.planning",
  completed: "list.state.completed",
  onhold: "list.state.onhold",
  dropped: "list.state.dropped",
} as const satisfies Record<WatchlistState, string>;

export const stateColors = {
  watching: "bg-brand",
  planning: "bg-info",
  completed: "bg-success",
  onhold: "bg-warning",
  dropped: "bg-danger",
} as const satisfies Record<WatchlistState, string>;

export const WATCHLIST_ICONS = {
  none: Plus,
  watching: Play,
  planning: Clock,
  completed: Check,
  onhold: Pause,
  dropped: X,
} as const;

export function isWatchlistState(v: unknown): v is WatchlistState {
  return typeof v === "string" && (WATCHLIST_STATES as readonly string[]).includes(v);
}

export function isExtraState(v: unknown): v is ExtraState {
  return typeof v === "string" && (EXTRA_STATES as readonly string[]).includes(v);
}
