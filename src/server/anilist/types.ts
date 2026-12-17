/** Tipi di dominio esposti alla UI (solo dati, nessuna logica). */

export const FORMATS = ["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC"] as const;
export const STATUSES = ["FINISHED", "RELEASING", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"] as const;
export const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;
/** Ordinamenti della ricerca (task 006). `SEARCH_MATCH` ha senso solo con un testo. */
export const SORTS = [
  "SEARCH_MATCH",
  "POPULARITY_DESC",
  "SCORE_DESC",
  "TRENDING_DESC",
  "START_DATE_DESC",
  "START_DATE",
  "TITLE_ROMAJI",
  "TITLE_ROMAJI_DESC",
] as const;
/** Filtro per iniziale del titolo: A-Z oppure "#" (tutto il resto). */
export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"] as const;

export type Format = (typeof FORMATS)[number];
export type Status = (typeof STATUSES)[number];
export type Season = (typeof SEASONS)[number];
export type Sort = (typeof SORTS)[number];
export type Letter = (typeof LETTERS)[number];

export type MediaCardData = {
  anilistId: number;
  title: string;
  coverUrl: string | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  season: string | null;
  seasonYear: number | null;
  /** Data di inizio AniList, "YYYY", "YYYY-MM" o "YYYY-MM-DD". */
  startDate: string | null;
  score: number | null;
  genres: string[];
  nextEpisode: { episode: number; airingAt: string } | null;
};

export type HeroItem = MediaCardData & { bannerUrl: string | null; description: string };

export type MediaDetailData = MediaCardData & {
  bannerUrl: string | null;
  description: string;
  studios: string[];
  duration: number | null;
  favourites: number | null;
  /** Titoli degli episodi dove AniList li ha (streamingEpisodes), per numero. */
  episodeTitles: Record<number, string>;
  relations: { relationType: string; media: MediaCardData }[];
  recommendations: MediaCardData[];
};

/** `popularity`: utenti AniList che hanno il titolo in lista (ordine dello schedule, task 009). */
export type AiringItem = { episode: number; airingAt: string; media: MediaCardData; popularity: number | null };

export type SearchFilters = {
  q?: string;
  genres?: string[];
  tag?: string;
  year?: number;
  season?: Season;
  format?: Format;
  status?: Status;
  studio?: string;
  sort?: Sort;
  letter?: Letter;
  page?: number;
};

/**
 * Risultato della ricerca. `mode`: "anilist" (ricerca AniList), "studio"
 * (elenco dello studio: gli altri filtri non valgono), "local" (lettera A-Z:
 * solo il catalogo locale). `total` è esatto solo se `totalExact`; altrimenti
 * è il minimo noto ("oltre N risultati"), perché AniList non dà il totale vero.
 */
export type SearchResult = {
  items: MediaCardData[];
  page: number;
  hasNextPage: boolean;
  mode: "anilist" | "studio" | "local";
  total: number;
  totalExact: boolean;
  /** Pagine totali, se note. */
  lastPage: number | null;
  /** Filtri impostati ma non applicabili in questa modalità. */
  ignored: (keyof SearchFilters)[];
  studioName?: string;
};
