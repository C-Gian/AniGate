const SRT_TIMING =
  /^(\d{1,2}):(\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{1,2}):(\d{2}:\d{2}),(\d{3})(.*)$/;

export function isSrt(url: URL, contentType: string | null): boolean {
  const ct = (contentType ?? "").toLowerCase();
  return (
    ct.includes("subrip") ||
    ct.includes("x-srt") ||
    url.pathname.toLowerCase().endsWith(".srt")
  );
}

export function isVtt(url: URL, contentType: string | null): boolean {
  return (
    (contentType ?? "").toLowerCase().includes("text/vtt") ||
    url.pathname.toLowerCase().endsWith(".vtt")
  );
}

const pad2 = (h: string) => h.padStart(2, "0");

/** Converte SubRip in WebVTT: header, virgola→punto nei tempi, newline normalizzati. */
export function srtToVtt(srt: string): string {
  const body = srt
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line.replace(
        SRT_TIMING,
        (_m, h1: string, ms1: string, f1: string, h2: string, ms2: string, f2: string, rest: string) =>
          `${pad2(h1)}:${ms1}.${f1} --> ${pad2(h2)}:${ms2}.${f2}${rest}`,
      ),
    )
    .join("\n")
    .trim();
  return `WEBVTT\n\n${body}\n`;
}
