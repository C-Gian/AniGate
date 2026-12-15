import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

/**
 * File del DB: relativo alla cartella del progetto (SPEC §17), default
 * data/anistream.db. DATABASE_PATH serve ai test per non toccare il DB di uso quotidiano.
 */
export const DB_FILE = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATABASE_PATH || path.join("data", "anistream.db"));

export type Db = BetterSQLite3Database<typeof schema>;
type DbHolder = { __anistreamDb?: Db };

const handles = new WeakMap<Db, Database.Database>();

/** Apre (creando cartella e file se mancano) un DB SQLite con WAL e foreign key. */
export function openDb(file: string): Db {
  fs.mkdirSync(path.dirname(file), { recursive: true });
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
  if (!holder.__anistreamDb) holder.__anistreamDb = openDb(DB_FILE);
  return holder.__anistreamDb;
}
