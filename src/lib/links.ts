/** URL interni dell'app (solo percorsi locali). Usabili anche lato client. */

/** Scheda di dettaglio di un anime. */
export const animeHref = (anilistId: number) => `/anime/${anilistId}`;

/** Pagina del player su un episodio. */
export const watchHref = (anilistId: number, episode: number) => `/watch/${anilistId}/${episode}`;

type SearchParamValue = string | number | string[] | undefined | null;

/** Ricerca con filtri già impostati ("Vedi tutti", footer, lettere, pagine). */
export function searchHref(params: Record<string, SearchParamValue>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) for (const item of v) sp.append(k, item);
    else sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `/search?${qs}` : "/search";
}
