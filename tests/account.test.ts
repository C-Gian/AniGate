import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { legacyNotifications, legacyProgress, legacyWatchlist, sessions, users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "@/server/account/password";
import { createSession, deleteSession, purgeExpiredSessions, userForSession } from "@/server/account/sessions";
import { AccountError, authenticate, countUsers, registerUser } from "@/server/account/users";
import { listNotifications } from "@/server/notifications";
import { getResumePosition, listContinueWatching } from "@/server/progress";
import { getWatchlistState } from "@/server/watchlist";
import { userIdFor } from "@/server/ids";
import { addMedia, resetDb } from "./db-helpers";

beforeEach(resetDb);

describe("password (scrypt)", () => {
  it("hash con sale casuale, verifica corretta, formato con parametri", async () => {
    const a = await hashPassword("segreta-123");
    const b = await hashPassword("segreta-123");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$32768\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(await verifyPassword("segreta-123", a)).toBe(true);
    expect(await verifyPassword("segreta-124", a)).toBe(false);
    expect(await verifyPassword("x", "non-un-hash")).toBe(false);
    expect(await verifyPassword("x", "scrypt$99999999$8$1$aa$bb")).toBe(false);
  });
});

describe("account", () => {
  it("registrazione: nome normalizzato, id = UUIDv5 del nome, niente doppioni", async () => {
    const u = await registerUser("  Mario ", "password-lunga");
    expect(u).toEqual({ id: userIdFor("mario"), username: "mario" });
    expect(countUsers()).toBe(1);
    await expect(registerUser("MARIO", "altra-password")).rejects.toBeInstanceOf(AccountError);
    await expect(registerUser("ab", "password-lunga")).rejects.toThrow(/almeno 3/);
    await expect(registerUser("nome con spazi", "password-lunga")).rejects.toThrow(/lettere, numeri/);
    await expect(registerUser("valido", "corta")).rejects.toThrow(/almeno 8/);
    const row = getDb().select().from(users).get();
    expect(row?.passwordHash).not.toContain("password-lunga");
  });

  it("login: credenziali giuste e sbagliate", async () => {
    await registerUser("mario", "password-lunga");
    expect(await authenticate("Mario", "password-lunga")).toMatchObject({ username: "mario" });
    expect(await authenticate("mario", "password-sbagliata")).toBeNull();
    expect(await authenticate("luigi", "password-lunga")).toBeNull();
  });

  it("sessioni: token casuale, nel DB solo l'hash, logout e scadenza", async () => {
    const u = await registerUser("mario", "password-lunga");
    const token = createSession(u.id);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(getDb().select().from(sessions).get()?.id).not.toBe(token);
    expect(userForSession(token)).toEqual(u);
    expect(userForSession("token-inventato")).toBeNull();
    expect(userForSession(undefined)).toBeNull();
    deleteSession(token);
    expect(userForSession(token)).toBeNull();

    const old = createSession(u.id);
    getDb().update(sessions).set({ expiresAt: "2000-01-01T00:00:00.000Z" }).run();
    expect(userForSession(old)).toBeNull();
    purgeExpiredSessions();
    expect(getDb().select().from(sessions).all()).toHaveLength(0);
  });
});

describe("dati di prima degli account → primo account registrato (decisione 7a)", () => {
  it("watchlist, progresso e notifiche legacy passano al primo account, poi le tabelle si svuotano", async () => {
    const m = addMedia(42, "Vecchio");
    const db = getDb();
    db.insert(legacyWatchlist).values({ mediaId: m, state: "watching", createdAt: "2026-12-01T10:00:00.000Z" }).run();
    db.insert(legacyProgress).values({ mediaId: m, episodeNumber: 2, positionSeconds: 321, updatedAt: "2026-12-02T10:00:00.000Z" }).run();
    db.insert(legacyNotifications).values({ id: 1, mediaId: m, episodeNumber: 3, airingAt: "2026-12-03T10:00:00.000Z", seen: false }).run();

    const first = await registerUser("primo", "password-lunga");
    expect(getWatchlistState(first.id, m)).toBe("watching");
    expect(getResumePosition(first.id, m, 2)).toBe(321);
    expect(listContinueWatching(first.id)[0]).toMatchObject({ episodeNumber: 2, updatedAt: "2026-12-02T10:00:00.000Z" });
    expect(listNotifications(first.id)).toMatchObject([{ episodeNumber: 3, seen: false }]);
    for (const t of [legacyWatchlist, legacyProgress, legacyNotifications]) expect(db.select().from(t).all()).toHaveLength(0);

    const second = await registerUser("secondo", "password-lunga");
    expect(getWatchlistState(second.id, m)).toBeNull();
  });
});
