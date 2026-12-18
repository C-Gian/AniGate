// Crea il DB (se manca) e applica le migrazioni di ./drizzle. Usato da
// scripts/bootstrap.mjs; rispetta DATABASE_PATH (relativo alla cartella del
// progetto), come src/server/db/client.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Task 013 (branch poc/totally): DB di cache separato; data/anigate.db di main non si tocca.
const file = path.resolve(ROOT, process.env.DATABASE_PATH || path.join("data", "anigate-cache.db"));

fs.mkdirSync(path.dirname(file), { recursive: true });

// Migrazione task 010 (rename AniStream → AniGate), come migrateLegacyDbFile in
// src/server/db/legacy-file.ts: il DB col vecchio nome passa sul nome nuovo.
const LEGACY_DB_FILE = "anistream.db";
const legacy = path.join(path.dirname(file), LEGACY_DB_FILE);
if (path.basename(file) === "anigate.db" && !fs.existsSync(file) && fs.existsSync(legacy)) {
  const old = new Database(legacy);
  old.pragma("wal_checkpoint(TRUNCATE)");
  old.close();
  fs.renameSync(legacy, file);
  for (const suffix of ["-wal", "-shm"]) if (fs.existsSync(legacy + suffix)) fs.renameSync(legacy + suffix, file + suffix);
  process.stdout.write(`  DB spostato: ${path.relative(ROOT, legacy)} → ${path.relative(ROOT, file)} ✓\n`);
}

const sqlite = new Database(file);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
migrate(drizzle(sqlite), { migrationsFolder: path.join(ROOT, "drizzle") });
sqlite.close();
process.stdout.write(`  DB pronto: ${path.relative(ROOT, file)} ✓\n`);
