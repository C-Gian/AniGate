import path from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb, type Db } from "./client";

/** Applica le migrazioni SQL in ./drizzle (idempotente). */
export function runMigrations(db: Db = getDb()): void {
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
}
