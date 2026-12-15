import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

/**
 * Smoke test (SPEC §12) sulla build di produzione, con provider video mock e
 * AniList da fixture: nessuna chiamata di rete. Con ANILIST_RECORD=1
 * (pnpm fixtures:record) AniList è reale e le risposte finiscono in fixtures/anilist/.
 */
const PORT = 3100;
const record = process.env.ANILIST_RECORD === "1";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Edge/Chrome hanno i codec H.264/AAC dello stream mock; il Chromium di Playwright no.
    channel: process.env.PW_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node scripts/e2e-reset-db.mjs && pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/`,
    timeout: 240_000,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      PORT: String(PORT),
      DATABASE_PATH: "data/e2e.db",
      ANISTREAM_MOCK: "1",
      ANILIST_FIXTURES: record ? "0" : "1",
      ANILIST_RECORD: record ? "1" : "0",
      PROXY_SIGNING_SECRET: randomBytes(32).toString("hex"),
      NEXT_TELEMETRY_DISABLED: "1",
      NTFY_URL: "",
      ...(record ? {} : { OUTBOUND_UA: "AniStream-e2e/1.0" }),
    },
  },
});
