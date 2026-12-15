import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { watchlist } from "@/server/db/schema";
import { getResumePosition, listContinueWatching, listHistory, saveProgress } from "@/server/progress";
import { DEFAULT_PREFERENCES, getPreferences, savePreferences } from "@/server/preferences";
import {
  anilistIdsToFollow,
  getWatchlistState,
  listWatchlist,
  removeFromWatchlist,
  setWatchlistState,
} from "@/server/watchlist";
import { addMedia, addUser, resetDb } from "./db-helpers";

let user: string;
beforeEach(() => {
  resetDb();
  user = addUser("tester");
});

describe("watchlist", () => {
  it("imposta, cambia stato mantenendo la data, rimuove", async () => {
    const id = addMedia(1);
    setWatchlistState(user, id, "planning");
    const created = listWatchlist(user)[0].createdAt;
    await new Promise((r) => setTimeout(r, 5));
    setWatchlistState(user, id, "watching");
    expect(getWatchlistState(user, id)).toBe("watching");
    expect(listWatchlist(user)[0].createdAt).toBe(created);
    expect(listWatchlist(user, "watching")).toHaveLength(1);
    expect(listWatchlist(user, "planning")).toHaveLength(0);
    removeFromWatchlist(user, id);
    expect(getWatchlistState(user, id)).toBeNull();
  });

  it("la rimozione è un tombstone: la riga resta con deleted_at", () => {
    const id = addMedia(1);
    setWatchlistState(user, id, "planning");
    removeFromWatchlist(user, id);
    const row = getDb().select().from(watchlist).get();
    expect(row?.deletedAt).toMatch(/Z$/);
    expect(listWatchlist(user)).toHaveLength(0);
    setWatchlistState(user, id, "paused");
    expect(getWatchlistState(user, id)).toBe("paused");
    expect(getDb().select().from(watchlist).all()).toHaveLength(1);
  });

  it("ogni account vede solo la sua watchlist", () => {
    const other = addUser("altro");
    const id = addMedia(1);
    setWatchlistState(user, id, "watching");
    expect(listWatchlist(other)).toHaveLength(0);
    expect(getWatchlistState(other, id)).toBeNull();
  });

  it("le notifiche seguono tutti gli stati tranne completato e abbandonato", () => {
    const states = ["watching", "planning", "completed", "paused", "dropped"] as const;
    states.forEach((s, i) => setWatchlistState(user, addMedia(100 + i), s));
    expect(anilistIdsToFollow(user).sort()).toEqual([100, 101, 103]);
  });

  it("ogni scrittura riceve una rev nuova, device_id e updated_at ISO", () => {
    const id = addMedia(1);
    setWatchlistState(user, id, "planning");
    const a = getDb().select().from(watchlist).get();
    setWatchlistState(user, id, "watching");
    const b = getDb().select().from(watchlist).get();
    expect(b!.rev).toBeGreaterThan(a!.rev);
    expect(b!.deviceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(b!.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});

describe("progresso", () => {
  it("salva in secondi interi, aggiorna e riprende", () => {
    const id = addMedia(1);
    expect(getResumePosition(user, id, 1)).toBe(0);
    saveProgress(user, id, 1, 12.9);
    saveProgress(user, id, 1, 30.2);
    expect(getResumePosition(user, id, 1)).toBe(30);
    expect(listHistory(user)).toHaveLength(1);
  });

  it("continua a guardare: un solo episodio per media, il più recente", async () => {
    const a = addMedia(1, "A");
    const b = addMedia(2, "B");
    saveProgress(user, a, 1, 10);
    await new Promise((r) => setTimeout(r, 5));
    saveProgress(user, b, 3, 20);
    await new Promise((r) => setTimeout(r, 5));
    saveProgress(user, a, 2, 5);
    const cw = listContinueWatching(user);
    expect(cw.map((e) => [e.title, e.episodeNumber])).toEqual([["A", 2], ["B", 3]]);
    expect(listHistory(user).map((e) => e.episodeNumber)).toEqual([2, 3, 1]);
  });

  it("il progresso è per account", () => {
    const other = addUser("altro");
    const id = addMedia(1);
    saveProgress(user, id, 1, 40);
    expect(getResumePosition(other, id, 1)).toBe(0);
    expect(listContinueWatching(other)).toHaveLength(0);
  });
});

describe("preferenze (user_settings)", () => {
  it("default, salvataggio solo delle chiavi cambiate, valori validati", () => {
    expect(getPreferences(user)).toEqual(DEFAULT_PREFERENCES);
    expect(savePreferences(user, { ...DEFAULT_PREFERENCES, preferredQuality: "720" })).toBe(1);
    expect(savePreferences(user, { ...DEFAULT_PREFERENCES, preferredQuality: "720" })).toBe(0);
    expect(getPreferences(user).preferredQuality).toBe("720");
    expect(() => savePreferences(user, { ...DEFAULT_PREFERENCES, preferredQuality: "999" as "720" })).toThrow();
    expect(getPreferences(addUser("altro"))).toEqual(DEFAULT_PREFERENCES);
  });
});
