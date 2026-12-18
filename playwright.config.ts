import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

/**
 * Un solo smoke test (SPEC §12) sulla build di produzione, con provider video
 * mock. AniList è quello vero, contattato solo dal server: il browser parla
 * solo con localhost. DoH e proxy in uscita restano quelli del .env: le
 * richieste verso localhost non passano mai da lì (src/server/http.ts).
 * Task 013: To:Tally finto in memoria sullo stesso server (TOTALLY_FAKE=1).
 */
const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  // AniList reale e limitato (~30 richieste/min): la prima apertura della home può essere lenta.
  timeout: 180_000,
  expect: { timeout: 60_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Edge/Chrome hanno i codec H.264/AAC dello stream mock; il Chromium di Playwright no.
    channel: process.env.PW_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node scripts/e2e-reset-db.mjs && pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      ANIGATE_MOCK: "1",
      NEXT_TELEMETRY_DISABLED: "1",
      OUTBOUND_UA: "AniGate-e2e/1.0",
      PORT: String(PORT),
      DATABASE_PATH: "data/e2e.db",
      // Task 013: finto To:Tally in memoria (src/app/api/fake-totally), sullo stesso server.
      TOTALLY_FAKE: "1",
      TOTALLY_API_URL: `http://localhost:${PORT}/api/fake-totally`,
      PROXY_SIGNING_SECRET: randomBytes(32).toString("hex"),
    },
  },
});
