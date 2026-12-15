// Rigenera le fixture AniList (fixtures/anilist/*.json) eseguendo gli smoke test
// contro AniList reale con ANILIST_RECORD=1. Le fixture si committano.
// Uso: pnpm fixtures:record   (richiede rete e OUTBOUND_UA nel .env)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), "fixtures", "anilist");
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });

const result = spawnSync("pnpm exec playwright test", {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, ANILIST_RECORD: "1" },
});

const written = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
process.stdout.write(`\nFixture scritte: ${written.length}\n${written.map((f) => `  ${f}`).join("\n")}\n`);
process.exit(result.status ?? 1);
