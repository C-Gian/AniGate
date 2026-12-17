/**
 * Codici AniList mostrati nell'interfaccia. Le etichette sono nei dizionari
 * (task 009: `format.*`, `status.*`, `season.*`, `sort.*`, letti con
 * `code()` di `@/i18n`). Solo dati: usabile anche lato client.
 */

/** Durata "m:ss" (uguale in tutte le lingue). */
export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
