import { beforeEach, describe, expect, it } from "vitest";
import { MOCK_EPISODE_COUNT, mockAdapter, mockEpisodeCount } from "@/server/adapters/mock";
import { upsertMedia } from "@/server/media";
import { card, resetDb } from "./db-helpers";

beforeEach(() => resetDb());

describe("adapter mock: episodi da AniList (task 006)", () => {
  it("tanti episodi quanti ne ha l'anime su AniList", async () => {
    upsertMedia({ ...card(21), episodes: 1180 });
    expect(mockEpisodeCount(21)).toBe(1180);
    const eps = await mockAdapter.episodes(21);
    expect(eps).toHaveLength(1180);
    expect(eps[1179]).toEqual({ number: 1180, id: "21:1180" });
  });

  it("in corso senza totale: prossimo episodio in uscita − 1", () => {
    upsertMedia({ ...card(22), episodes: null, nextEpisode: { episode: 25, airingAt: "2026-12-20T10:00:00.000Z" } });
    expect(mockEpisodeCount(22)).toBe(24);
  });

  it("dato mancante (o anime non ancora in media): 3", () => {
    upsertMedia({ ...card(23), episodes: null, nextEpisode: null });
    expect(mockEpisodeCount(23)).toBe(MOCK_EPISODE_COUNT);
    expect(mockEpisodeCount(999_999)).toBe(MOCK_EPISODE_COUNT);
  });
});
