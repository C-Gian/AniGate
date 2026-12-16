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
  AniListRateLimited,
  createAniListQueue,
  intervalForLimit,
  readRateInfo,
  ANILIST_TTL,
  EMPTY_TTL,
  STALE_KEEP_MS,
  FIXTURE_COVER,
  fixtureFileFor,
  replaceImageUrls,
  type AniListTransport,
} from "@/server/anilist/transport";
import { SearchDataSchema } from "@/server/anilist/schemas";
import { kvGet, kvSet } from "@/server/cache";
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

describe("coda adattiva (SPEC §8)", () => {
  function clockQueue(limitPerMin = 90) {
    let clock = 0;
    const waits: number[] = [];
    const q = createAniListQueue({
      limitPerMin,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });
    return { q, waits, tick: (ms: number) => (clock += ms), now: () => clock };
  }

  it("intervallo = 60 s / limite + margine", () => {
    expect(intervalForLimit(90)).toBe(767);
    expect(intervalForLimit(30)).toBe(2100);
  });

  it("serializza e distanzia; si adatta a X-RateLimit-Limit", async () => {
    const { q, waits } = clockQueue();
    const order: number[] = [];
    await Promise.all([1, 2].map((n) => q.enqueue(async () => order.push(n))));
    expect(order).toEqual([1, 2]);
    expect(waits).toEqual([767]);
    q.observe({ limit: 30 });
    await q.enqueue(async () => 0);
    expect(waits).toEqual([767, 2100]);
  });

  it("remaining = 0: aspetta il reset", async () => {
    const { q, waits, tick } = clockQueue();
    tick(1_000);
    q.observe({ limit: 30, remaining: 0, resetAtMs: 21_000 });
    await q.enqueue(async () => 0);
    expect(waits).toEqual([20_000]);
  });

  it("429: tutta la coda si ferma per Retry-After e la richiesta si ritenta una volta", async () => {
    const { q, waits } = clockQueue();
    let calls = 0;
    const first = q.enqueue(async () => {
      calls++;
      if (calls === 1) throw new AniListRateLimited(5_000);
      return "ok";
    });
    const second = q.enqueue(async () => "dopo");
    await expect(first).resolves.toBe("ok");
    await expect(second).resolves.toBe("dopo");
    expect(calls).toBe(2);
    expect(waits).toEqual([5_000, 767]);
  });

  it("429 ripetuto: errore dopo un solo retry; Retry-After oltre 60 s: nessun retry", async () => {
    const { q } = clockQueue();
    const always = vi.fn(async () => {
      throw new AniListRateLimited(1_000);
    });
    await expect(q.enqueue(always)).rejects.toBeInstanceOf(AniListRateLimited);
    expect(always).toHaveBeenCalledTimes(2);
    const tooLong = vi.fn(async () => {
      throw new AniListRateLimited(120_000);
    });
    await expect(q.enqueue(tooLong)).rejects.toBeInstanceOf(AniListRateLimited);
    expect(tooLong).toHaveBeenCalledTimes(1);
  });

  it("un errore qualsiasi non blocca la coda", async () => {
    const { q } = clockQueue();
    await expect(q.enqueue(() => Promise.reject(new Error("x")))).rejects.toThrow("x");
    await expect(q.enqueue(async () => 42)).resolves.toBe(42);
  });

  it("legge gli header di rate limit", () => {
    const h = new Headers({ "x-ratelimit-limit": "30", "x-ratelimit-remaining": "0", "x-ratelimit-reset": "100", "retry-after": "12" });
    expect(readRateInfo(h)).toEqual({ limit: 30, remaining: 0, resetAtMs: 100_000, retryAfterMs: 12_000 });
    expect(readRateInfo(new Headers({ "retry-after": "Thu, 01 Jan 1970 00:00:05 GMT" }), 1_000).retryAfterMs).toBe(4_000);
    expect(readRateInfo(new Headers())).toEqual({ limit: undefined, remaining: undefined, resetAtMs: undefined, retryAfterMs: undefined });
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

  const key = cacheKeyFor("Q", { search: "x" });
  const expiresIn = () => Date.parse(getDb().select().from(kvCache).where(eq(kvCache.key, key)).get()?.expiresAt ?? "") - Date.now();
  const freshFor = () => Date.parse(kvGet<{ freshUntil: string }>(key)?.freshUntil ?? "") - Date.now();
  const staleEntry = (ids: number[]) =>
    kvSet(key, { ok: true, data: searchData(ids), freshUntil: new Date(Date.now() - 1_000).toISOString() }, 60_000);
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it("risultato vuoto: fresco solo 10 minuti, poi tenuto 7 giorni come scaduto", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([]));
    await anilistQuery(req, { transport, enqueue: immediate });
    expect(freshFor()).toBeLessThanOrEqual(EMPTY_TTL);
    expect(freshFor()).toBeGreaterThan(EMPTY_TTL - 5_000);
    expect(expiresIn()).toBeLessThanOrEqual(EMPTY_TTL + STALE_KEEP_MS);
    expect(expiresIn()).toBeGreaterThan(EMPTY_TTL + STALE_KEEP_MS - 5_000);
  });

  it("risultato pieno: fresco per il TTL del tipo (ricerca 1 h)", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([1]));
    await anilistQuery(req, { transport, enqueue: immediate });
    expect(freshFor()).toBeGreaterThan(ANILIST_TTL.search - 5_000);
    expect(expiresIn()).toBeGreaterThan(ANILIST_TTL.search + STALE_KEEP_MS - 5_000);
  });

  it("errore (anche 429): mai in cache, la richiesta successiva riprova", async () => {
    const transport = vi
      .fn<AniListTransport>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockRejectedValueOnce(new AniListRateLimited(1_000))
      .mockResolvedValueOnce(searchData([1]));
    await expect(anilistQuery(req, { transport, enqueue: immediate })).rejects.toThrow("boom");
    expect(kvGet(key)).toBeUndefined();
    await expect(anilistQuery(req, { transport, enqueue: immediate })).rejects.toBeInstanceOf(AniListError);
    expect(kvGet(key)).toBeUndefined();
    await expect(anilistQuery(req, { transport, enqueue: immediate })).resolves.toMatchObject({ Page: { media: [{ id: 1 }] } });
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it("errore in cache di prima del task 008: ignorato, si va in rete", async () => {
    kvSet(key, { ok: false, error: "vecchio", notFound: false }, 60_000);
    const transport = vi.fn<AniListTransport>(async () => searchData([1]));
    await expect(anilistQuery(req, { transport, enqueue: immediate })).resolves.toMatchObject({ Page: { media: [{ id: 1 }] } });
  });

  it("stale-while-revalidate: il dato scaduto arriva subito e si aggiorna in background", async () => {
    staleEntry([1]);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const transport = vi.fn<AniListTransport>(async () => {
      await gate;
      return searchData([2]);
    });
    expect((await anilistQuery(req, { transport, enqueue: immediate })).Page.media[0].id).toBe(1);
    // Mentre l'aggiornamento è in corso, le altre richieste ricevono lo scaduto senza nuove chiamate.
    expect((await anilistQuery(req, { transport, enqueue: immediate })).Page.media[0].id).toBe(1);
    expect(transport).toHaveBeenCalledTimes(1);
    release();
    await flush();
    expect((await anilistQuery(req, { transport, enqueue: immediate })).Page.media[0].id).toBe(2);
    expect(freshFor()).toBeGreaterThan(ANILIST_TTL.search - 5_000);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("stale-while-revalidate: se l'aggiornamento fallisce resta il dato scaduto", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    staleEntry([1]);
    const transport = vi.fn<AniListTransport>(async () => {
      throw new Error("giù");
    });
    expect((await anilistQuery(req, { transport, enqueue: immediate })).Page.media[0].id).toBe(1);
    await flush();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("giù"));
    expect((await anilistQuery(req, { transport, enqueue: immediate })).Page.media[0].id).toBe(1);
    warn.mockRestore();
  });

  it("staleWhileRevalidate: false aspetta il dato fresco; lo scaduto solo se AniList fallisce", async () => {
    const strict = { ...req, staleWhileRevalidate: false };
    staleEntry([1]);
    const fresh = vi.fn<AniListTransport>(async () => searchData([2]));
    expect((await anilistQuery(strict, { transport: fresh, enqueue: immediate })).Page.media[0].id).toBe(2);
    staleEntry([1]);
    const down = vi.fn<AniListTransport>(async () => {
      throw new Error("giù");
    });
    expect((await anilistQuery(strict, { transport: down, enqueue: immediate })).Page.media[0].id).toBe(1);
  });

  it("variabili di tempo nuove: subito l'ultima risposta, intanto quella giusta in background", async () => {
    const timed = (from: number) => ({ ...req, timeVariables: { from } });
    const transport = vi
      .fn<AniListTransport>()
      .mockResolvedValueOnce(searchData([1]))
      .mockResolvedValueOnce(searchData([2]));
    expect((await anilistQuery(timed(1), { transport, enqueue: immediate })).Page.media[0].id).toBe(1);
    expect((await anilistQuery(timed(2), { transport, enqueue: immediate })).Page.media[0].id).toBe(1);
    expect(transport.mock.calls[1][1]).toEqual({ search: "x", from: 2 });
    await flush();
    expect((await anilistQuery(timed(2), { transport, enqueue: immediate })).Page.media[0].id).toBe(2);
    expect(transport).toHaveBeenCalledTimes(2);
    // Il job (staleWhileRevalidate: false) non usa la risposta di un'altra finestra.
    const strict = vi.fn<AniListTransport>(async () => searchData([3]));
    expect((await anilistQuery({ ...timed(3), staleWhileRevalidate: false }, { transport: strict, enqueue: immediate })).Page.media[0].id).toBe(3);
  });

  it("richieste uguali in contemporanea: una sola chiamata ad AniList", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData([1]));
    const results = await Promise.all([1, 2, 3].map(() => anilistQuery(req, { transport, enqueue: immediate })));
    expect(results.map((r) => r.Page.media[0].id)).toEqual([1, 1, 1]);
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
