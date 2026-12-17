import { beforeEach, describe, expect, it, vi } from "vitest";
import { continueHidden, continueHiddenKey, hideFromContinueWatching, isHiddenFromContinue } from "@/server/continue-watching";
import { getDb } from "@/server/db/client";
import { userSettings } from "@/server/db/schema";
import { episodeProgress, listContinueWatching, listHistory, saveProgress } from "@/server/progress";
import { getWatchlistState, setWatchlistState } from "@/server/watchlist";
import { addMedia, addUser, resetDb } from "./db-helpers";

/** Task 009: X di "Continua a guardare". */

let user: string;
beforeEach(() => {
  vi.useRealTimers();
  resetDb();
  user = addUser();
});

const at = (iso: string) => vi.setSystemTime(new Date(iso));

describe("continua a guardare: rimozione con la X", () => {
  it("toglie il titolo solo da Continua a guardare: watchlist, cronologia, progresso ed episodi visti restano", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const a = addMedia(101, "A");
    const b = addMedia(102, "B");
    setWatchlistState(user, a, "watching");
    at("2026-12-01T10:00:00.000Z");
    saveProgress(user, a, 1, 1400, undefined, 1420);
    at("2026-12-01T11:00:00.000Z");
    saveProgress(user, a, 2, 300, undefined, 1420);
    at("2026-12-01T12:00:00.000Z");
    saveProgress(user, b, 1, 100, undefined, 1420);
    expect(listContinueWatching(user).map((e) => e.anilistId)).toEqual([102, 101]);

    at("2026-12-02T09:00:00.000Z");
    hideFromContinueWatching(user, 101);
    expect(listContinueWatching(user).map((e) => e.anilistId)).toEqual([102]);
    // Il resto non cambia.
    expect(getWatchlistState(user, a)).toBe("watching");
    expect(listHistory(user).filter((e) => e.anilistId === 101)).toHaveLength(2);
    expect(episodeProgress(user, a).get(2)?.positionSeconds).toBe(300);
    expect(episodeProgress(user, a).get(1)?.watched).toBe(true);
  });

  it("ricompare quando si riguarda un episodio del titolo (progresso più recente della rimozione)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const a = addMedia(101, "A");
    at("2026-12-01T10:00:00.000Z");
    saveProgress(user, a, 3, 200, undefined, 1420);
    at("2026-12-01T10:05:00.000Z");
    hideFromContinueWatching(user, 101);
    expect(listContinueWatching(user)).toHaveLength(0);
    at("2026-12-03T20:00:00.000Z");
    saveProgress(user, a, 3, 260, undefined, 1420);
    expect(listContinueWatching(user)).toMatchObject([{ anilistId: 101, episodeNumber: 3, positionSeconds: 260 }]);
  });

  it("dato utente sincronizzato: chiave continueHidden.<anilistId> in user_settings con l'ora ISO UTC", () => {
    hideFromContinueWatching(user, 101, getDb(), "2026-12-02T09:00:00.000Z");
    const row = getDb().select().from(userSettings).all().find((r) => r.key === continueHiddenKey(101));
    expect(row).toMatchObject({ userId: user, key: "continueHidden.101", value: JSON.stringify("2026-12-02T09:00:00.000Z") });
    expect(row?.updatedAt).toMatch(/Z$/);
    expect(continueHidden(user)).toEqual(new Map([[101, "2026-12-02T09:00:00.000Z"]]));
  });

  it("il limite conta solo i titoli visibili", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let i = 0; i < 5; i++) {
      at(`2026-12-01T1${i}:00:00.000Z`);
      saveProgress(user, addMedia(200 + i), 1, 10, undefined, 1420);
    }
    at("2026-12-02T00:00:00.000Z");
    hideFromContinueWatching(user, 204);
    hideFromContinueWatching(user, 203);
    expect(listContinueWatching(user, 2).map((e) => e.anilistId)).toEqual([202, 201]);
  });

  it("confronto: nascosto finché l'ultimo progresso non è più recente", () => {
    const hidden = new Map([[7, "2026-12-02T09:00:00.000Z"]]);
    expect(isHiddenFromContinue(hidden, 7, "2026-12-02T08:59:59.999Z")).toBe(true);
    expect(isHiddenFromContinue(hidden, 7, "2026-12-02T09:00:00.000Z")).toBe(true);
    expect(isHiddenFromContinue(hidden, 7, "2026-12-02T09:00:00.001Z")).toBe(false);
    expect(isHiddenFromContinue(hidden, 8, "2026-12-01T00:00:00.000Z")).toBe(false);
  });
});
