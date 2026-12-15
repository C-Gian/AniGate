// Cancella il DB dei test e2e prima di avviare il server di Playwright.
import fs from "node:fs";

for (const suffix of ["", "-wal", "-shm", "-journal"]) {
  fs.rmSync(`data/e2e.db${suffix}`, { force: true });
}
