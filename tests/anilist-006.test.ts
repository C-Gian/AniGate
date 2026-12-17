import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  effectiveSort,
  episodeTitles,
  getFranchise,
  getSchedule,
  getHomeLists,
  refreshMediaMeta,
  searchAnime,
} from "@/server/anilist/api";
import * as Q from "@/server/anilist/queries";
import { AniListError, type AniListTransport } from "@/server/anilist/transport";
import { upsertMedia } from "@/server/media";
import { getMediaByAnilistId } from "@/server/media";
import { seasonLabels } from "@/lib/seasons";
import { card, resetDb } from "./db-helpers";

/** Task 006: query AniList nuove (home, ricerca, scheda) e catalogo locale. */

const raw = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  isAdult: false,
  title: { romaji: `Romaji ${id}`, english: null },
  coverImage: { large: null },
  format: "TV",
  status: "FINISHED",
  episodes: 12,
  season: "FALL",
  seasonYear: 2023,
  startDate: { year: 2023, month: 10, day: 1 },
  averageScore: 70,
  genres: ["Drama"],
  nextAiringEpisode: null,
  ...extra,
});

const immediate = <R>(task: () => Promise<R>) => task();

beforeEach(() => {
  resetDb();
  delete process.env.ANILIST_FIXTURES;
  delete process.env.ANILIST_RECORD;
});

describe("ricerca", () => {
  it("generi multipli, tag, ordinamento; totale aperto finché c'è una pagina dopo", async () => {
    const transport = vi.fn<AniListTransport>(async () => ({
      Page: { pageInfo: { currentPage: 2, hasNextPage: true }, media: Array.from({ length: 24 }, (_, i) => raw(100 + i)) },
    }));
    const r = await searchAnime(
      { genres: ["Action", "Drama"], tag: "Ninja", sort: "SCORE_DESC", page: 2 },
      { transport, enqueue: immediate },
    );
    expect(transport.mock.calls[0][1]).toMatchObject({ genres: ["Action", "Drama"], tags: ["Ninja"], sort: ["SCORE_DESC"], page: 2 });
    expect(r).toMatchObject({ mode: "anilist", page: 2, hasNextPage: true, total: 48, totalExact: false, lastPage: null });
  });

  it("ultima pagina: totale esatto", async () => {
    const transport = vi.fn<AniListTransport>(async () => ({
      Page: { pageInfo: { currentPage: 3, hasNextPage: false }, media: [raw(1), raw(2)] },
    }));
    const r = await searchAnime({ q: "x", page: 3 }, { transport, enqueue: immediate });
    expect(r).toMatchObject({ total: 50, totalExact: true, lastPage: 3 });
  });

  it("ordinamento: pertinenza solo con un testo, altrimenti popolarità", () => {
    expect(effectiveSort({})).toBe("POPULARITY_DESC");
    expect(effectiveSort({ q: "abc" })).toBe("SEARCH_MATCH");
    expect(effectiveSort({ sort: "SEARCH_MATCH" })).toBe("POPULARITY_DESC");
    expect(effectiveSort({ q: "abc", sort: "TITLE_ROMAJI" })).toBe("TITLE_ROMAJI");
  });

  it("studio: elenco dello studio, gli altri filtri ignorati; studio inesistente = vuoto", async () => {
    const transport = vi.fn<AniListTransport>(async () => ({
      Studio: {
        name: "MADHOUSE",
        media: {
          pageInfo: { currentPage: 1, hasNextPage: false },
          nodes: [{ ...raw(1), type: "ANIME" }, { ...raw(2), type: "MANGA" }, null, { ...raw(3), type: "ANIME", isAdult: true }],
        },
      },
    }));
    const r = await searchAnime({ studio: "madhouse", genres: ["Action"], year: 2020 }, { transport, enqueue: immediate });
    expect(transport.mock.calls[0][0]).toBe(Q.STUDIO_MEDIA);
    expect(r).toMatchObject({ mode: "studio", studioName: "MADHOUSE", total: 1, totalExact: true, ignored: ["genres", "year"] });
    expect(r.items.map((i) => i.anilistId)).toEqual([1]);

    const missing = vi.fn<AniListTransport>(async () => {
      throw new AniListError("Not Found.", true);
    });
    const empty = await searchAnime({ studio: "nessuno" }, { transport: missing, enqueue: immediate });
    expect(empty).toMatchObject({ mode: "studio", items: [], total: 0 });
  });

  it("lettera A-Z e #: solo catalogo locale, totale esatto, senza rete", async () => {
    for (const [id, title, format] of [
      [1, "Naruto", "TV"],
      [2, "naruto movie", "MOVIE"],
      [3, "Bleach", "TV"],
      [4, "86", "TV"],
      [5, "Ōkami", "TV"],
    ] as const) {
      upsertMedia({ ...card(id, title), format });
    }
    const transport = vi.fn<AniListTransport>();
    const n = await searchAnime({ letter: "N", genres: ["Action"] }, { transport, enqueue: immediate });
    expect(transport).not.toHaveBeenCalled();
    expect(n).toMatchObject({ mode: "local", total: 2, totalExact: true, lastPage: 1, ignored: ["genres"] });
    expect(n.items.map((i) => i.title)).toEqual(["Naruto", "naruto movie"]);
    expect((await searchAnime({ letter: "N", format: "MOVIE" })).items.map((i) => i.anilistId)).toEqual([2]);
    expect((await searchAnime({ letter: "#" })).items.map((i) => i.title).sort()).toEqual(["86", "Ōkami"]);
    expect((await searchAnime({ letter: "B", q: "lea" })).total).toBe(1);
    expect((await searchAnime({ letter: "B", q: "%" })).total).toBe(0);
  });
});

