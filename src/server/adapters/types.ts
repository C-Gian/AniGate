export type Sub = { lang: string; label: string; url: string };

export type EpisodeRef = { number: number; id: string };

export type Skip = { start: number; end: number };

/** SPEC §6. Nessun adapter conosce gli altri. */
export type SourceRef = { key: string; label: string };

export interface Adapter {
  name: string;
  episodes(anilistId: number): Promise<EpisodeRef[]>;
  resolve(
    epId: string,
    server?: string,
  ): Promise<{ m3u8: string; subs: Sub[]; intro?: Skip; outro?: Skip; sources?: SourceRef[] }>;
}
