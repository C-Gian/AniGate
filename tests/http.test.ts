import { Response, type RequestInit } from "undici";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { backoffDelay, fetchWithRetry, type FetchLike } from "@/server/http";
import { setTestEnv } from "./setup-env";

const noSleep = () => Promise.resolve();

function sequence(...steps: (() => Response | Promise<Response>)[]) {
  const fn = vi.fn<FetchLike>(async () => {
    const step = steps.shift();
    if (!step) throw new Error("chiamata inattesa");
    return step();
  });
  return fn;
}

beforeEach(setTestEnv);

describe("retry", () => {
  it("ritenta su 503 e poi riesce", async () => {
    const f = sequence(
      () => new Response("x", { status: 503 }),
      () => new Response("ok", { status: 200 }),
    );
    const res = await fetchWithRetry("https://a.test/", {}, { fetchImpl: f, sleep: noSleep });
    expect(res.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("non ritenta su 404", async () => {
    const f = sequence(() => new Response("no", { status: 404 }));
    const res = await fetchWithRetry("https://a.test/", {}, { fetchImpl: f, sleep: noSleep });
    expect(res.status).toBe(404);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("429: ritenta di default, non con retryOn429: false", async () => {
    const twice = sequence(
      () => new Response("x", { status: 429 }),
      () => new Response("ok", { status: 200 }),
    );
    expect((await fetchWithRetry("https://a.test/", {}, { fetchImpl: twice, sleep: noSleep })).status).toBe(200);
    const once = sequence(() => new Response("x", { status: 429 }));
    const res = await fetchWithRetry("https://a.test/", {}, { fetchImpl: once, sleep: noSleep, retryOn429: false });
    expect(res.status).toBe(429);
    expect(once).toHaveBeenCalledTimes(1);
  });

  it("massimo 2 retry (3 tentativi) poi errore di rete", async () => {
    const boom = () => {
      throw new TypeError("fetch failed");
    };
    const f = sequence(boom, boom, boom, boom);
    await expect(
      fetchWithRetry("https://a.test/", {}, { fetchImpl: f, sleep: noSleep }),
    ).rejects.toMatchObject({ name: "UpstreamError", kind: "network" });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("dopo i retry restituisce l'ultima risposta 5xx", async () => {
    const f = sequence(
      () => new Response("", { status: 500 }),
      () => new Response("", { status: 502 }),
      () => new Response("", { status: 503 }),
    );
    const res = await fetchWithRetry("https://a.test/", {}, { fetchImpl: f, sleep: noSleep });
    expect(res.status).toBe(503);
  });

  it("backoff esponenziale con jitter", async () => {
    const delays: number[] = [];
    const f = sequence(
      () => new Response("", { status: 503 }),
      () => new Response("", { status: 503 }),
      () => new Response("", { status: 200 }),
    );
    await fetchWithRetry("https://a.test/", {}, {
      fetchImpl: f,
      random: () => 0.999,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });
    expect(delays).toEqual([299, 599]);
    expect(backoffDelay(0, () => 0)).toBe(0);
    expect(backoffDelay(10, () => 0.5)).toBe(1500);
  });

  it("timeout esplicito → UpstreamError timeout", async () => {
    const hang: FetchLike = (_u: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    await expect(
      fetchWithRetry("https://a.test/", {}, { fetchImpl: hang, timeoutMs: 20, retries: 0 }),
    ).rejects.toMatchObject({ kind: "timeout" });
  });
});
