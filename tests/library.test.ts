import { beforeEach, describe, expect, it } from "vitest";
import { getResumePosition, listContinueWatching, listHistory, saveProgress } from "@/server/progress";
import {
  anilistIdsToFollow,
  getWatchlistState,
  listWatchlist,
  removeFromWatchlist,
  setWatchlistState,
} from "@/server/watchlist";
import { addMedia, resetDb } from "./db-helpers";

beforeEach(resetDb);

describe("watchlist", () => {
  it("imposta, cambia stato mantenendo la data, rimuove", async () => {
    const id = addMedia(1);
    setWatchlistState(id, "planning");
    const created = listWatchlist()[0].createdAt;
    await new Promise((r) => setTimeout(r, 5));
    setWatchlistState(id, "watching");
    expect(getWatchlistState(id)).toBe("watching");
    expect(listWatchlist()[0].createdAt).toBe(created);
    expect(listWatchlist("watching")).toHaveLength(1);
    expect(listWatchlist("planning")).toHaveLength(0);
    removeFromWatchlist(id);
    expect(getWatchlistState(id)).toBeNull();
  });

  it("le notifiche seguono tutti gli stati tranne completato e abbandonato", () => {
    const states = ["watching", "planning", "completed", "paused", "dropped"] as const;
    states.forEach((s, i) => setWatchlistState(addMedia(100 + i), s));
    expect(anilistIdsToFollow().sort()).toEqual([100, 101, 103]);
  });
});

describe("progresso", () => {
  it("salva in secondi interi, aggiorna e riprende", () => {
    const id = addMedia(1);
    expect(getResumePosition(id, 1)).toBe(0);
    saveProgress(id, 1, 12.9);
    saveProgress(id, 1, 30.2);
    expect(getResumePosition(id, 1)).toBe(30);
    expect(listHistory()).toHaveLength(1);
  });

  it("continua a guardare: un solo episodio per media, il più recente", async () => {
    const a = addMedia(1, "A");
    const b = addMedia(2, "B");
    saveProgress(a, 1, 10);
    await new Promise((r) => setTimeout(r, 5));
    saveProgress(b, 3, 20);
    await new Promise((r) => setTimeout(r, 5));
    saveProgress(a, 2, 5);
    const cw = listContinueWatching();
    expect(cw.map((e) => [e.title, e.episodeNumber])).toEqual([["A", 2], ["B", 3]]);
    expect(listHistory().map((e) => e.episodeNumber)).toEqual([2, 3, 1]);
  });
});
