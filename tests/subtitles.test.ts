import { describe, expect, it } from "vitest";
import { srtToVtt } from "@/server/proxy/subtitles";

describe("srt → vtt", () => {
  it("aggiunge header, converte i tempi, normalizza CRLF e BOM", () => {
    const srt = "﻿1\r\n0:00:01,000 --> 00:00:04,250\r\nCiao\r\n\r\n2\r\n00:01:02,5 --> x\r\nresta\r\n";
    const vtt = srtToVtt(srt);
    expect(vtt.startsWith("WEBVTT\n\n")).toBe(true);
    expect(vtt).toContain("00:00:01.000 --> 00:00:04.250");
    expect(vtt).toContain("00:01:02,5 --> x");
    expect(vtt).not.toContain("\r");
    expect(vtt).not.toContain("﻿");
  });
});
