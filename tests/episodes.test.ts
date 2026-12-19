import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGenericAdapter } from "@/server/adapters/generic";
import type { RegisteredAdapter } from "@/server/adapters/registry";
import type { Adapter } from "@/server/adapters/types";
import { LATEST_SCHEDULE_DAYS, LATEST_SCHEDULE_SCOPE } from "@/server/anilist/api";
import { SCHEDULE } from "@/server/anilist/queries";
import { latestKeyFor } from "@/server/anilist/transport";
import { kvSet } from "@/server/cache";
import { getDb } from "@/server/db/client";
import { media } from "@/server/db/schema";
import { ensureEpisodes, retryEpisodes } from "@/server/episodes";
import { UpstreamError } from "@/server/http";
import { setTestEnv } from "./setup-env";
import { addMedia, resetDb } from "./db-helpers";

function fake(name: string, overrides: Partial<Adapter> = {}): Adapter {
  return {
    name,
    episodes: vi.fn(async (anilistId: number) => [1, 2].map((n) => ({ number: n, id: `${name}-${anilistId}-${n}` }))),
    resolve: vi.fn(async (epId: string) => ({ m3u8: `https://cdn.test/${name}/${epId}.m3u8`, subs: [] })),
    ...overrides,
  };
}
const reg = (adapter: Adapter, priority: number): RegisteredAdapter => ({ adapter, priority });
const failing = (name: string) =>
  fake(name, {
    episodes: vi.fn(async () => {
      throw new Error("down");
    }),
    resolve: vi.fn(async () => {
      throw new Error("down");
    }),
  });

beforeEach(() => {
  resetDb();
  setTestEnv();
});

describe("ensureEpisodes (SPEC §3.2–3.4)", () => {
  it("interroga tutti gli adapter e persiste tutto ciò che risponde", async () => {
    const id = addMedia(5);
    const r = await ensureEpisodes(id, [reg(fake("p2"), 2), reg(failing("p3"), 3), reg(fake("p1"), 1)]);
    expect(r.status).toBe("ok");
    if (r.status === "ok") {
      expect(r.episodes.map((e) => e.number)).toEqual([1, 2]);
      for (const e of r.episodes) expect([...e.providers].sort()).toEqual(["p1", "p2"]);
    }
  });

  it("dati freschi (24h): non richiama gli adapter", async () => {
    const id = addMedia(5);
    const a = fake("p1");
    await ensureEpisodes(id, [reg(a, 1)]);
    await ensureEpisodes(id, [reg(a, 1)]);
    expect(a.episodes).toHaveBeenCalledTimes(1);
  });

  it("nessun episodio → unavailable per 24h, poi ritenta da solo; riprova azzera subito", async () => {
    const id = addMedia(5);
    const down = fake("p1", {
      episodes: vi.fn(async () => { throw new UpstreamError("status", "dettaglio upstream riservato", 503); }),
    });
    const empty = fake("p2", { episodes: vi.fn(async () => []) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      expect((await ensureEpisodes(id, [reg(down, 1), reg(empty, 2)])).status).toBe("unavailable");
      expect((await ensureEpisodes(id, [reg(fake("p1"), 1)])).status).toBe("unavailable");
      expect(warn.mock.calls[0]?.[0]).toContain("p1: lettura fallita (status, HTTP 503) | p2: elenco vuoto");
      expect(warn.mock.calls[0]?.[0]).not.toContain("dettaglio upstream riservato");
      expect(warn.mock.calls[1]?.[0]).toContain("esito dalla cache");
    } finally {
      warn.mockRestore();
    }

    getDb().update(media).set({ unavailableAt: "2000-01-01T00:00:00.000Z" }).where(eq(media.id, id)).run();
    expect((await ensureEpisodes(id, [reg(fake("p1"), 1)])).status).toBe("ok");

    const id2 = addMedia(6);
    await ensureEpisodes(id2, [reg(down, 1)]);
    expect((await retryEpisodes(id2, [reg(fake("p1"), 1)])).status).toBe("ok");
    expect(getDb().select().from(media).where(eq(media.id, id2)).get()?.availability).toBe("ok");

    const anilistId = 7;
    const id3 = addMedia(anilistId);
    await ensureEpisodes(id3, [reg(empty, 1)]);
    getDb().update(media).set({ episodesCount: null }).where(eq(media.id, id3)).run();
    const now = Math.floor(Date.now() / 1000);
    const scheduledMedia = { id: anilistId, title: { english: "Anime 7" } };
    const key = latestKeyFor(SCHEDULE, { page: 1, scope: `${LATEST_SCHEDULE_SCOPE}:${LATEST_SCHEDULE_DAYS}` });
    kvSet(key, {
      ok: true,
      data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [
        { media: scheduledMedia, episode: 13, airingAt: now - 60 },
        { media: scheduledMedia, episode: 14, airingAt: now + 60 },
      ] } },
    }, 60_000);
    const recovered = await ensureEpisodes(id3, [reg(createGenericAdapter("p1", ""), 1)]);
    expect(recovered.status).toBe("ok");
    if (recovered.status === "ok") expect(recovered.episodes.map((e) => e.number)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
  });
});
