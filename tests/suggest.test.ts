import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/server/account/sessions";
import { registerUser } from "@/server/account/users";
import * as Q from "@/server/anilist/queries";
import { cacheKeyFor, type AniListTransport } from "@/server/anilist/transport";
import { kvGet } from "@/server/cache";
import { handleSuggest, SUGGEST_LIMIT } from "@/server/suggest";
import { resetDb } from "./db-helpers";

/** Task 008: risultati istantanei della ricerca dell'header. */

const raw = (id: number) => ({
  id,
  isAdult: false,
  title: { romaji: `Romaji ${id}`, english: null },
  coverImage: { large: `https://s4.anilist.co/file/${id}.jpg` },
  format: "TV",
  status: "FINISHED",
  episodes: 12,
  season: null,
  seasonYear: id === 1 ? null : 2020,
  startDate: { year: 2019, month: 1, day: 1 },
  averageScore: 80,
  genres: [],
  nextAiringEpisode: null,
});

const searchData = (n: number) => ({
  Page: { pageInfo: { currentPage: 1, hasNextPage: true }, media: Array.from({ length: n }, (_, i) => raw(i + 1)) },
});

const immediate = <R>(task: () => Promise<R>) => task();
const params = (q: string) => new URLSearchParams({ q });

let token = "";
beforeEach(async () => {
  resetDb();
  delete process.env.ANILIST_FIXTURES;
  const user = await registerUser("cerca", "password-lunga");
  token = createSession(user.id);
});

describe("suggerimenti", () => {
  it("senza sessione: 401, nessuna chiamata ad AniList", async () => {
    const transport = vi.fn<AniListTransport>();
    expect((await handleSuggest(undefined, params("naruto"), { transport, enqueue: immediate })).status).toBe(401);
    expect((await handleSuggest("token-falso", params("naruto"), { transport, enqueue: immediate })).status).toBe(401);
    expect(transport).not.toHaveBeenCalled();
  });

  it("meno di 2 caratteri (spazi esclusi): 400", async () => {
    const transport = vi.fn<AniListTransport>();
    expect((await handleSuggest(token, params(" n "), { transport, enqueue: immediate })).status).toBe(400);
    expect((await handleSuggest(token, new URLSearchParams(), { transport, enqueue: immediate })).status).toBe(400);
    expect(transport).not.toHaveBeenCalled();
  });

  it("primi 8 titoli con poster, titolo, anno e formato; stessa cache della pagina /search", async () => {
    const transport = vi.fn<AniListTransport>(async () => searchData(24));
    const res = await handleSuggest(token, params("  naruto "), { transport, enqueue: immediate });
    expect(res.status).toBe(200);
    const items = "items" in res.body ? res.body.items : [];
    expect(items).toHaveLength(SUGGEST_LIMIT);
    expect(items[0]).toEqual({ anilistId: 1, title: "Romaji 1", coverUrl: "https://s4.anilist.co/file/1.jpg", year: 2019, format: "TV" });
    expect(items[1].year).toBe(2020);
    // Stesse variabili della prima pagina di /search?q=naruto: Invio trova la ricerca già in cache.
    expect(transport.mock.calls[0][1]).toEqual({ page: 1, search: "naruto", sort: ["SEARCH_MATCH"] });
    expect(kvGet(cacheKeyFor(Q.SEARCH, { page: 1, search: "naruto", sort: ["SEARCH_MATCH"] }))).toBeTruthy();
    await handleSuggest(token, params("naruto"), { transport, enqueue: immediate });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("AniList in errore: 502; AniList lento: 504 entro il timeout", async () => {
    const down = vi.fn<AniListTransport>(async () => {
      throw new Error("giù");
    });
    expect((await handleSuggest(token, params("errore"), { transport: down, enqueue: immediate })).status).toBe(502);
    const slow = vi.fn<AniListTransport>(() => new Promise(() => undefined));
    const res = await handleSuggest(token, params("lento"), { transport: slow, enqueue: immediate }, 50);
    expect(res).toEqual({ status: 504, body: { error: "AniList non ha risposto in tempo" } });
  });
});
