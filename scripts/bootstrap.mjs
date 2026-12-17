// Avvio "a un comando" (SPEC §17 Portabilità). Lo chiamano start.cmd, start.ps1,
// start.sh e `pnpm bootstrap`. Usa solo moduli di Node: gira anche prima di
// `pnpm install`.
//
// Passi: versione di Node → pnpm → dipendenze → better-sqlite3 → .env →
// DB e migrazioni → build (se manca o è vecchia) → avvio su localhost → browser.
//
// Opzioni: --no-start (prepara tutto ma non avvia), ANIGATE_NO_BROWSER=1
// (non apre il browser), PORT (default 3000).

import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrateLegacyEnvText } from "./legacy-env.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

const args = new Set(process.argv.slice(2));
const isWindows = process.platform === "win32";
const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Output per l'utente su stdout (non log di debug: niente console.log, AGENTS.md).
const say = (text) => process.stdout.write(`${text}\n`);
const step = (msg) => say(`\n» ${msg}`);
const info = (msg) => say(`  ${msg}`);

function fail(title, lines = []) {
  console.error(`\n✖ ${title}`);
  for (const l of lines) console.error(`  ${l}`);
  console.error("");
  process.exit(1);
}

const sha256 = (...parts) => {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest("hex");
};

/**
 * Su Windows pnpm/npx/corepack sono file .cmd e vanno lanciati dalla shell: in quel
 * caso il comando diventa un'unica stringa (argomenti nostri, senza spazi). I
 * percorsi assoluti (process.execPath, che può contenere spazi) non usano la shell.
 */
function spawnArgs(cmd, cmdArgs) {
  return isWindows && !path.isAbsolute(cmd)
    ? { file: [cmd, ...cmdArgs].join(" "), argv: [], shell: true }
    : { file: cmd, argv: cmdArgs, shell: false };
}

