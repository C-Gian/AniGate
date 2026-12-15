# Task 004: Node.js installato in automatico (runtime portabile)

## Problema
Su un PC senza Node.js, start.cmd si ferma con "Node.js non è installato".
Il requisito del prof dice che chi clona la repo deve poterla avviare senza
preparare nulla a mano. Quindi anche Node va gestito dallo script.

## Passi
1. Se Node manca, o ha una versione diversa da quella in .nvmrc (24), gli script
   start.cmd / start.ps1 / start.sh:
   - scaricano la build ufficiale di Node 24 da nodejs.org/dist (zip per
     Windows, tar.xz per macOS e Linux), scegliendo sistema operativo e
     architettura giusti (x64/arm64);
   - verificano il file con SHASUMS256.txt ufficiale; se il controllo
     fallisce, si fermano con un messaggio chiaro;
   - lo estraggono in ./.runtime/node/ (ignorata da git), senza permessi di
     amministratore e senza toccare il PATH di sistema;
   - lo usano solo per questa app (PATH valido solo per il processo).
2. La versione esatta di Node è fissata in un file della repo (es. .node-version
   = 24.x.y), così tutti i PC usano la stessa.
3. Agli avvii successivi riusa ./.runtime senza scaricare di nuovo.
   Se esiste già un Node di sistema con la versione giusta, usa quello.
4. pnpm viene poi abilitato con il Node portabile (corepack o npx, come ora).
5. Messaggi chiari in italiano per ogni passo (download, verifica, estrazione)
   e per gli errori (niente rete, spazio su disco, checksum).
6. README: "Requisiti: solo git (oppure scarica lo ZIP della repo)".
7. Aggiorna la SPEC §17 Portabilità.

## Criteri di accettazione
- Su un Windows senza Node, un doppio clic su start.cmd scarica Node, installa
  tutto e avvia l'app.
- Il secondo avvio non scarica nulla.
- Con Node di sistema alla versione giusta, .runtime non viene creato.
- lint, typecheck, test, build, check:bundle e test:e2e passano.

## Esito

### Decisioni prese prima di iniziare (domande all'umano, 2026-12-15)
- "Versione giusta" (1a): un Node di sistema va bene se è della serie di `.nvmrc` (24); `.node-version` = `24.24.0` (ultima 24 LTS su nodejs.org al 2026-12-15) è la versione esatta che gli script scaricano.
- Verifica del criterio "Windows senza Node" con una simulazione: `start.cmd` lanciato con un PATH senza Node, npm, pnpm e corepack. La prova su un PC davvero senza Node la fa l'umano sul portatile.
- Proposte approvate: solo strumenti del sistema (nessuna dipendenza nuova); niente build ufficiale (musl, 32 bit) = messaggio; verifica con `SHASUMS256.txt` in HTTPS, senza firma GPG; `start.sh` in Git Bash passa a `start.ps1`; `.runtime/` esclusa da git, ESLint e TypeScript; `.nvmrc` resta `24`.

### Fatto
- `.node-version` (24.24.0). `.runtime/` in `.gitignore`, nelle esclusioni di ESLint e in `tsconfig.json`.
- `start.ps1` (quindi anche `start.cmd`): Node di sistema della serie 24 → lo usa; altrimenti `.runtime\node` della versione esatta → lo usa; altrimenti scarica `node-v24.24.0-win-<x64|arm64>.zip` e `SHASUMS256.txt` da nodejs.org/dist, confronta lo SHA-256, estrae in una cartella temporanea e la sposta in `.runtime\node`, controlla `node -v`. Il PATH cambia solo per il processo. Output in UTF-8.
- `start.sh`: lo stesso su macOS e Linux con `node-v24.24.0-<darwin|linux>-<x64|arm64>.tar.xz` (curl o wget, sha256sum o shasum, tar -xJf); Rosetta → arm64; musl e 32 bit → messaggio; in Git Bash/MSYS/Cygwin passa a `start.ps1`.
- Messaggi in italiano per ogni passo (cerco, scarico, verifico, estraggo) e per gli errori: niente rete, risposta HTTP di errore, checksum diverso, spazio su disco (300 MB liberi prima del download; disco pieno durante download/estrazione), strumenti mancanti, sistema non supportato. Le cartelle temporanee vengono sempre cancellate.
- `ANISTREAM_NODE_MIRROR` (facoltativa): base alternativa a nodejs.org/dist (mirror aziendali); usata anche nelle prove degli errori. Il file resta verificato con lo `SHASUMS256.txt` del mirror.
- `scripts/bootstrap.mjs`: corregge un difetto emerso con il Node portabile. Al primo download corepack scrive "Downloading…" su stderr e il controllo della versione leggeva stdout+stderr: corepack veniva scartato e si ripiegava su npx. Ora legge solo stdout. Mostra anche "portabile in .runtime/node" e, se Node è sbagliato, suggerisce gli script di avvio.
- README: "Requisiti: solo git (oppure lo ZIP della repo)", Node portabile, `sh start.sh` dallo ZIP, firewall con `.runtime\node\node.exe`. SPEC §15, §16 e §17 aggiornate.

