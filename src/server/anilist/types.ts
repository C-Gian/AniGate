/** Tipi di dominio esposti alla UI (solo dati, nessuna logica). */

export const FORMATS = ["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC"] as const;
export const STATUSES = ["FINISHED", "RELEASING", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"] as const;
export const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;

export type Format = (typeof FORMATS)[number];
export type Status = (typeof STATUSES)[number];
export type Season = (typeof SEASONS)[number];

export type MediaCardData = {
  anilistId: number;
  title: string;
  coverUrl: string | null;
  format: string | null;
  status: string | null;
  episodes: number | null;
  season: string | null;
  seasonYear: number | null;
  score: number | null;
  genres: string[];
  nextEpisode: { episode: number; airingAt: string } | null;
};

export type MediaDetailData = MediaCardData & {
  bannerUrl: string | null;
  description: string;
  studios: string[];
  duration: number | null;
  startDate: string | null;
  relations: { relationType: string; media: MediaCardData }[];
  recommendations: MediaCardData[];
};

export type AiringItem = { episode: number; airingAt: string; media: MediaCardData };

export type SearchFilters = {
  q?: string;
  genre?: string;
  year?: number;
  season?: Season;
  format?: Format;
  status?: Status;
  page?: number;
};

export type SearchResult = { items: MediaCardData[]; page: number; hasNextPage: boolean };
