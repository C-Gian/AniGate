import type { Db } from "../db/client";
import { getMediaByAnilistId } from "../media";
import type { Adapter, EpisodeRef } from "./types";

/**
 * Adapter finto (ANISTREAM_MOCK=1). Lo stream è una copia locale di 20 s di
 * Big Buck Bunny in `fixtures/hls/`, servita da `/api/mock/hls/*`: nessuna rete.
 *
 * Episodi (task 006): tanti quanti ne ha l'anime su AniList (`episodes`,
 * oppure prossimo episodio in uscita − 1 se è in corso), letti da `media`;
 * 3 se il dato manca. Così la scheda si prova anche con centinaia di episodi.
 */
export const MOCK_EPISODE_COUNT = 3;
/** Tetto di sicurezza al numero di episodi finti. */
export const MOCK_MAX_EPISODES = 5_000;
export const MOCK_PROVIDER = "mock";

/** Quanti episodi finti per un anime, dai dati AniList già salvati. */
export function mockEpisodeCount(anilistId: number, db?: Db): number {
  const row = getMediaByAnilistId(anilistId, db);
  const known = row?.episodesCount ?? (row?.nextEpisode ? row.nextEpisode - 1 : null);
  return known && known > 0 ? Math.min(known, MOCK_MAX_EPISODES) : MOCK_EPISODE_COUNT;
}

const EP_ID = /^(\d+):(\d+)$/;

export function mockOrigin(): string {
  return `http://localhost:${process.env.PORT ?? "3000"}`;
}

export function mockEpisodes(anilistId: number, db?: Db): EpisodeRef[] {
  return Array.from({ length: mockEpisodeCount(anilistId, db) }, (_, i) => ({
    number: i + 1,
    id: `${anilistId}:${i + 1}`,
  }));
}

export function mockSrt(epId: string): string {
  return [
    "1",
    "00:00:01,000 --> 00:00:05,000",
    `AniStream mock — episodio ${epId}`,
    "",
    "2",
    "00:00:05,500 --> 00:00:10,000",
    "Sottotitolo SRT convertito in VTT dal proxy.",
    "",
  ].join("\r\n");
}

export const mockAdapter: Adapter = {
  name: MOCK_PROVIDER,
  async episodes(anilistId) {
    return mockEpisodes(anilistId);
  },
  async resolve(epId) {
    if (!EP_ID.test(epId)) throw new Error(`epId mock non valido: ${epId}`);
    return {
      m3u8: `${mockOrigin()}/api/mock/hls/master.m3u8`,
      subs: [
        {
          lang: "it",
          label: "Italiano (mock)",
          url: `${mockOrigin()}/api/mock/subs/${encodeURIComponent(epId)}.srt`,
        },
      ],
    };
  },
};
