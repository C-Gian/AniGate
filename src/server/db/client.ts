import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrateLegacyDbFile } from "./legacy-file";
import * as schema from "./schema";

/**
 * File del DB: relativo alla cartella del progetto (SPEC §17). DATABASE_PATH
 * serve ai test per non toccare il DB di uso quotidiano.
 * Task 013 (branch poc/totally): il default è data/anigate-cache.db (cache,
 * sessioni To:Tally, coda di uscita); data/anigate.db di main resta intatto.
 */
export const CACHE_DB_FILE_NAME = "anigate-cache.db";
export const DB_FILE = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATABASE_PATH || path.join("data", CACHE_DB_FILE_NAME));

export type Db = BetterSQLite3Database<typeof schema>;
type DbHolder = { __anigateDb?: Db };

const handles = new WeakMap<Db, Database.Database>();

/** Apre (creando cartella e file se mancano) un DB SQLite con WAL e foreign key. */
export function openDb(file: string): Db {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  migrateLegacyDbFile(file);
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  handles.set(db, sqlite);
  return db;
}

/** Chiude un DB aperto con openDb (usato dai test). */
export function closeDb(db: Db): void {
  handles.get(db)?.close();
}

/** Connessione unica (sopravvive all'HMR di dev). */
export function getDb(): Db {
  const holder = globalThis as typeof globalThis & DbHolder;
  if (!holder.__anigateDb) holder.__anigateDb = openDb(DB_FILE);
  return holder.__anigateDb;
}
