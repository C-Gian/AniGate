import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentSeason, getAnimeDetail, plainText, searchAnime, toCard } from "@/server/anilist/api";
import {
  AniListError,
  anilistQuery,
  cacheKeyFor,
  createSerialQueue,
  EMPTY_OR_ERROR_TTL,
  FIXTURE_COVER,
  fixtureFileFor,
  replaceImageUrls,
  type AniListTransport,
} from "@/server/anilist/transport";
import { SearchDataSchema } from "@/server/anilist/schemas";
import { kvGet } from "@/server/cache";
import { getDb } from "@/server/db/client";
import { kvCache } from "@/server/db/schema";
import { getMediaByAnilistId } from "@/server/media";
import { resetDb } from "./db-helpers";

const raw = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  isAdult: false,
  title: { romaji: `Romaji ${id}`, english: null },
  coverImage: { large: `https://s4.anilist.co/file/${id}.jpg` },
  format: "TV",
  status: "FINISHED",
  episodes: 12,
  season: "FALL",
  seasonYear: 2023,
  averageScore: 90,
  genres: ["Drama", null],
  nextAiringEpisode: null,
  ...extra,
});

const searchData = (ids: number[]) => ({
  Page: { pageInfo: { currentPage: 1, hasNextPage: false }, media: ids.map((id) => raw(id)) },
});

const immediate = <R>(task: () => Promise<R>) => task();

beforeEach(() => {
  resetDb();
  delete process.env.ANILIST_FIXTURES;
  delete process.env.ANILIST_RECORD;
});

describe("chiave di cache", () => {
  it("hash di query + variabili, indipendente dall'ordine delle chiavi", () => {
    expect(cacheKeyFor("q", { a: 1, b: 2 })).toBe(cacheKeyFor("q", { b: 2, a: 1 }));
    expect(cacheKeyFor("q", { a: 1 })).not.toBe(cacheKeyFor("q", { a: 2 }));
    expect(cacheKeyFor("q1", { a: 1 })).not.toBe(cacheKeyFor("q2", { a: 1 }));
    expect(cacheKeyFor("q", {})).toMatch(/^anilist:[0-9a-f]{64}$/);
  });
});

describe("coda seriale", () => {
  it("distanzia l'avvio delle richieste e le esegue in ordine", async () => {
    let clock = 0;
    const waits: number[] = [];
    const enqueue = createSerialQueue(700, () => clock, async (ms) => {
      waits.push(ms);
      clock += ms;
    });
    const order: number[] = [];
    await Promise.all([1, 2, 3].map((n) => enqueue(async () => order.push(n))));
    expect(order).toEqual([1, 2, 3]);
    expect(waits).toEqual([700, 700]);
  });

  it("un errore non blocca la coda", async () => {
    const enqueue = createSerialQueue(0);
    await expect(enqueue(() => Promise.reject(new Error("x")))).rejects.toThrow("x");
    await expect(enqueue(async () => 42)).resolves.toBe(42);
  });
});

describe("anilistQuery", () => {
  const req = { operation: "search", query: "Q", variables: { search: "x" }, kind: "search" as const, schema: SearchDataSchema, isEmpty: (d: { Page: { media: unknown[] } }) => d.Page.media.length === 0 };

  it("seconda chiamata servita dalla cache", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([1]));
    await anilistQuery(req, { transport, enqueue: immediate });
    await anilistQuery(req, { transport, enqueue: immediate });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("risultato vuoto: in cache solo 10 minuti", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([]));
    await anilistQuery(req, { transport, enqueue: immediate });
    const row = getDb().select().from(kvCache).where(eq(kvCache.key, cacheKeyFor("Q", { search: "x" }))).get();
    const ttl = Date.parse(row?.expiresAt ?? "") - Date.now();
    expect(ttl).toBeLessThanOrEqual(EMPTY_OR_ERROR_TTL);
    expect(ttl).toBeGreaterThan(EMPTY_OR_ERROR_TTL - 5_000);
  });

  it("errore: messo in cache 10 minuti, la richiesta successiva non va in rete", async () => {
    const transport = vi.fn<AniListTransport>(async () => {
      throw new Error("boom");
    });
    await expect(anilistQuery(req, { transport, enqueue: immediate })).rejects.toBeInstanceOf(AniListError);
    await expect(anilistQuery(req, { transport, enqueue: immediate })).rejects.toThrow("boom");
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("forma non valida → AniListError, non crash", async () => {
    const transport = vi.fn<AniListTransport>(async () => ({ Page: { media: "nope" } }));
    await expect(anilistQuery(req, { transport, enqueue: immediate })).rejects.toThrow(/non valida/);
  });

  it("toglie le variabili null dalla richiesta", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([1]));
    await anilistQuery({ ...req, variables: { search: "x", genre: null, year: undefined } }, { transport, enqueue: immediate });
    expect(transport.mock.calls[0][1]).toEqual({ search: "x" });
  });
});

