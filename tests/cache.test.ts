import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { kvClear, kvDeletePrefix, kvGet, kvPurgeExpired, kvSet } from "@/server/cache";
import { getDb } from "@/server/db/client";
import { kvCache } from "@/server/db/schema";
import { resetDb } from "./db-helpers";

beforeEach(resetDb);

describe("kv_cache", () => {
  it("salva e rilegge, sempre con scadenza", () => {
    kvSet("a", { x: 1 }, 60_000);
    expect(kvGet("a")).toEqual({ x: 1 });
    const row = getDb().select().from(kvCache).where(eq(kvCache.key, "a")).get();
    expect(row?.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(() => kvSet("b", 1, 0)).toThrow();
  });

  it("le entry scadute non vengono restituite e vengono cancellate", () => {
    kvSet("old", 1, 60_000);
    getDb().update(kvCache).set({ expiresAt: "2000-01-01T00:00:00.000Z" }).where(eq(kvCache.key, "old")).run();
    expect(kvGet("old")).toBeUndefined();
    expect(getDb().select().from(kvCache).all()).toHaveLength(0);
  });

  it("cancella per prefisso esatto, svuota e ripulisce le scadute", () => {
    kvSet("resolve:p1:a_b", 1, 60_000);
    kvSet("resolve:p1:a%c", 1, 60_000);
    kvSet("resolveX", 1, 60_000);
    expect(kvDeletePrefix("resolve:p1:a_")).toBe(1);
    kvSet("exp", 1, 60_000);
    getDb().update(kvCache).set({ expiresAt: "2000-01-01T00:00:00.000Z" }).where(eq(kvCache.key, "exp")).run();
    expect(kvPurgeExpired()).toBe(1);
    expect(kvClear()).toBe(2);
  });
});
