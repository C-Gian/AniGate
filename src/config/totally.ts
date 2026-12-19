/**
 * To:Tally (task 013): il backend dei dati utente, e AniZip per tradurre gli
 * ID AniList in ID TMDB. Gli unici due domini esterni dei dati utente: stanno
 * solo qui e si usano solo lato server (mai nel client).
 */

const DEFAULT_TOTALLY_API_URL = "https://totally-api.duckdns.org";

/**
 * Base delle API di To:Tally (senza `/api/v1`). `TOTALLY_API_URL` la
 * sovrascrive solo per l'e2e (finto To:Tally su localhost).
 */
export function totallyBaseUrl(): string {
  const fromEnv = process.env.TOTALLY_API_URL?.trim();
  const base = (fromEnv || DEFAULT_TOTALLY_API_URL).replace(/\/+$/, "");
  // Solo HTTPS; l'unica eccezione è il finto To:Tally dello smoke e2e (TOTALLY_FAKE=1, localhost).
  const url = new URL(base);
  const fake = process.env.TOTALLY_FAKE === "1" && url.hostname === "localhost";
  if (url.protocol !== "https:" && !fake) throw new Error("TOTALLY_API_URL deve usare https");
  return base;
}

/** Prefisso delle rotte di To:Tally. */
export const TOTALLY_API_PREFIX = "/api/v1";

/** AniZip: mappe pubbliche AniList ↔ TMDB/TVDB, senza chiave. */
export const ANIZIP_BASE_URL = "https://api.ani.zip";
/** Sfondi TheTVDB restituiti da AniZip per l'hero. */
export const TVDB_ARTWORK_HOST = "artworks.thetvdb.com";

export const TOTALLY = {
  /** Timeout esplicito di ogni richiesta a To:Tally (header e body). */
  timeoutMs: 10_000,
  /** Timeout delle richieste ad AniZip. */
  aniZipTimeoutMs: 8_000,
  /** L'access token (15 min) si rinnova quando ne mancano meno di questi. */
  refreshMarginMs: 60_000,
  /** Attesa massima su un 429 prima di ritentare una lettura; oltre si dà errore. */
  maxRetryAfterMs: 10_000,
  /** Durata di una sessione di AniGate (cookie + riga in `sessions`). */
  sessionMaxAgeMs: 30 * 24 * 60 * 60_000,
  /** Letture in cache breve (impostazioni, libreria, posizioni). */
  readTtlMs: 30_000,
  /** Ultima lettura riuscita tenuta per l'avviso "To:Tally non raggiungibile". */
  staleKeepMs: 7 * 24 * 60 * 60_000,
  /** Traduzione AniList → To:Tally: anime finito / in corso. */
  mapFinishedTtlMs: 7 * 24 * 60 * 60_000,
  mapAiringTtlMs: 12 * 60 * 60_000,
  /** Posizioni verso To:Tally al massimo ogni 30 s (più pausa, cambio episodio, uscita). */
  playbackFlushMs: 30_000,
  /** Secondi guardati verso To:Tally ogni 30 s. */
  watchTimeFlushMs: 30_000,
  /** Giro del job della coda di uscita. */
  outboxTickMs: 10_000,
  /** Voci della coda più vecchie di così vengono scartate (con log). */
  outboxMaxAgeMs: 7 * 24 * 60 * 60_000,
  /** Limiti del contratto. */
  pageSize: 50,
  playbackBatch: 100,
  episodesBatch: 500,
  maxWatchSecondsPerEvent: 3_600,
  /** Coda "lazy" del catalogo (task 014): al massimo tante richieste al minuto. */
  lazyCatalogPerMinute: 30,
  /** Pagine della libreria (Watchlist, Controlla traduzione) e riepilogo del profilo in cache (task 014). */
  libraryPageTtlMs: 60_000,
} as const;
