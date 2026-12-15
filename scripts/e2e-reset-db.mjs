// Cancella i DB dei test e2e (istanza A e istanza B della sync) prima di avviare i server di Playwright.
import fs from "node:fs";

for (const db of ["data/e2e.db", "data/e2e-b.db"]) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    fs.rmSync(`${db}${suffix}`, { force: true });
  }
}
