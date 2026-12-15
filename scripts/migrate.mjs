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
const file = path.resolve(ROOT, process.env.DATABASE_PATH || path.join("data", "anistream.db"));

fs.mkdirSync(path.dirname(file), { recursive: true });
const sqlite = new Database(file);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
migrate(drizzle(sqlite), { migrationsFolder: path.join(ROOT, "drizzle") });
sqlite.close();
process.stdout.write(`  DB pronto: ${path.relative(ROOT, file)} ✓\n`);
