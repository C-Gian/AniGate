/**
 * Configurazione AniList (metadati, SPEC §1). Non è un provider video:
 * l'endpoint vive qui e non in providers.ts. Solo lato server.
 */
export const ANILIST_ENDPOINT = "https://graphql.anilist.co";

/**
 * Coda adattiva (SPEC §8). Limite di partenza 90/min, poi quello dichiarato
 * da AniList in X-RateLimit-Limit. Intervallo = 60 s / limite + margine.
 */
export const ANILIST_DEFAULT_LIMIT_PER_MIN = 90;
export const ANILIST_INTERVAL_MARGIN_MS = 100;

/** Su 429 senza Retry-After si attende questo; oltre il massimo non si ritenta. */
export const ANILIST_DEFAULT_RETRY_AFTER_MS = 60_000;
export const ANILIST_MAX_RETRY_AFTER_MS = 60_000;

/** Host delle immagini AniList (anche in next.config.ts → remotePatterns). */
export const ANILIST_IMAGE_HOST = "s4.anilist.co";
