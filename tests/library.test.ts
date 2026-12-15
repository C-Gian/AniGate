import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { progress, watchlist } from "@/server/db/schema";
import {
  activityCalendar,
  ACTIVITY_WEEKS,
  countWatchedEpisodes,
  episodeProgress,
  getResumePosition,
  listContinueWatching,
  listHistory,
  localDay,
  nextEpisodeFor,
  saveProgress,
} from "@/server/progress";
import { DEFAULT_PREFERENCES, getPreferences, savePreferences, setPreference } from "@/server/preferences";
import {
  anilistIdsToFollow,
  countByState,
  getWatchlistState,
  IncomingWatchlistStateSchema,
  normalizeWatchlistState,
  NOTIFY_PREFERENCE,
  WATCHLIST_LABELS,
  WATCHLIST_STATES,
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
    setWatchlistState(user, id, "dropped");
    expect(getWatchlistState(user, id)).toBe("dropped");
    expect(getDb().select().from(watchlist).all()).toHaveLength(1);
  });

  it("ogni account vede solo la sua watchlist", () => {
    const other = addUser("altro");
    const id = addMedia(1);
    setWatchlistState(user, id, "watching");
    expect(listWatchlist(other)).toHaveLength(0);
    expect(getWatchlistState(other, id)).toBeNull();
  });

  it("esattamente 4 liste: Watching, Completed, Dropped, Planned", () => {
    expect(WATCHLIST_STATES).toEqual(["watching", "completed", "dropped", "planning"]);
    expect(WATCHLIST_STATES.map((s) => WATCHLIST_LABELS[s])).toEqual(["Watching", "Completed", "Dropped", "Planned"]);
  });

  it("gli stati di prima diventano una delle 4 liste (in pausa → Watching)", () => {
    expect(normalizeWatchlistState("paused")).toBe("watching");
    expect(normalizeWatchlistState("planning")).toBe("planning");
    expect(normalizeWatchlistState("rewatching")).toBeNull();
    expect(IncomingWatchlistStateSchema.parse("paused")).toBe("watching");
    expect(IncomingWatchlistStateSchema.safeParse("boh").success).toBe(false);
    // Una riga "paused" rimasta nel DB (es. scritta da una versione vecchia) si legge come Watching.
    const id = addMedia(1);
    setWatchlistState(user, id, "planning");
    getDb().update(watchlist).set({ state: "paused" }).run();
    expect(getWatchlistState(user, id)).toBe("watching");
    expect(listWatchlist(user, "watching")).toHaveLength(1);
    expect(countByState(listWatchlist(user))).toEqual({ watching: 1, completed: 0, dropped: 0, planning: 0 });
  });

  it("notifiche per lista: default on per Watching e Planned, off per Completed e Dropped", () => {
    WATCHLIST_STATES.forEach((s, i) => setWatchlistState(user, addMedia(100 + i), s));
    // 100 watching, 101 completed, 102 dropped, 103 planning
    expect(anilistIdsToFollow(user).sort()).toEqual([100, 103]);
    setPreference(user, NOTIFY_PREFERENCE.completed, true);
    setPreference(user, NOTIFY_PREFERENCE.watching, false);
    expect(anilistIdsToFollow(user).sort()).toEqual([101, 103]);
    // L'opzione è per account.
    const other = addUser("altro");
    setWatchlistState(other, getDb().select().from(watchlist).get()!.mediaId, "watching");
    expect(anilistIdsToFollow(other)).toEqual([100]);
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

  it("visto oltre l'80% della durata: watched_at resta il primo, la durata si conserva", () => {
    const id = addMedia(1);
    saveProgress(user, id, 1, 70, undefined, 100);
    expect(episodeProgress(user, id).get(1)).toEqual({ positionSeconds: 70, watched: false });
    expect(countWatchedEpisodes(user)).toBe(0);
    saveProgress(user, id, 1, 81, undefined, 100);
    const first = listHistory(user)[0];
    expect(first.watchedAt).toMatch(/Z$/);
    expect(first.durationSeconds).toBe(100);
    // Riguardato dall'inizio, senza durata: resta visto con la stessa data e la stessa durata.
    saveProgress(user, id, 1, 5);
    const again = listHistory(user)[0];
    expect(again.watchedAt).toBe(first.watchedAt);
    expect(again.durationSeconds).toBe(100);
    expect(countWatchedEpisodes(user)).toBe(1);
    // Senza durata nota non si segna mai come visto.
    saveProgress(user, id, 2, 5000);
    expect(episodeProgress(user, id).get(2)?.watched).toBe(false);
  });

  it("episodio da cui ripartire: ultimo toccato, o il successivo se visto", async () => {
    const id = addMedia(1);
    expect(nextEpisodeFor(user, id)).toEqual({ episode: 1, resume: false });
    saveProgress(user, id, 3, 10, undefined, 100);
    expect(nextEpisodeFor(user, id)).toEqual({ episode: 3, resume: true });
    await new Promise((r) => setTimeout(r, 5));
    saveProgress(user, id, 3, 95, undefined, 100);
    expect(nextEpisodeFor(user, id)).toEqual({ episode: 4, resume: true });
  });

  it("activity calendar: 60 settimane da 7 giorni, conteggio per giorno locale, totale", () => {
    const id = addMedia(1);
    for (const ep of [1, 2, 3]) saveProgress(user, id, ep, 90, undefined, 100);
    const now = new Date();
    const cal = activityCalendar(user, now);
    expect(cal.weeks).toHaveLength(ACTIVITY_WEEKS);
    expect(cal.weeks.slice(0, -1).every((w) => w.length === 7)).toBe(true);
    const last = cal.weeks[cal.weeks.length - 1];
    expect(last[last.length - 1]).toEqual({ date: localDay(now), count: 3 });
    expect(cal.total).toBe(3);
    // Prima colonna = lunedì.
    expect(new Date(`${cal.weeks[0][0].date}T12:00:00`).getDay()).toBe(1);
    // Gli episodi visti oltre 60 settimane fa non contano.
    getDb().update(progress).set({ watchedAt: "2020-01-01T10:00:00.000Z" }).run();
    expect(activityCalendar(user, now).total).toBe(0);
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
