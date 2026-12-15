/**
 * Configurazione AniList (metadati, SPEC §1). Non è un provider video:
 * l'endpoint vive qui e non in providers.ts. Solo lato server.
 */
export const ANILIST_ENDPOINT = "https://graphql.anilist.co";

/** Coda seriale: almeno 700 ms tra due richieste ≈ 85/min, sotto il limite di 90/min. */
export const ANILIST_MIN_INTERVAL_MS = 700;

/** Host delle immagini AniList (anche in next.config.ts → remotePatterns). */
export const ANILIST_IMAGE_HOST = "s4.anilist.co";