describe("home", () => {
  it("Top anime oggi: solo l'ultimo giorno, settimana: somma dei giorni; solo anime", async () => {
    const day = (d: number) => 1_797_000_000 + d * 86_400;
    const rows = [
      { mediaId: 1, date: day(2), trending: 100, media: { ...raw(1), type: "ANIME" } },
      { mediaId: 2, date: day(2), trending: 300, media: { ...raw(2), type: "ANIME" } },
      { mediaId: 3, date: day(1), trending: 900, media: { ...raw(3), type: "ANIME" } },
      { mediaId: 1, date: day(1), trending: 500, media: { ...raw(1), type: "ANIME" } },
      { mediaId: 4, date: day(2), trending: 999, media: { ...raw(4), type: "MANGA" } },
    ];
    const page = (media: unknown[]) => ({ media });
    const trends = (mediaTrends: unknown[], hasNextPage = false) => ({ pageInfo: { hasNextPage }, mediaTrends });
    const transport = vi.fn<AniListTransport>(async () => ({
      hero: page([{ ...raw(9), bannerImage: null, description: "<b>Sinossi</b>" }]),
      trending: page([raw(9)]),
      popular: page(Array.from({ length: 12 }, (_, i) => raw(100 + i))),
      topRated: page([raw(8)]),
      seasonal: page([raw(7), raw(6, { isAdult: true })]),
      comingSoon: page([raw(5)]),
      trendsDay: trends(rows),
      // Settimana: la pagina 2 vale solo se la 1 dice che ce n'è un'altra.
      trendsWeek1: trends(rows.slice(0, 3), true),
      trendsWeek2: trends(rows.slice(3)),
    }));
    const now = Date.UTC(2026, 11, 16, 15, 30);
    const home = await getHomeLists({ transport, enqueue: immediate }, now);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(home.top.day.map((m) => m.anilistId)).toEqual([2, 1]);
    expect(home.top.week.map((m) => m.anilistId)).toEqual([3, 1, 2]);
    expect(home.top.all.map((m) => m.anilistId)).toEqual(Array.from({ length: 10 }, (_, i) => 100 + i));
    expect(home.hero[0]).toMatchObject({ anilistId: 9, description: "Sinossi" });
    expect(home.seasonal.map((m) => m.anilistId)).toEqual([7]);
    expect(getMediaByAnilistId(5)).toBeTruthy();
    // Finestre dalla mezzanotte UTC: la chiave di cache cambia una volta al giorno.
    const midnight = Date.UTC(2026, 11, 16) / 1000;
    expect(transport.mock.calls[0][1]).toEqual({
      season: "FALL",
      seasonYear: 2026,
      dayFrom: midnight - 2 * 86_400,
      weekFrom: midnight - 7 * 86_400,
    });
  });

  it("home: una sola query con un alias per lista", () => {
    for (const alias of ["hero", "trending", "popular", "topRated", "seasonal", "comingSoon", "trendsDay", "trendsWeek1", "trendsWeek2"]) {
      expect(Q.HOME).toContain(`${alias}: Page(`);
    }
  });

  it("schedule: legge tutte le pagine della finestra di 7 giorni", async () => {
    const transport = vi.fn<AniListTransport>(async (_q, vars) => ({
      Page: {
        pageInfo: { hasNextPage: vars.page === 1 },
        airingSchedules: [{ episode: Number(vars.page), airingAt: 1_797_000_000, media: raw(Number(vars.page)) }],
      },
    }));
    const from = Date.UTC(2026, 11, 15);
    const items = await getSchedule(from, 7, { transport, enqueue: immediate });
    expect(items.map((i) => i.episode)).toEqual([1, 2]);
    expect(transport.mock.calls[0][1]).toMatchObject({ from: from / 1000 - 1, to: from / 1000 + 7 * 86_400 });
  });
});

