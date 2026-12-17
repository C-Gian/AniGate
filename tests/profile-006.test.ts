import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RegisteredAdapter } from "@/server/adapters/registry";
import type { Adapter } from "@/server/adapters/types";
import { getDisplayName, setDisplayName } from "@/server/account/profile";
import { AccountError, authenticate, changePassword, getAccountInfo, registerUser } from "@/server/account/users";
import { getDb } from "@/server/db/client";
import { userSettings, users } from "@/server/db/schema";
import { ensureEpisodes } from "@/server/episodes";
import { getOpeningAt, setOpeningAt } from "@/server/opening";
import { playbackSources, resolvePlayback } from "@/server/playback";
import { getUserSetting, setUserSetting } from "@/server/user-settings";
import { i18nFor } from "@/i18n/dictionaries";
import { searchHref } from "@/lib/links";
import { pageNumbers } from "@/lib/pagination";
import { setTestEnv } from "./setup-env";
import { addMedia, addUser, resetDb } from "./db-helpers";

beforeEach(() => {
  resetDb();
  setTestEnv();
});

describe("profilo: account (task 006)", () => {
  it("cambio password: serve quella attuale, la nuova sostituisce la vecchia ed è una modifica sincronizzabile", async () => {
    const u = await registerUser("mario", "password-vecchia");
    const before = getDb().select().from(users).where(eq(users.id, u.id)).get();
    await expect(changePassword(u.id, "sbagliata", "password-nuova")).rejects.toBeInstanceOf(AccountError);
    await expect(changePassword(u.id, "password-vecchia", "corta")).rejects.toThrow();
    await changePassword(u.id, "password-vecchia", "password-nuova");
    expect(await authenticate("mario", "password-vecchia")).toBeNull();
    expect((await authenticate("mario", "password-nuova"))?.id).toBe(u.id);
    const after = getDb().select().from(users).where(eq(users.id, u.id)).get();
    expect(after && before && after.rev > before.rev).toBe(true);
    expect(after?.updatedAt).toMatch(/Z$/);
  });

  it("data di iscrizione in ISO UTC", async () => {
    const u = await registerUser("luigi", "password-lunga");
    expect(getAccountInfo(u.id)).toMatchObject({ username: "luigi", createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/) });
  });

  it("nome visualizzato in user_settings (sincronizzato); senza, il nome utente", () => {
    const id = addUser("tester");
    expect(getDisplayName(id, "tester")).toBe("tester");
    setDisplayName(id, "  Tess  ");
    expect(getDisplayName(id, "tester")).toBe("Tess");
    expect(() => setDisplayName(id, "   ")).toThrow();
    expect(() => setDisplayName(id, "x".repeat(41))).toThrow();
    const rows = getDb().select().from(userSettings).where(eq(userSettings.userId, id)).all();
    expect(rows.map((r) => r.key)).toEqual(["profile.displayName"]);
  });

  it("user_settings: nessuna scrittura se il valore non cambia; undefined = cancellazione", () => {
    const id = addUser("tester");
    expect(setUserSetting(id, "k", 1)).toBe(true);
    expect(setUserSetting(id, "k", 1)).toBe(false);
    expect(getUserSetting(id, "k")).toBe(1);
    setUserSetting(id, "k", undefined);
    expect(getUserSetting(id, "k")).toBeUndefined();
  });
});

describe("player (task 006)", () => {
  it("Auto skip: il punto dell'opening si salva per anime e account", () => {
    const a = addUser("a");
    const b = addUser("b");
    expect(getOpeningAt(a, 21)).toBeNull();
    setOpeningAt(a, 21, 92.7);
    expect(getOpeningAt(a, 21)).toBe(92);
    expect(getOpeningAt(b, 21)).toBeNull();
    expect(getOpeningAt(a, 22)).toBeNull();
  });

  it("selettore sorgente: la sorgente scelta va per prima, poi le altre in ordine", async () => {
    const fake = (name: string): Adapter => ({
      name,
      episodes: vi.fn(async (anilistId: number) => [1, 2].map((n) => ({ number: n, id: `${name}-${anilistId}-${n}` }))),
      resolve: vi.fn(async (epId: string) => ({ m3u8: `https://cdn.test/${name}/${epId}.m3u8`, subs: [] })),
    });
    const adapters: RegisteredAdapter[] = [
      { adapter: fake("p1"), priority: 1 },
      { adapter: fake("p2"), priority: 2 },
    ];
    const id = addMedia(5);
    await ensureEpisodes(id, adapters);
    expect(playbackSources(id, 1, adapters)).toEqual(["p1", "p2"]);
    expect(await resolvePlayback(id, 1, { adapters })).toMatchObject({ ok: true, provider: "p1" });
    expect(await resolvePlayback(id, 1, { adapters, provider: "p2" })).toMatchObject({ ok: true, provider: "p2" });
    expect(await resolvePlayback(id, 1, { adapters, provider: "nessuno" })).toMatchObject({ ok: true, provider: "p1" });
  });
});

describe("helper UI (task 006)", () => {
  it("numeri di pagina con salti", () => {
    expect(pageNumbers(1, 2)).toEqual([1, 2]);
    expect(pageNumbers(5, 6)).toEqual([1, null, 3, 4, 5, 6]);
    expect(pageNumbers(10, 30)).toEqual([1, null, 8, 9, 10, 11, 12, null, 30]);
  });

  it("countdown dello schedule", () => {
    const now = Date.parse("2026-12-15T10:00:00.000Z");
    const airingStatus = i18nFor("it").f.airing;
    expect(i18nFor("en").f.airing("2026-12-17T13:00:00.000Z", now)).toBe("in 2d 3h");
    expect(i18nFor("en").f.airing("2026-12-15T09:00:00.000Z", now)).toBe("Released");
    expect(airingStatus("2026-12-15T09:00:00.000Z", now)).toBe("Uscito");
    expect(airingStatus("2026-12-15T11:12:00.000Z", now)).toBe("tra 1h 12m");
    expect(airingStatus("2026-12-15T10:45:00.000Z", now)).toBe("tra 45m");
    expect(airingStatus("2026-12-17T13:00:00.000Z", now)).toBe("tra 2g 3h");
  });

  it("link 'Vedi tutti' con filtri, anche multipli, e solo percorsi locali", () => {
    expect(searchHref({ season: "FALL", year: 2026, sort: "POPULARITY_DESC" })).toBe("/search?season=FALL&year=2026&sort=POPULARITY_DESC");
    expect(searchHref({ genre: ["Action", "Drama"], q: "" })).toBe("/search?genre=Action&genre=Drama");
    expect(searchHref({})).toBe("/search");
  });
});