/** Esegue un comando e restituisce { ok, out, stdout }. */
function run(cmd, cmdArgs, { inherit = false, env } = {}) {
  const sa = spawnArgs(cmd, cmdArgs);
  const r = spawnSync(sa.file, sa.argv, {
    cwd: ROOT,
    shell: sa.shell,
    stdio: inherit ? "inherit" : "pipe",
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim(), stdout: (r.stdout ?? "").trim() };
}

// 1. Node ---------------------------------------------------------------------

function checkNode() {
  step("Controllo la versione di Node");
  const wanted = fs.readFileSync(".nvmrc", "utf8").trim();
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const range = pkg.engines?.node ?? "";
  const [maj, min, pat] = process.versions.node.split(".").map(Number);
  const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const current = [maj, min, pat];
  const okRange = range
    .split(/\s+/)
    .filter(Boolean)
    .every((cond) => {
      const m = /^(>=|<=|>|<|=)?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(cond);
      if (!m) return true;
      const v = [Number(m[2]), Number(m[3] ?? 0), Number(m[4] ?? 0)];
      const c = cmp(current, v);
      return { ">=": c >= 0, "<=": c <= 0, ">": c > 0, "<": c < 0, "=": c === 0 }[m[1] ?? "="];
    });
  if (String(maj) !== wanted.replace(/^v/, "").split(".")[0] || !okRange) {
    fail(`Versione di Node non adatta: trovata ${process.versions.node}, serve Node ${wanted} (${range}).`, [
      "Come risolvere:",
      "- avvia con start.cmd / start.ps1 / ./start.sh: scaricano da soli il Node giusto in .runtime/;",
      `- oppure scarica e installa Node ${wanted} LTS da https://nodejs.org/ e riapri il terminale;`,
      "- oppure, con nvm (macOS/Linux): nvm install && nvm use   (legge .nvmrc)",
      `- oppure, con nvm-windows: nvm install ${wanted} && nvm use ${wanted}`,
      "- oppure, con fnm: fnm install && fnm use",
      "Poi rilancia lo script di avvio.",
    ]);
  }
  const portable = path.relative(path.join(process.cwd(), ".runtime"), process.execPath);
  const where = portable && !portable.startsWith("..") && !path.isAbsolute(portable) ? ", portabile in .runtime/node" : "";
  info(`Node ${process.versions.node}${where} (richiesto ${wanted}, ${range}) ✓`);
}

// 2. pnpm ---------------------------------------------------------------------

function resolvePnpm() {
  step("Rendo disponibile pnpm");
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const version = /^pnpm@(\d+\.\d+\.\d+)/.exec(pkg.packageManager ?? "")?.[1];
  if (!version) fail("Campo packageManager mancante o non valido in package.json.");
  const env = { COREPACK_ENABLE_DOWNLOAD_PROMPT: "0", COREPACK_ENABLE_STRICT: "0" };
  const candidates = [
    { label: "pnpm già installato", cmd: "pnpm", pre: [] },
    { label: "corepack (incluso in Node, senza permessi di amministratore)", cmd: "corepack", pre: [`pnpm@${version}`] },
    { label: `npx pnpm@${version}`, cmd: "npx", pre: ["--yes", `pnpm@${version}`] },
  ];
  for (const c of candidates) {
    const r = run(c.cmd, [...c.pre, "--version"], { env });
    // Solo stdout: al primo uso corepack scrive "Downloading…" su stderr.
    if (r.ok && r.stdout.split(/\r?\n/).pop()?.trim() === version) {
      info(`pnpm ${version} tramite ${c.label} ✓`);
      return { cmd: c.cmd, pre: c.pre, env };
    }
  }
  fail(`Non riesco a ottenere pnpm ${version}.`, [
    "Ho provato: pnpm nel PATH, corepack e npx. Servono una connessione a internet",
    "(solo la prima volta, per scaricare pnpm) e un'installazione di Node completa (con npm).",
    `In alternativa installa pnpm a mano: npm install -g pnpm@${version}`,
  ]);
}

// 3. Dipendenze ---------------------------------------------------------------

const INSTALL_STAMP = path.join("node_modules", ".anigate-install");

function ensureDependencies(pnpm) {
  step("Controllo le dipendenze");
  const want = sha256(fs.readFileSync("pnpm-lock.yaml"), fs.readFileSync("package.json"), process.versions.node);
  const have = fs.existsSync(INSTALL_STAMP) ? fs.readFileSync(INSTALL_STAMP, "utf8").trim() : "";
  if (want === have) {
    info("già installate e allineate al lockfile ✓");
    return;
  }
  info(fs.existsSync("node_modules") ? "lockfile cambiato: reinstallo" : "mancano: installo");
  const r = pnpm(["install", "--frozen-lockfile"], { inherit: true });
  if (!r.ok) {
    fail("pnpm install --frozen-lockfile non è riuscito.", [
      "Controlla la connessione a internet e i messaggi qui sopra, poi rilancia.",
    ]);
  }
  fs.writeFileSync(INSTALL_STAMP, want);
}

// 4. better-sqlite3 -----------------------------------------------------------

function checkSqlite() {
  step("Controllo better-sqlite3 (binario precompilato)");
  const r = run(process.execPath, [
    "-e",
    "const D=require('better-sqlite3');const d=new D(':memory:');d.prepare('select 1').get();d.close()",
  ]);
  if (!r.ok) {
    fail(`better-sqlite3 non si carica su ${process.platform}-${process.arch} con Node ${process.versions.node}.`, [
      "Il pacchetto include binari precompilati per Windows, macOS e Linux (x64 e arm64).",
      "Se il tuo sistema non è tra questi, o se Node non è la versione indicata in .nvmrc,",
      "il modulo non può funzionare: usa Node 24 su uno di quei sistemi.",
      "Se il problema persiste cancella la cartella node_modules e rilancia lo script.",
      "Dettaglio dell'errore:",
      ...r.out.split(/\r?\n/).slice(0, 6),
    ]);
  }
  info("caricato ✓");
}

// 5. .env ---------------------------------------------------------------------

function migrateLegacyEnvKeys() {
  const text = fs.readFileSync(".env", "utf8");
  const next = migrateLegacyEnvText(text);
  if (next === text) return false;
  fs.writeFileSync(".env", next);
  return true;
}

function ensureEnv() {
  step("Controllo il file .env");
  if (fs.existsSync(".env")) {
    if (migrateLegacyEnvKeys()) info(".env aggiornato al nome AniGate ✓");
    else info(".env già presente: non lo modifico ✓");
  } else {
    const template = fs.readFileSync(".env.example", "utf8");
    const filled = template
      .replace(/^PROXY_SIGNING_SECRET=[^\r\n]*$/m, `PROXY_SIGNING_SECRET=${randomBytes(32).toString("hex")}`)
      .replace(/^OUTBOUND_UA=[ \t]*$/m, `OUTBOUND_UA=${DEFAULT_UA}`);
    fs.writeFileSync(".env", filled, { flag: "wx" });
    info("creato da .env.example con un segreto casuale nuovo ✓");
  }
  process.loadEnvFile(".env");
}

// 6. DB -----------------------------------------------------------------------

function ensureDatabase() {
  step("Creo il DB e applico le migrazioni");
  const r = run(process.execPath, ["scripts/migrate.mjs"], { inherit: true });
  if (!r.ok) fail("Le migrazioni del DB non sono riuscite (vedi sopra).");
}

// 7. Build --------------------------------------------------------------------

const BUILD_STAMP = path.join(".next", "anigate-build");
const BUILD_INPUTS = ["src", "public", "next.config.ts", "package.json", "pnpm-lock.yaml", "tsconfig.json", "postcss.config.mjs"];

function hashTree() {
  const h = createHash("sha256");
  const walk = (p) => {
    if (!fs.existsSync(p)) return;
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p).sort()) walk(path.join(p, name));
    } else {
      h.update(p.split(path.sep).join("/"));
      h.update("\0");
      h.update(fs.readFileSync(p));
      h.update("\0");
    }
  };
  for (const p of BUILD_INPUTS) walk(p);
  return h.digest("hex");
}