describe("scheda", () => {
  it("titoli degli episodi da streamingEpisodes", () => {
    expect(episodeTitles([{ title: "Episode 2 - Il ritorno" }, { title: "Episode 1 - Inizio" }, { title: "Trailer" }, null])).toEqual({
      1: "Inizio",
      2: "Il ritorno",
    });
  });

  it("stagioni e correlati: segue prequel/sequel, include film/OVA, ordine cronologico, poche richieste e cache", async () => {
    type Node = ReturnType<typeof raw> & { type: string; relations?: { edges: { relationType: string; node: Node }[] } };
    const node = (id: number, extra: Record<string, unknown> = {}): Node => ({ ...raw(id, extra), type: "ANIME" });
    const base: Record<number, Node> = {
      10: node(10, { startDate: { year: 2020, month: 1, day: 1 } }),
      11: node(11, { startDate: { year: 2022, month: 1, day: 1 } }),
      12: node(12, { startDate: { year: 2024, month: 4, day: 1 } }),
      13: node(13, { format: "MOVIE", startDate: { year: 2025, month: null, day: null } }),
      20: node(20, { format: "OVA", startDate: { year: 2020, month: 6, day: null } }),
      99: node(99),
    };
    const edges: Record<number, [string, number][]> = {
      10: [["SEQUEL", 11], ["SIDE_STORY", 20]],
      11: [["PREQUEL", 10], ["SEQUEL", 12], ["CHARACTER", 99]],
      12: [["PREQUEL", 11], ["SEQUEL", 13]],
      13: [["PREQUEL", 12]],
      20: [["PARENT", 10]],
    };
    // Come AniList: relazioni annidate fino a due livelli.
    const withRelations = (id: number, depth: number): Node => ({
      ...base[id],
      ...(depth < 2 ? { relations: { edges: (edges[id] ?? []).map(([relationType, to]) => ({ relationType, node: withRelations(to, depth + 1) })) } } : {}),
    });
    const transport = vi.fn<AniListTransport>(async (_q, vars) => ({
      Page: { media: (vars.ids as number[]).map((id) => withRelations(id, 0)) },
    }));
    const items = await getFranchise(11, { transport, enqueue: immediate });
    expect(items.map((i) => i.anilistId)).toEqual([10, 20, 11, 12, 13]);
    expect(items.find((i) => i.current)?.anilistId).toBe(11);
    expect(items.find((i) => i.anilistId === 20)).toMatchObject({ relation: "SIDE_STORY", inChain: false, format: "OVA" });
    expect(items.filter((i) => i.inChain).map((i) => i.anilistId)).toEqual([10, 11, 12, 13]);
    // Due passi per richiesta: 11 (con 10 e 12), poi 13. Prima del task 009 erano 4 dettagli.
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport.mock.calls.map((c) => c[1].ids)).toEqual([[11], [13]]);

    // Un'altra stagione della stessa catena: già in cache, nessuna richiesta.
    const again = await getFranchise(13, { transport, enqueue: immediate });
    expect(again.find((i) => i.current)?.anilistId).toBe(13);
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("etichette dei riquadri: Season N per i titoli TV/ONA della catena, formato per gli altri", () => {
    const labels = seasonLabels([
      { anilistId: 1, format: "TV", inChain: true },
      { anilistId: 2, format: "OVA", inChain: false },
      { anilistId: 3, format: "ONA", inChain: true },
      { anilistId: 4, format: "MOVIE", inChain: true },
      { anilistId: 5, format: "TV", inChain: false },
    ]);
    expect([...labels.values()]).toEqual([
      { kind: "season", number: 1 },
      { kind: "format", format: "OVA" },
      { kind: "season", number: 2 },
      { kind: "format", format: "MOVIE" },
      { kind: "format", format: "TV" },
    ]);
  });

  it("refreshMediaMeta aggiorna formato e punteggio degli anime già noti", async () => {
    upsertMedia({ ...card(7), format: null, score: null });
    const transport = vi.fn<AniListTransport>(async () => ({ Page: { media: [raw(7, { format: "OVA", averageScore: 81 })] } }));
    expect(await refreshMediaMeta([7, 7], { transport, enqueue: immediate })).toBe(1);
    expect(getMediaByAnilistId(7)).toMatchObject({ format: "OVA", averageScore: 81 });
    expect(transport.mock.calls[0][1]).toMatchObject({ ids: [7] });
  });
});
