import { beforeEach, describe, expect, it, vi } from "vitest";

/** Task 008: warm-up della cache all'avvio. */

const calls: string[] = [];
vi.mock("@/server/anilist/api", () => ({
  scheduleStart: (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate()),
  getHomeLists: vi.fn(async () => {
    calls.push("home");
    throw new Error("AniList giù");
  }),
  getSchedule: vi.fn(async (fromMs: number, days: number) => calls.push(`schedule ${fromMs} ${days}`)),
  getGenres: vi.fn(async () => calls.push("generi")),
  getTags: vi.fn(async () => calls.push("tag")),
}));

const { startWarmup, warmUpCache } = await import("@/server/warmup");

beforeEach(() => {
  calls.length = 0;
});

describe("warm-up", () => {
  it("home, schedule di oggi (mezzanotte locale), generi e tag; un errore non ferma gli altri passi", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const now = new Date(2026, 11, 16, 15, 30);
    await warmUpCache(now);
    expect(calls).toEqual(["home", `schedule ${new Date(2026, 11, 16).getTime()} 7`, "generi", "tag"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("AniList giù"));
    warn.mockRestore();
  });

  it("parte una sola volta per processo (guardia su globalThis)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    startWarmup();
    startWarmup();
    await (globalThis as { __anistreamWarmup?: Promise<void> }).__anistreamWarmup;
    expect(calls.filter((c) => c === "home")).toHaveLength(1);
    warn.mockRestore();
  });
});
