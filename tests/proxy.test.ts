import { ReadableStream as NodeReadableStream } from "node:stream/web";
import { Response as UResponse } from "undici";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchLike } from "@/server/http";
import { handleProxyRequest } from "@/server/proxy/handler";
import { signUrl } from "@/server/proxy/sign";
import { setTestEnv, TEST_SECRET } from "./setup-env";

beforeEach(setTestEnv);

const req = (u: string, s?: string, headers?: Record<string, string>) =>
  new Request(
    `http://localhost:3000/api/proxy?u=${encodeURIComponent(u)}${s ? `&s=${s}` : ""}`,
    { headers },
  );

describe("/api/proxy", () => {
  it("senza firma → 403", async () => {
    const res = await handleProxyRequest(req("https://example.com/a.m3u8"));
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toContain("text/plain");
  });

  it("firma errata → 403", async () => {
    const res = await handleProxyRequest(req("https://example.com/a.m3u8", "abc"));
    expect(res.status).toBe(403);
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
    const res = await handleProxyRequest(req(start, signUrl(start, TEST_SECRET)), { fetchImpl });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    const body = await res.text();
    expect(body).toContain(`/api/proxy?u=${encodeURIComponent("https://cdn.test/v/seg.ts")}&s=`);
    expect(fetchImpl.mock.calls[0][1].redirect).toBe("manual");
  });

  it("oltre 5 redirect → 502", async () => {
    const start = "https://a.test/loop";
    let n = 0;
    const fetchImpl = vi.fn<FetchLike>(
      async () => new UResponse(null, { status: 302, headers: { location: `/loop${++n}` } }),
    );
    const res = await handleProxyRequest(req(start, signUrl(start, TEST_SECRET)), { fetchImpl });
    expect(res.status).toBe(502);
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });

  it("errore del provider inoltrato con lo stesso status", async () => {
    const u = "https://a.test/x.ts";
    const fetchImpl = vi.fn<FetchLike>(async () => new UResponse("gone", { status: 410 }));
    const res = await handleProxyRequest(req(u, signUrl(u, TEST_SECRET)), { fetchImpl });
    expect(res.status).toBe(410);
    expect(res.headers.get("content-type")).toContain("text/plain");
  });

  it("inoltra Range, non inoltra cookie, passa Content-Range", async () => {
    const u = "https://a.test/seg.ts";
    const fetchImpl = vi.fn<FetchLike>(
      async () =>
        new UResponse("abc", {
          status: 206,
          headers: { "content-type": "video/mp2t", "content-range": "bytes 0-2/10", "set-cookie": "a=b" },
        }),
    );
    const res = await handleProxyRequest(
      req(u, signUrl(u, TEST_SECRET), { range: "bytes=0-2", cookie: "sid=1" }),
      { fetchImpl },
    );
    const sent = fetchImpl.mock.calls[0][1].headers as Record<string, string>;
    expect(sent.Range).toBe("bytes=0-2");
    expect(Object.keys(sent).map((k) => k.toLowerCase())).not.toContain("cookie");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-2/10");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("srt servito come text/vtt", async () => {
    const u = "https://a.test/subs/it.srt";
    const fetchImpl = vi.fn<FetchLike>(
      async () => new UResponse("1\n00:00:01,000 --> 00:00:02,000\nCiao\n"),
    );
    const res = await handleProxyRequest(req(u, signUrl(u, TEST_SECRET)), { fetchImpl });
    expect(res.headers.get("content-type")).toContain("text/vtt");
    expect(await res.text()).toContain("00:00:01.000 --> 00:00:02.000");
  });

  it("playlist il cui body non arriva entro il timeout → 504", async () => {
    const u = "https://a.test/slow.m3u8";
    const fetchImpl = vi.fn<FetchLike>(
      async () =>
        new UResponse(new NodeReadableStream<Uint8Array>({ start() {} }), {
          headers: { "content-type": "application/vnd.apple.mpegurl" },
        }),
    );
    const res = await handleProxyRequest(req(u, signUrl(u, TEST_SECRET)), { fetchImpl, timeoutMs: 30 });
    expect(res.status).toBe(504);
  });
});
