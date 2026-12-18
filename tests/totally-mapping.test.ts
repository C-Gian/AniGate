import { describe, expect, it } from "vitest";
import { computeMapping, type AniListEpisode, type MappingDeps, type TmdbEpisode } from "@/server/totally/mapping";

/**
 * Task 013, blocco D: abbinamento per data AniList → To:Tally (TMDB), senza
 * rete. AniZip e catalogo sono finti.
 */

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Episodi settimanali da una data. */
const weekly = (start: string, count: number, tvdbSeason: number): AniListEpisode[] =>
  Array.from({ length: count }, (_, i) => ({ n: i + 1, airDate: addDays(start, i * 7), tvdbSeason }));

const season = (number: number, start: string, count: number, shiftDays = 0): TmdbEpisode[] =>
  Array.from({ length: count }, (_, i) => ({
    season: number,
    episode: i + 1,
    trackingId: `s${number}e${i + 1}`,
    airDate: addDays(start, i * 7 + shiftDays),
  }));

function deps(anilist: AniListEpisode[], seasons: Record<number, TmdbEpisode[]>, fetched: number[] = []): MappingDeps {
  return {
    aniZip: async () => ({ tmdbId: 100, type: "TV", episodes: anilist }),
    seasons: async () => [{ number: 0, isSpecial: true }, ...Object.keys(seasons).map((n) => ({ number: Number(n) }))],
    season: async (_tv, n) => {
      fetched.push(n);
      return seasons[n] ?? [];
    },
    today: "2030-01-01",
  };
}

describe("traduzione AniList → To:Tally per data", () => {
  it("1 a 1 sulla stessa stagione, anche con un giorno di scarto", async () => {
    const m = await computeMapping(1, deps(weekly("2024-01-06", 3, 1), { 1: season(1, "2024-01-05", 3) }));
    expect(m).toMatchObject({ kind: "tv", externalId: "tv:100", status: "green", unmatched: [] });
    expect(m.episodes.map((e) => [e.anilist, e.season, e.episode])).toEqual([
      [1, 1, 1],
      [2, 1, 2],
      [3, 1, 3],
    ]);
  });

  it("parte 2 che parte dall'episodio 17 della stagione 4", async () => {
    // Stagione 4 TMDB: 16 episodi della parte 1, poi la parte 2 (stesse date di AniList).
    const tmdb = [...season(4, "2023-01-07", 16), ...season(4, "2023-10-07", 12).map((e) => ({ ...e, episode: e.episode + 16, trackingId: `s4e${e.episode + 16}` }))];
    const m = await computeMapping(2, deps(weekly("2023-10-07", 12, 4), { 4: tmdb }));
    expect(m.status).toBe("green");
    expect(m.episodes[0]).toMatchObject({ anilist: 1, season: 4, episode: 17, trackingId: "s4e17" });
    expect(m.episodes.at(-1)).toMatchObject({ anilist: 12, season: 4, episode: 28 });
  });

  it("due episodi lo stesso giorno si abbinano in ordine di numero", async () => {
    const anilist: AniListEpisode[] = [
      { n: 1, airDate: "2024-04-06", tvdbSeason: 1 },
      { n: 2, airDate: "2024-04-06", tvdbSeason: 1 },
      { n: 3, airDate: "2024-04-13", tvdbSeason: 1 },
    ];
    const tmdb: TmdbEpisode[] = [
      { season: 1, episode: 2, trackingId: "b", airDate: "2024-04-06" },
      { season: 1, episode: 1, trackingId: "a", airDate: "2024-04-06" },
      { season: 1, episode: 3, trackingId: "c", airDate: "2024-04-13" },
    ];
    const m = await computeMapping(3, deps(anilist, { 1: tmdb }));
    expect(m.episodes.map((e) => [e.anilist, e.episode])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it("episodio senza candidato: unmatched e semaforo giallo; non usciti esclusi", async () => {
    const anilist = [...weekly("2024-07-06", 2, 1), { n: 3, airDate: "2024-09-30", tvdbSeason: 1 }, { n: 4, airDate: null, tvdbSeason: 1 }];
    const m = await computeMapping(4, deps(anilist, { 1: season(1, "2024-07-06", 3) }));
    expect(m.unmatched).toEqual([3]);
    expect(m.episodes).toHaveLength(2);
    expect(m.status).toBe("yellow");
  });

  it("stagione TVDB diversa da quella TMDB: si cercano le altre stagioni regolari, mai la 0", async () => {
    const fetched: number[] = [];
    const m = await computeMapping(5, deps(weekly("2023-07-08", 3, 17), { 1: season(1, "2022-10-08", 13), 2: season(2, "2023-07-08", 3) }, fetched));
    expect(m.status).toBe("green");
    expect(m.episodes.map((e) => e.season)).toEqual([2, 2, 2]);
    expect(fetched).toEqual([1, 2]);
  });

  it("task 015: buco tra due ancore (episodio spostato di più di un giorno) abbinato in ordine", async () => {
    // Come Hunter x Hunter ep. 26: su TMDB la messa in onda è spostata di 4 giorni, 25 e 27 sono abbinati per data.
    const anilist = weekly("2012-01-07", 27, 1);
    const tmdb = season(1, "2012-01-07", 27).map((e) => (e.episode === 26 ? { ...e, airDate: addDays(e.airDate as string, 4) } : e));
    const m = await computeMapping(6, deps(anilist, { 1: tmdb }));
    expect(m.unmatched).toEqual([]);
    expect(m.status).toBe("green");
    expect(m.episodes.find((e) => e.anilist === 26)).toMatchObject({ season: 1, episode: 26, trackingId: "s1e26" });
  });
});
