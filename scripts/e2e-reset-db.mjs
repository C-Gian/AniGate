// Cancella il DB dello smoke e2e prima di avviare il server di Playwright.
import fs from "node:fs";

for (const db of ["data/e2e.db"]) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    fs.rmSync(`${db}${suffix}`, { force: true });
  }
}