function ensureBuild(pnpm) {
  step("Controllo la build di produzione");
  const want = hashTree();
  const hasBuild = fs.existsSync(path.join(".next", "BUILD_ID"));
  const have = fs.existsSync(BUILD_STAMP) ? fs.readFileSync(BUILD_STAMP, "utf8").trim() : "";
  if (hasBuild && want === have) {
    info("aggiornata ✓");
    return;
  }
  info(hasBuild ? "sorgenti cambiati: rifaccio la build" : "manca: la creo (qualche minuto la prima volta)");
  const r = pnpm(["build"], { inherit: true });
  if (!r.ok) fail("La build non è riuscita (vedi sopra).");
  fs.writeFileSync(BUILD_STAMP, want);
}

// 8. Avvio --------------------------------------------------------------------

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, "localhost", () => srv.close(() => resolve(true)));
  });
}

async function waitUp(url, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(3_000) });
      if (res.status > 0) return true;
    } catch {
      // non ancora pronto
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function openBrowser(url) {
  if (process.env.ANIGATE_NO_BROWSER === "1") return;
  const [cmd, cmdArgs] = isWindows
    ? ["cmd", ["/c", "start", '""', url]]
    : process.platform === "darwin"
      ? ["open", [url]]
      : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, cmdArgs, { stdio: "ignore", detached: true, shell: false, windowsVerbatimArguments: isWindows });
    child.on("error", () => info(`apri tu il browser su ${url}`));
    child.unref();
  } catch {
    info(`apri tu il browser su ${url}`);
  }
}

async function start(pm) {
  const port = Number(process.env.PORT || 3000);
  const url = `http://localhost:${port}`;
  step(`Avvio AniGate su ${url} (solo localhost)`);
  if (!(await portFree(port))) {
    fail(`La porta ${port} è già occupata.`, [
      "Forse AniGate è già avviato: apri il browser su quell'indirizzo.",
      "Altrimenti chiudi il programma che usa la porta, o scegli un'altra porta con la variabile PORT.",
    ]);
  }
  // Il server resta in primo piano: Ctrl+C lo chiude.
  const sa = spawnArgs(pm.cmd, [...pm.pre, "start"]);
  const child = spawn(sa.file, sa.argv, {
    cwd: ROOT,
    shell: sa.shell,
    stdio: "inherit",
    env: { ...process.env, ...pm.env, PORT: String(port) },
  });
  child.on("exit", (code) => process.exit(code ?? 0));
  if (await waitUp(url, 60_000)) {
    info(`pronto: ${url}  (Ctrl+C per fermare)`);
    openBrowser(url);
  } else {
    info(`il server non risponde ancora: prova ad aprire ${url} tra poco`);
  }
}

// -----------------------------------------------------------------------------

checkNode();
const pm = resolvePnpm();
const pnpm = (pnpmArgs, opts = {}) => run(pm.cmd, [...pm.pre, ...pnpmArgs], { ...opts, env: { ...pm.env, ...opts.env } });
ensureDependencies(pnpm);
checkSqlite();
ensureEnv();
fs.mkdirSync("data", { recursive: true });
ensureDatabase();
ensureBuild(pnpm);

if (args.has("--no-start")) {
  step("Pronto. Avvio saltato (--no-start).");
} else {
  await start(pm);
}
