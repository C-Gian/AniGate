// Verifica che nessun dominio provider, né l'endpoint AniList, finisca nel bundle client.
// Uso: pnpm build && pnpm check:bundle
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const staticDir = path.join(root, ".next", "static");
if (!fs.existsSync(staticDir)) {
  console.error("Manca .next/static: esegui prima `pnpm build`.");
  process.exit(2);
}

const hostsFrom = (file, pattern) => {
  const src = fs.readFileSync(path.join(root, file), "utf8");
  return [...src.matchAll(pattern)]
    .map((m) => m[1])
    .filter(Boolean)
    .map((u) => {
      try {
        return new URL(u).host;
      } catch {
        return u;
      }
    });
};

const forbidden = [
  ...hostsFrom("src/config/providers.ts", /base:\s*"([^"]*)"/g),
  ...hostsFrom("src/config/anilist.ts", /ANILIST_ENDPOINT\s*=\s*"([^"]+)"/g),
  // Task 013: To:Tally e AniZip, solo lato server.
  ...hostsFrom("src/config/totally.ts", /(?:DEFAULT_TOTALLY_API_URL|ANIZIP_BASE_URL)\s*=\s*"([^"]+)"/g),
];

const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(js|css|html|json|txt)$/.test(entry.name)) files.push(full);
  }
};
walk(staticDir);

const hits = [];
for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  for (const host of forbidden) {
    if (content.includes(host)) hits.push(`${host} in ${path.relative(root, file)}`);
  }
}

if (hits.length > 0) {
  console.error(`Domini vietati nel bundle client:\n${hits.join("\n")}`);
  process.exit(1);
}
process.stdout.write(`OK: ${files.length} file client controllati, ${forbidden.length} domini vietati, nessuna occorrenza.\n`);