describe("fixture", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "anistream-fx-"));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.ANILIST_FIXTURES;
    delete process.env.ANILIST_RECORD;
  });

  it("le immagini AniList diventano il segnaposto locale", () => {
    expect(replaceImageUrls({ a: ["https://s4.anilist.co/x.jpg", "altro"] })).toEqual({ a: [FIXTURE_COVER, "altro"] });
  });

  it("il nome del file non dipende dalle variabili di tempo", () => {
    expect(fixtureFileFor("upcoming", "Q", {})).toBe(fixtureFileFor("upcoming", "Q", {}));
    expect(fixtureFileFor("search", "Q", { s: "a" })).not.toBe(fixtureFileFor("search", "Q", { s: "b" }));
  });

  it("con ANILIST_FIXTURES=1 senza fixture → errore chiaro, nessuna rete", async () => {
    process.env.ANILIST_FIXTURES = "1";
    const transport = vi.fn<AniListTransport>();
    await expect(
      anilistQuery({ operation: "zz-missing", query: "Q-missing", kind: "search", schema: SearchDataSchema, isEmpty: () => false }, { transport }),
    ).rejects.toThrow(/fixture mancante/);
    expect(transport).not.toHaveBeenCalled();
  });
});

describe("mappatura e media", () => {
  it("toCard sceglie il titolo e filtra i generi null", () => {
    const c = toCard(SearchDataSchema.parse(searchData([7])).Page.media[0]);
    expect(c).toMatchObject({ anilistId: 7, title: "Romaji 7", genres: ["Drama"], score: 90 });
  });

  it("plainText toglie l'HTML", () => {
    expect(plainText("A<br>B &amp; <i>C</i>")).toBe("A\nB & C");
  });

  it("stagione corrente per trimestri", () => {
    expect(currentSeason(new Date("2026-12-15T00:00:00Z"))).toEqual({ season: "FALL", year: 2026 });
    expect(currentSeason(new Date("2027-01-02T00:00:00Z"))).toEqual({ season: "WINTER", year: 2027 });
  });

  it("la ricerca salva i risultati in media (SPEC §3.1)", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([11, 12]));
    const r = await searchAnime({ q: "abc" }, { transport, enqueue: immediate });
    expect(r.items.map((i) => i.anilistId)).toEqual([11, 12]);
    expect(getMediaByAnilistId(12)?.title).toBe("Romaji 12");
    expect(transport.mock.calls[0][1]).toMatchObject({ search: "abc", sort: ["SEARCH_MATCH"], page: 1 });
  });

  it("dettaglio: relazioni solo anime, upsert in media", async () => {
    const transport = vi.fn<AniListTransport>(async () => ({
      Media: {
        ...raw(20),
        bannerImage: null,
        description: "Ciao<br>mondo",
        duration: 24,
        startDate: { year: 2023, month: 9, day: 29 },
        studios: { nodes: [{ name: "Madhouse" }] },
        relations: { edges: [{ relationType: "SEQUEL", node: { ...raw(21), type: "ANIME" } }, { relationType: "SOURCE", node: { ...raw(22), type: "MANGA" } }] },
        recommendations: { nodes: [{ mediaRecommendation: raw(23) }, null] },
      },
    }));
    const r = await getAnimeDetail(20, { transport, enqueue: immediate });
    expect(r?.detail).toMatchObject({ description: "Ciao\nmondo", studios: ["Madhouse"], startDate: "2023-09-29" });
    expect(r?.detail.relations.map((x) => x.media.anilistId)).toEqual([21]);
    expect(r?.detail.recommendations.map((x) => x.anilistId)).toEqual([23]);
    expect(getMediaByAnilistId(20)?.id).toBe(r?.mediaId);
    expect(kvGet(cacheKeyFor("x", {}))).toBeUndefined();
  });
});
