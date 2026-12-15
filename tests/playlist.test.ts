import { describe, expect, it } from "vitest";
import { isPlaylist, rewritePlaylist } from "@/server/proxy/playlist";

const P = (abs: string) => `/p?u=${abs}`;

describe("riscrittura playlist", () => {
  it("master: URI relativi e assoluti diventano path proxy", () => {
    const master = [
      "#EXTM3U",
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="it",URI="audio/it.m3u8"',
      "#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360",
      "low/index.m3u8",
      "#EXT-X-STREAM-INF:BANDWIDTH=2000000",
      "https://other.example.test/hi/index.m3u8",
    ].join("\n");
    const out = rewritePlaylist(master, "https://cdn.example.test/show/master.m3u8", P).split("\n");
    expect(out[0]).toBe("#EXTM3U");
    expect(out[1]).toContain('URI="/p?u=https://cdn.example.test/show/audio/it.m3u8"');
    expect(out[2]).toBe("#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360");
    expect(out[3]).toBe("/p?u=https://cdn.example.test/show/low/index.m3u8");
    expect(out[5]).toBe("/p?u=https://other.example.test/hi/index.m3u8");
  });

  it("media: segmenti, chiavi, map; data: e commenti invariati; CRLF gestito", () => {
    const media = [
      "#EXTM3U",
      "#EXT-X-TARGETDURATION:6",
      '#EXT-X-KEY:METHOD=AES-128,URI="../keys/k1.bin",IV=0x01',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXT-X-SESSION-DATA:DATA-ID="x",URI="data:text/plain,ciao"',
      "#EXTINF:6.0,",
      "seg-1.ts?token=abc",
      "",
      "#EXT-X-ENDLIST",
    ].join("\r\n");
    const out = rewritePlaylist(media, "https://cdn.example.test/show/low/index.m3u8", P).split("\n");
    expect(out[2]).toBe('#EXT-X-KEY:METHOD=AES-128,URI="/p?u=https://cdn.example.test/show/keys/k1.bin",IV=0x01');
    expect(out[3]).toBe('#EXT-X-MAP:URI="/p?u=https://cdn.example.test/show/low/init.mp4"');
    expect(out[4]).toBe('#EXT-X-SESSION-DATA:DATA-ID="x",URI="data:text/plain,ciao"');
    expect(out[6]).toBe("/p?u=https://cdn.example.test/show/low/seg-1.ts?token=abc");
    expect(out[7]).toBe("");
    expect(out[8]).toBe("#EXT-X-ENDLIST");
  });

  it("riconosce playlist da content-type o estensione", () => {
    expect(isPlaylist(new URL("https://a.test/x"), "application/vnd.apple.mpegurl")).toBe(true);
    expect(isPlaylist(new URL("https://a.test/x"), "audio/mpegurl")).toBe(true);
    expect(isPlaylist(new URL("https://a.test/x.M3U8"), null)).toBe(true);
    expect(isPlaylist(new URL("https://a.test/x.ts"), "video/mp2t")).toBe(false);
  });
});
