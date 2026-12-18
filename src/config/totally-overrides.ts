/**
 * Correzioni manuali della traduzione AniList → To:Tally (task 013, blocco D):
 * vincono sul calcolo per date. Per un id AniList: titolo TMDB (`tv:<id>` o
 * `movie:<id>`), stagione TMDB e numero TMDB del suo episodio 1 (gli altri
 * seguono in ordine). Esempio:
 *
 *   12345: { externalId: "tv:1429", season: 4, firstEpisode: 17 },
 */
export type TotallyOverride = { externalId: string; season: number; firstEpisode: number };

export const TOTALLY_OVERRIDES: Record<number, TotallyOverride> = {};
