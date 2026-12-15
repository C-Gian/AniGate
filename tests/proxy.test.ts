import { ReadableStream as NodeReadableStream } from "node:stream/web";
import { Response as UResponse } from "undici";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchLike } from "@/server/http";
import { handleProxyRequest } from "@/server/proxy/handler";
import { proxyPath } from "@/server/proxy/sign";
import { setTestEnv, TEST_SECRET } from "./setup-env";

beforeEach(setTestEnv);

const ORIGIN = "http://localhost:3000";
const req = (upstream: string, headers?: Record<string, string>) =>
  new Request(new URL(proxyPath(upstream, TEST_SECRET), ORIGIN), { headers });

describe("/api/proxy", () => {
  it("senza firma → 403", async () => {
    const res = await handleProxyRequest(new Request(`${ORIGIN}/api/proxy?u=https://example.com/a.m3u8`));
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toContain("text/plain");
  });

  it("URL alterato → 403 senza contattare il provider", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    const url = new URL(req("https://example.com/a.m3u8").url);
    url.searchParams.set("u", "https://example.com/b.m3u8");
    const res = await handleProxyRequest(new Request(url), { fetchImpl });
    expect(res.status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("segue redirect lato server e riscrive la playlist sull'URL finale", async () => {
    const start = "https://a.test/start.m3u8";
    const fetchImpl = vi.fn<FetchLike>(async (url) =>
      url === start
        ? new UResponse(null, { status: 302, headers: { location: "https://cdn.test/v/index.m3u8" } })
        : new UResponse("#EXTM3U\n#EXTINF:6,\nseg.ts\n", {
            headers: { "content-type": "application/vnd.apple.mpegurl" },
          }),
    );
    const res = await handleProxyRequest(req(start), { fetchImpl });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(res.headers.get("location")).toBeNull();
    const body = await res.text();
    const segmentPath = body.trim().split("\n").at(-1) ?? "";
    expect(segmentPath).toBe(proxyPath("https://cdn.test/v/seg.ts", TEST_SECRET));
    const fetchSegment = vi.fn<FetchLike>(async () => new UResponse("abc"));
    const segment = await handleProxyRequest(new Request(new URL(segmentPath, ORIGIN)), {
      fetchImpl: fetchSegment,
    });
    expect(await segment.text()).toBe("abc");
    expect(fetchSegment).toHaveBeenCalledWith("https://cdn.test/v/seg.ts", expect.anything());
    expect(fetchImpl.mock.calls[0][1].redirect).toBe("manual");
  });

  it("oltre 5 redirect → 502", async () => {
    const start = "https://a.test/loop";
    let n = 0;
    const fetchImpl = vi.fn<FetchLike>(
      async () => new UResponse(null, { status: 302, headers: { location: `/loop${++n}` } }),
    );
    const res = await handleProxyRequest(req(start), { fetchImpl });
    expect(res.status).toBe(502);
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });

  it("errore del provider inoltrato con lo stesso status", async () => {
    const u = "https://a.test/x.ts";
    const fetchImpl = vi.fn<FetchLike>(async () => new UResponse("gone", { status: 410 }));
    const res = await handleProxyRequest(req(u), { fetchImpl });
    expect(res.status).toBe(410);
    expect(res.headers.get("content-type")).toContain("text/plain");
  });

  it("mantiene lo status 304 senza body e senza seguire Location", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => new UResponse(null, {
      status: 304,
      headers: { location: "https://cdn.test/v/index.m3u8" },
    }));
    const res = await handleProxyRequest(req("https://a.test/index.m3u8"), { fetchImpl });
    expect(res.status).toBe(304);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("non espone URL e query del provider negli errori di rete", async () => {
    const u = "https://a.test/seg.ts?key=private-value";
    const fetchImpl = vi.fn<FetchLike>(async () => {
      throw new Error(`fetch ${u} failed`);
    });
    const res = await handleProxyRequest(req(u), { fetchImpl, retries: 0 });
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("errore upstream");
  });

  it("inoltra Range e Content-Type ed esclude header privati", async () => {
    const u = "https://a.test/seg.ts";
    const fetchImpl = vi.fn<FetchLike>(
      async () =>
        new UResponse("abc", {
          status: 206,
          headers: { "content-type": "video/mp2t", "content-range": "bytes 0-2/10", "set-cookie": "a=b" },
        }),
    );
    const res = await handleProxyRequest(
      req(u, {
        range: "bytes=0-2",
        "content-type": "application/octet-stream",
        cookie: "sid=1",
        authorization: "Bearer user-session",
        "user-agent": "Agent del browser",
      }),
      { fetchImpl },
    );
    expect(fetchImpl.mock.calls[0][1].headers).toEqual({
      "User-Agent": "AniStreamTest/1.0",
      Range: "bytes=0-2",
      "Content-Type": "application/octet-stream",
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-type")).toBe("video/mp2t");
    expect(res.headers.get("content-range")).toBe("bytes 0-2/10");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("srt servito come text/vtt", async () => {
    const u = "https://a.test/subs/it.srt";
    const fetchImpl = vi.fn<FetchLike>(
      async () => new UResponse("1\n00:00:01,000 --> 00:00:02,000\nCiao\n"),
    );
    const res = await handleProxyRequest(req(u), { fetchImpl });
    expect(res.headers.get("content-type")).toContain("text/vtt");
    expect(await res.text()).toContain("00:00:01.000 --> 00:00:02.000");
  });

  it("una risposta che non è HLS → 502 gestito", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => new UResponse("<html>Errore</html>", {
      headers: { "content-type": "application/vnd.apple.mpegurl" },
    }));
    const res = await handleProxyRequest(req("https://a.test/index.m3u8"), { fetchImpl });
    expect(res.status).toBe(502);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe("playlist HLS non valida");
  });

  it("playlist il cui body non arriva entro il timeout → 504", async () => {
    const u = "https://a.test/slow.m3u8";
    const fetchImpl = vi.fn<FetchLike>(
      async () =>
        new UResponse(new NodeReadableStream<Uint8Array>({ start() {} }), {
          headers: { "content-type": "application/vnd.apple.mpegurl" },
        }),
    );
    const res = await handleProxyRequest(req(u), { fetchImpl, timeoutMs: 30 });
    expect(res.status).toBe(504);
  });
});
