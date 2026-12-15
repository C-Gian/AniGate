import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export const DB_FILE = path.join(process.cwd(), "data", "anistream.db");

export type Db = BetterSQLite3Database<typeof schema>;
type DbHolder = { __anistreamDb?: Db };

/** Connessione unica (sopravvive all'HMR di dev). */
export function getDb(): Db {
  const holder = globalThis as typeof globalThis & DbHolder;
  if (!holder.__anistreamDb) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const sqlite = new Database(DB_FILE);
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    holder.__anistreamDb = drizzle(sqlite, { schema });
  }
  return holder.__anistreamDb;
}
