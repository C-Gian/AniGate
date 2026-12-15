import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AniListTransport } from "@/server/anilist/transport";
import { checkNewEpisodes, listNotifications, markAllSeen, markSeen, unseenCount } from "@/server/notifications";
import { notifyNtfy } from "@/server/ntfy";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { notifications } from "@/server/db/schema";
import { notificationIdFor } from "@/server/ids";
import { setWatchlistState } from "@/server/watchlist";
import { addMedia, addUser, resetDb } from "./db-helpers";
import { setTestEnv } from "./setup-env";

const immediate = <R>(task: () => Promise<R>) => task();
const NOW = Date.parse("2026-12-15T12:30:00Z");
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);

let user: string;
beforeEach(() => {
  resetDb();
  user = addUser("tester");
  setTestEnv();
  delete process.env.NTFY_URL;
});

describe("notifiche nuovi episodi (SPEC §11)", () => {
  it("crea una notifica per episodio uscito, senza duplicati, ignora quelli futuri", async () => {
    const id = addMedia(10, "Uno");
    setWatchlistState(user, id, "watching");
    const transport = vi.fn<AniListTransport>(async () => ({
      Page: {
        airingSchedules: [
          { episode: 4, airingAt: sec("2026-12-15T10:00:00Z"), mediaId: 10 },
          { episode: 5, airingAt: sec("2026-12-15T13:00:00Z"), mediaId: 10 },
          { episode: 1, airingAt: sec("2026-12-15T09:00:00Z"), mediaId: 999 },
        ],
      },
    }));
    expect(await checkNewEpisodes({ transport, enqueue: immediate }, NOW)).toBe(1);
    expect(transport.mock.calls[0][1]).toMatchObject({ ids: [10] });
    expect(await checkNewEpisodes({ transport, enqueue: immediate }, NOW)).toBe(0);
    expect(listNotifications(user)).toMatchObject([{ title: "Uno", episodeNumber: 4, airingAt: "2026-12-15T10:00:00.000Z", seen: false }]);
  });

  it("watchlist vuota: nessuna chiamata ad AniList", async () => {
    const transport = vi.fn<AniListTransport>();
    expect(await checkNewEpisodes({ transport, enqueue: immediate }, NOW)).toBe(0);
    expect(transport).not.toHaveBeenCalled();
  });

  it("segna come lette", async () => {
    const id = addMedia(10);
    setWatchlistState(user, id, "watching");
    const transport = vi.fn<AniListTransport>(async () => ({
      Page: { airingSchedules: [1, 2].map((e) => ({ episode: e, airingAt: sec("2026-12-15T08:00:00Z"), mediaId: 10 })) },
    }));
    await checkNewEpisodes({ transport, enqueue: immediate }, NOW);
    expect(unseenCount(user)).toBe(2);
    markSeen(user, listNotifications(user)[0].id);
    expect(unseenCount(user)).toBe(1);
    markAllSeen(user);
    expect(unseenCount(user)).toBe(0);
  });
  it("una notifica per account che segue l'anime; id deterministico e updated_at = uscita", async () => {
    const other = addUser("altro");
    const third = addUser("terzo");
    const id = addMedia(10, "Uno");
    setWatchlistState(user, id, "watching");
    setWatchlistState(other, id, "planning");
    setWatchlistState(third, id, "completed");
    const transport = vi.fn<AniListTransport>(async () => ({
      Page: { airingSchedules: [{ episode: 4, airingAt: sec("2026-12-15T10:00:00Z"), mediaId: 10 }] },
    }));
    expect(await checkNewEpisodes({ transport, enqueue: immediate }, NOW)).toBe(2);
    expect(listNotifications(third)).toHaveLength(0);
    const [a] = listNotifications(user);
    const [b] = listNotifications(other);
    expect(a.id).not.toBe(b.id);
    expect(a.id).toBe(notificationIdFor(user, 10, 4));
    const row = getDb().select().from(notifications).where(eq(notifications.id, a.id)).get();
    expect(row?.updatedAt).toBe("2026-12-15T10:00:00.000Z");
  });

  it("ntfy senza NTFY_URL non fa nulla e non lancia", () => {
    expect(() => notifyNtfy("T", "m")).not.toThrow();
  });
});