### Verificato (2026-12-15, Windows 10 x64, Node di sistema 24.14.1)
- `pnpm lint` ok; `pnpm typecheck` ok; `pnpm test` 15 file, 133 test ok; `pnpm build` ok; `pnpm check:bundle` ok; `pnpm test:e2e` 8/8 ok. Lint e typecheck ok anche in un clone con `.runtime/` presente; `.runtime/` non compare in `git status`.
- **Windows senza Node (simulato):** clone pulito, PATH senza Node/npm/pnpm/corepack, cache di corepack vuota, `start.cmd` → scarica Node 24.24.0 (36,1 MB) da nodejs.org, SHA-256 corrisponde, estrae in `.runtime\node`, installa le dipendenze, crea `.env` e DB, fa la build e avvia: `/login` 200 dopo 58 s.
- **Secondo avvio** (stesso PATH senza Node): "Node portabile v24.24.0 già presente", nessun download (`node.exe` non riscritto, nessuna cartella temporanea), pnpm tramite corepack con cache vuota, app pronta in 6 s.
- **Node di sistema giusto:** clone pulito con Node 24.14.1 nel PATH, `start.cmd --no-start` → usa quello di sistema, `.runtime` non creata.
- `.runtime\node` di un'altra versione (`.node-version` = 24.23.0 di prova) → sostituita con download reale e verifica.
- Errori (Windows, con un mirror locale di prova): checksum diverso → messaggio con atteso/trovato, niente in `.runtime\node`, nessun residuo; risposta 404 → messaggio; porta chiusa (niente rete) → messaggio.
- `./start.sh` in Git Bash: passa a `start.ps1` sia con Node di sistema sia senza Node nel PATH (riusa `.runtime`).
- Ramo macOS/Linux di `start.sh` simulato in Git Bash (`uname` finto = Linux x86_64, PATH senza Node): download reale di `node-v24.24.0-linux-x64.tar.xz`, SHA-256 corrisponde, estratto in `.runtime/node` (`bin/node` = ELF Linux x86-64); poi "Il Node estratto non parte", atteso su Windows. Checksum diverso e niente rete → messaggi corretti.

### Non verificato / dubbi aperti
- Un Windows davvero senza Node: solo simulato togliendo Node dal PATH (accordato; prova vera dell'umano sul portatile). Lo store di pnpm del PC era già popolato, quindi l'installazione delle dipendenze qui è stata più veloce che su un PC nuovo.
- `start.sh` su macOS e Linux reali: provato solo il ramo simulato in Git Bash; il Node Linux scaricato non si può eseguire su Windows. Non provati Rosetta, musl, wget e shasum.
- Windows arm64: stessa logica con lo zip `win-arm64`, non provato.
- Spazio su disco esaurito: controllo e messaggi scritti ma non provati con un disco pieno vero.
- La firma GPG di `SHASUMS256.txt` non si verifica: l'integrità si basa su HTTPS verso nodejs.org.
- Firewall: con il Node portabile Windows chiede il permesso per `.runtime\node\node.exe` (vedi README).
