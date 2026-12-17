import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

/**
 * Smoke test (SPEC §12) sulla build di produzione, con provider video mock e
 * AniList da fixture: nessuna chiamata di rete. Con ANILIST_RECORD=1
 * (pnpm fixtures:record) AniList è reale e le risposte finiscono in fixtures/anilist/.
 *
 * Due istanze (SPEC §18): A su 3100 (DB data/e2e.db, sync 3290) e B su 3101
 * (DB data/e2e-b.db, sync 3291), stessa build. mDNS spento: si associano per IP.
 */
const PORT = 3100;
const PORT_B = 3101;
const record = process.env.ANILIST_RECORD === "1";

const common = {
  ANISTREAM_MOCK: "1",
  ANILIST_FIXTURES: record ? "0" : "1",
  ANILIST_RECORD: record ? "1" : "0",
  NEXT_TELEMETRY_DISABLED: "1",
  NTFY_URL: "",
  // Rete solo verso AniList in registrazione: niente DoH (risolverebbe anche
  // "localhost" su un server esterno e il proxy non raggiungerebbe lo stream
  // mock) né proxy in uscita, qualunque cosa ci sia nel .env.
  DOH_URL: "",
  OUTBOUND_PROXY: "",
  SYNC_MDNS: "0",
  ...(record ? {} : { OUTBOUND_UA: "AniStream-e2e/1.0" }),
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  // In registrazione AniList è reale e limitato a 30 richieste/min: le pagine con
  // molte sezioni (home, task 006) impiegano minuti a caricarsi la prima volta.
  timeout: record ? 900_000 : 90_000,
  expect: { timeout: record ? 240_000 : 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Edge/Chrome hanno i codec H.264/AAC dello stream mock; il Chromium di Playwright no.
    channel: process.env.PW_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `node scripts/e2e-reset-db.mjs && pnpm build && pnpm start -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      timeout: 240_000,
      reuseExistingServer: false,
      stdout: "pipe",
      env: {
        ...common,
        PORT: String(PORT),
        DATABASE_PATH: "data/e2e.db",
        SYNC_PORT: "3290",
        SYNC_DEVICE_NAME: "e2e-A",
        PROXY_SIGNING_SECRET: randomBytes(32).toString("hex"),
      },
    },
    {
      command: `node scripts/wait-for-url.mjs http://localhost:${PORT}/login && pnpm start -p ${PORT_B}`,
      url: `http://localhost:${PORT_B}/login`,
      timeout: 300_000,
      reuseExistingServer: false,
      stdout: "pipe",
      env: {
        ...common,
        PORT: String(PORT_B),
        DATABASE_PATH: "data/e2e-b.db",
        SYNC_PORT: "3291",
        SYNC_DEVICE_NAME: "e2e-B",
        PROXY_SIGNING_SECRET: randomBytes(32).toString("hex"),
      },
    },
  ],
});
