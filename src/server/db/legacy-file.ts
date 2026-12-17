import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { LEGACY } from "@/lib/legacy-names";

/** Nome del file del DB (in `data/`, SPEC §5). */
export const DB_FILE_NAME = "anigate.db";

/**
 * Migrazione task 010, una tantum: se si apre `…/anigate.db`, il file non c'è
 * ancora e accanto c'è quello col vecchio nome, lo sposta sul nome nuovo.
 * Prima un checkpoint del WAL, così il file contiene tutto; eventuali `-wal` /
 * `-shm` rimasti lo seguono. Uguale in `scripts/migrate.mjs`.
 * Ritorna true se ha spostato qualcosa.
 */
export function migrateLegacyDbFile(file: string): boolean {
  if (path.basename(file) !== DB_FILE_NAME || fs.existsSync(file)) return false;
  const legacy = path.join(path.dirname(file), LEGACY.dbFile);
  if (!fs.existsSync(legacy)) return false;
  const old = new Database(legacy);
  try {
    old.pragma("wal_checkpoint(TRUNCATE)");
  } finally {
    old.close();
  }
  try {
    fs.renameSync(legacy, file);
    for (const suffix of ["-wal", "-shm"]) {
      if (fs.existsSync(legacy + suffix)) fs.renameSync(legacy + suffix, file + suffix);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Non riesco a spostare ${legacy} su ${file} (${reason}): chiudi la versione precedente dell'app e riavvia.`);
  }
  return true;
}
