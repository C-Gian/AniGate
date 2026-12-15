import type { Adapter, EpisodeRef } from "./types";

/**
 * Adapter finto (ANISTREAM_MOCK=1). Lo stream è una copia locale di 20 s di
 * Big Buck Bunny in `fixtures/hls/`, servita da `/api/mock/hls/*`: nessuna rete.
 */
export const MOCK_EPISODE_COUNT = 3;
export const MOCK_PROVIDER = "mock";

const EP_ID = /^(\d+):(\d+)$/;

export function mockOrigin(): string {
  return `http://localhost:${process.env.PORT ?? "3000"}`;
}

export function mockEpisodes(anilistId: number): EpisodeRef[] {
  return Array.from({ length: MOCK_EPISODE_COUNT }, (_, i) => ({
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
