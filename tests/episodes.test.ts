import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RegisteredAdapter } from "@/server/adapters/registry";
import type { Adapter } from "@/server/adapters/types";
import { kvSet } from "@/server/cache";
import { getDb } from "@/server/db/client";
import { media } from "@/server/db/schema";
import { ensureEpisodes, retryEpisodes } from "@/server/episodes";
import { runHealthCheck } from "@/server/health";
import { prefetchEpisode, resolvePlayback } from "@/server/playback";
import { getProviderStates } from "@/server/providers/state";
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
    const down = failing("p1");
    expect((await ensureEpisodes(id, [reg(down, 1)])).status).toBe("unavailable");
    expect((await ensureEpisodes(id, [reg(fake("p1"), 1)])).status).toBe("unavailable");

    getDb().update(media).set({ unavailableAt: "2000-01-01T00:00:00.000Z" }).where(eq(media.id, id)).run();
    expect((await ensureEpisodes(id, [reg(fake("p1"), 1)])).status).toBe("ok");

    const id2 = addMedia(6);
    await ensureEpisodes(id2, [reg(down, 1)]);
    expect((await retryEpisodes(id2, [reg(fake("p1"), 1)])).status).toBe("ok");
    expect(getDb().select().from(media).where(eq(media.id, id2)).get()?.availability).toBe("ok");
  });
});

describe("resolve (SPEC §3.5, §8)", () => {
  it("ordine di priorità, fallback sul successivo, cache 1h, path firmato", async () => {
    const id = addMedia(5);
    const bad = fake("p1", { resolve: vi.fn(async () => { throw new Error("x"); }) });
    const good = fake("p2");
    const adapters = [reg(good, 2), reg(bad, 1)];
    await ensureEpisodes(id, adapters);

    const r = await resolvePlayback(id, 1, { adapters });
    expect(r).toMatchObject({ ok: true, provider: "p2" });
    if (r.ok) expect(r.src.startsWith("/api/proxy?u=")).toBe(true);
    expect(bad.resolve).toHaveBeenCalledTimes(1);

    await resolvePlayback(id, 1, { adapters });
    expect(good.resolve).toHaveBeenCalledTimes(1);
    await resolvePlayback(id, 1, { adapters, refresh: true });
    expect(good.resolve).toHaveBeenCalledTimes(2);
    expect(getDb().select().from(media).where(eq(media.id, id)).get()?.lastWinningProvider).toBe("p2");
  });

  it("episodio senza sorgenti → errore gestito", async () => {
    const id = addMedia(5);
    expect(await resolvePlayback(id, 99, { adapters: [] })).toMatchObject({ ok: false });
  });

  it("scarta risultati del provider e cache incompatibili con il proxy", async () => {
    const id = addMedia(5);
    const bad = fake("p1", { resolve: vi.fn(async () => ({ m3u8: "file:///video.m3u8", subs: [] })) });
    const good = fake("p2");
    const adapters = [reg(bad, 1), reg(good, 2)];
    await ensureEpisodes(id, adapters);
    kvSet("resolve:p1:p1-5-1", { m3u8: "ftp://cdn.test/video.m3u8", subs: [] }, 60_000);

    expect(await resolvePlayback(id, 1, { adapters })).toMatchObject({ ok: true, provider: "p2" });
    expect(bad.resolve).toHaveBeenCalledOnce();
    expect(good.resolve).toHaveBeenCalledOnce();
  });

  it("mai più di un prefetch alla volta", async () => {
    const id = addMedia(5);
    let release: () => void = () => undefined;
    const slow = fake("p1");
    vi.mocked(slow.resolve).mockImplementationOnce(
      () => new Promise((r) => { release = () => r({ m3u8: "https://cdn.test/a.m3u8", subs: [] }); }),
    );
    const adapters = [reg(slow, 1)];
    await ensureEpisodes(id, adapters);
    const first = prefetchEpisode(id, 2, adapters);
    await vi.waitFor(() => expect(slow.resolve).toHaveBeenCalledTimes(1));
    expect(await prefetchEpisode(id, 1, adapters)).toBe(false);
    expect(slow.resolve).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toBe(true);
    expect(await prefetchEpisode(id, 1, adapters)).toBe(true);
    expect(slow.resolve).toHaveBeenCalledTimes(2);
  });
});

describe("health check (SPEC §11)", () => {
  it("senza episodi: unknown, nessuna disattivazione", async () => {
    const out = await runHealthCheck({ adapters: [reg(fake("p1"), 1)] });
    expect(out).toEqual([{ provider: "p1", result: "unknown", latencyMs: null }]);
    expect(getProviderStates().get("p1")).toMatchObject({ enabled: true, consecutiveFailures: 0 });
  });

  it("sonda l'ep_id più recente; 3 fallimenti disattivano, un successo riattiva", async () => {
    const id = addMedia(5);
    await ensureEpisodes(id, [reg(fake("p1"), 1)]);
    const down = failing("p1");
    for (let i = 0; i < 3; i++) await runHealthCheck({ adapters: [reg(down, 1)] });
    expect(down.resolve).toHaveBeenLastCalledWith("p1-5-2");
    expect(getProviderStates().get("p1")).toMatchObject({ enabled: false, consecutiveFailures: 3 });

    let t = 1000;
    const out = await runHealthCheck({ adapters: [reg(fake("p1"), 1)], now: () => (t += 40) });
    expect(out[0]).toMatchObject({ result: "ok", latencyMs: 40 });
    expect(getProviderStates().get("p1")).toMatchObject({ enabled: true, consecutiveFailures: 0, latencyMs: 40 });
  });
});
