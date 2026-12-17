import { describe, expect, it } from "vitest";
import { i18nFor } from "@/i18n/dictionaries";
import type { AiringItem } from "@/server/anilist/types";
import { groupByDay, rankByPopularity, SCHEDULE_BLOCK, toScheduleItem } from "@/server/schedule";
import { card } from "./db-helpers";

/** Task 009: schedule per popolarità, a blocchi. */

const item = (id: number, airingAt: string, popularity: number | null): AiringItem => ({
  episode: 1,
  airingAt,
  media: card(id, `Anime ${id}`),
  popularity,
});

describe("schedule per popolarità", () => {
  it("ordina per popolarità decrescente; a parità per ora, poi per id; senza popolarità in fondo", () => {
    const ranked = rankByPopularity([
      item(1, "2026-12-17T10:00:00.000Z", 500),
      item(2, "2026-12-17T09:00:00.000Z", null),
      item(3, "2026-12-17T12:00:00.000Z", 9000),
      item(4, "2026-12-17T08:00:00.000Z", 500),
      item(5, "2026-12-17T08:00:00.000Z", 500),
    ]);
    expect(ranked.map((i) => i.media.anilistId)).toEqual([3, 4, 5, 1, 2]);
  });

  it("raggruppa per giorno locale e ordina ogni giorno", () => {
    const d1 = new Date(2026, 11, 17, 9, 0);
    const d1late = new Date(2026, 11, 17, 23, 30);
    const d2 = new Date(2026, 11, 18, 0, 30);
    const days = groupByDay([
      item(1, d1.toISOString(), 10),
      item(2, d2.toISOString(), 99),
      item(3, d1late.toISOString(), 50),
    ]);
    expect([...days.keys()]).toEqual(["2026-12-17", "2026-12-18"]);
    expect(days.get("2026-12-17")?.map((i) => i.media.anilistId)).toEqual([3, 1]);
    expect(days.get("2026-12-18")?.map((i) => i.media.anilistId)).toEqual([2]);
  });

  it("riga con l'ora locale HH:mm; blocchi da 10", () => {
    const at = new Date(2026, 11, 17, 7, 5);
    const row = toScheduleItem(item(7, at.toISOString(), 1), i18nFor("it").f);
    expect(row).toMatchObject({ anilistId: 7, title: "Anime 7", episode: 1, time: "07:05", airingAt: at.toISOString() });
    expect(SCHEDULE_BLOCK).toBe(10);
  });
});
