import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, openDb } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { legacyWatchlist, media, progress, watchlist } from "@/server/db/schema";
import { userIdFor, watchlistIdFor } from "@/server/ids";

/**
 * Task 006: le liste diventano 4. Un DB fermo alla migrazione 0001 con righe
 * "in pausa" passa a Watching con la 0002; updated_at e device_id non cambiano
 * (ogni dispositivo fa la stessa conversione, le copie restano uguali).
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anistream-mig-"));

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Copia di drizzle/ con il journal fermo alla 0001. */
function migrationsUpTo0001(): string {
  const out = path.join(dir, "drizzle-0001");
  fs.cpSync(path.join(process.cwd(), "drizzle"), out, { recursive: true });
  const journalFile = path.join(out, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalFile, "utf8")) as { entries: { tag: string }[] };
  journal.entries = journal.entries.filter((e) => /^000[01]_/.test(e.tag));
  fs.writeFileSync(journalFile, JSON.stringify(journal));
  return out;
}

describe("migrazione 0002 (task 006)", () => {
  it("'paused' → 'watching' in watchlist e legacy_watchlist, sync invariata; colonne nuove", () => {
    const file = path.join(dir, "old.db");
    // DB come l'ha lasciato la versione di prima: migrazioni fino alla 0001 e righe "in pausa".
    const raw = new Database(file);
    raw.pragma("foreign_keys = ON");
    migrate(drizzle(raw), { migrationsFolder: migrationsUpTo0001() });
    const userId = userIdFor("mario");
    const at = "2026-12-01T10:00:00.000Z";
    const deviceId = "11111111-1111-4111-8111-111111111111";
    raw.prepare(
      "INSERT INTO users (id, username, password_hash, created_at, updated_at, device_id, rev) VALUES (?, 'mario', 'x', ?, ?, ?, 1)",
    ).run(userId, at, at, deviceId);
    raw.prepare("INSERT INTO media (id, anilist_id, title) VALUES (1, 10, 'Uno'), (2, 20, 'Due')").run();
    const insert = raw.prepare(
      "INSERT INTO watchlist (id, user_id, media_id, state, created_at, updated_at, device_id, rev) VALUES (?, ?, ?, ?, ?, ?, ?, 2)",
    );
    insert.run(watchlistIdFor(userId, 10), userId, 1, "paused", at, at, deviceId);
    insert.run(watchlistIdFor(userId, 20), userId, 2, "planning", at, at, deviceId);
    raw.prepare("INSERT INTO legacy_watchlist (media_id, state, created_at) VALUES (1, 'paused', ?)").run(at);
    raw.close();

    const db = openDb(file);
    try {
      runMigrations(db);

      const rows = db.select().from(watchlist).all();
      expect(rows.map((r) => [r.mediaId, r.state]).sort()).toEqual([[1, "watching"], [2, "planning"]]);
      for (const r of rows) expect([r.updatedAt, r.deviceId, r.rev]).toEqual([at, deviceId, 2]);
      expect(db.select().from(legacyWatchlist).all()).toMatchObject([{ mediaId: 1, state: "watching" }]);
      expect(db.select().from(media).get()).toMatchObject({ format: null, averageScore: null, season: null, nextEpisode: null });
      expect(db.select().from(progress).all()).toEqual([]);
      const cols = db.all<{ name: string }>(sql`PRAGMA table_info(progress)`).map((c) => c.name);
      expect(cols).toEqual(expect.arrayContaining(["duration_seconds", "watched_at"]));
    } finally {
      closeDb(db);
    }
  });
});
