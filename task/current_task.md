# Task 003: Repo "confezionata", account e sync in rete locale

## Requisito (dal prof, fondamentale)
Chi clona la repo su un qualsiasi PC (Windows, macOS, Linux) deve poter avviare
l'app su localhost con un solo comando, senza preparare nulla a mano.
Nulla deve essere legato al dispositivo su cui è stato sviluppato.
Punti extra: anche il database deve essere portabile.

## Passi
1. Avvio con un comando, con script per ogni sistema:
   `start.cmd` (Windows, doppio clic), `start.ps1`, `start.sh` (macOS e Linux).
   Lo script:
   - controlla che la versione di Node sia quella indicata in `.nvmrc` e `engines`;
     se è sbagliata, spiega chiaramente cosa fare;
   - rende disponibile pnpm senza permessi di amministratore
     (corepack se funziona, altrimenti `npx pnpm@<versione fissata>`);
     la versione è fissata nel campo `packageManager`;
   - installa le dipendenze se mancano o se il lockfile è cambiato
     (`pnpm install --frozen-lockfile`);
   - crea `.env` da `.env.example` se manca e genera i segreti in modo casuale;
     non sovrascrive mai un `.env` già presente;
   - crea il DB e applica le migrazioni;
   - fa la build se manca o se è vecchia, poi avvia su http://localhost:3000
     (solo localhost) e apre il browser.
   Aggiungi anche un comando `pnpm setup` che fa le stesse cose,
   per chi ha già pnpm.
2. Niente percorsi assoluti o legati al PC: il DB e la cache stanno in `./data/`
   (ignorata da git). La cartella viene creata da sola.
3. better-sqlite3: verifica che si installi con i binari precompilati sulle
   versioni di Node supportate. Se fallisce, lo script deve mostrare un
   messaggio chiaro.
4. Account e sincronizzazione in rete locale (punti extra, requisito del prof):
   Scenario: l'utente usa l'app sul PC fisso, poi apre l'app sul portatile della
   stessa rete di casa, entra con lo stesso account e ritrova ESATTAMENTE la stessa
   situazione (watchlist, continua a guardare, progresso, cronologia, notifiche
   lette/non lette, impostazioni), come se il sito fosse ospitato su un server.
   - Account locali: registrazione e login (password con hash argon2 o scrypt,
     sessione con cookie httpOnly di sessione, non persistente). Tutti i dati
     utente sono legati all'account.
   - Ogni installazione resta autonoma (DB SQLite locale, browser solo verso localhost).
   - Sync tra server: un servizio di sync, separato dall'app, ascolta sulla
     rete locale su una porta dedicata ed espone SOLO le API di sync, con
     autenticazione. L'app web resta solo su localhost.
   - Scoperta dei dispositivi: mDNS/DNS-SD sulla LAN, con un campo in
     Impostazioni per inserire l'IP a mano se mDNS non funziona.
   - Associazione: la prima volta i due dispositivi si associano con un codice
     mostrato in Impostazioni; dopo, ogni richiesta è firmata (HMAC con chiave
     condivisa). Solo indirizzi della rete privata, mai internet.
   - Dati: ID UUID, updated_at e device_id su ogni riga utente; le cancellazioni
     diventano "tombstone". Unione dei conflitti: vince l'ultima modifica;
     per il progresso vince il timestamp più recente.
   - Sincronizza all'avvio, al login, ogni 30 s quando l'altro dispositivo è
     raggiungibile e subito dopo ogni modifica. Funziona anche offline e
     recupera quando torna la connessione.
   - Gli account si sincronizzano: un account creato sul fisso permette
     di entrare anche sul portatile.
   - La cache AniList ed episodi NON si sincronizza, perché si ricostruisce da sola.
   - Export/import JSON in Impostazioni come backup.
   - Impostazioni: elenco dei dispositivi associati, ultimo sync, pulsante "Sincronizza ora".
   - Test: due istanze su porte diverse con due DB; una modifica su A compare su B,
     e i conflitti si risolvono come indicato.

## Vincoli
L'eccezione LAN per il solo servizio di sync è APPROVATA dal prof: documentala nella SPEC.
Restano validi tutti i vincoli della SPEC (solo localhost, nessun segreto nei commit).
Aggiorna la SPEC con le nuove sezioni "Portabilità" e "Account e sync", spiegando l'eccezione LAN (solo per il servizio di sync).

## Criteri di accettazione
- Su un clone pulito, `start.cmd` (Windows) e `./start.sh` avviano l'app senza passaggi manuali.
- Due PC della stessa rete, con lo stesso account, mostrano la stessa watchlist, lo stesso "continua a guardare" e le stesse notifiche entro pochi secondi da una modifica.
- Il browser chiama sempre solo localhost; solo il servizio di sync parla con la LAN.
- La CI resta fuori da questo task.

## Esito

### Decisioni prese prima di iniziare (domande all'umano, 2026-12-15)
- PR #2 (task 002) unita in `main`; da ora si lavora su `main`, commit piccoli `task-NNN: …` (AGENTS.md aggiornato).
- Account locali approvati dal prof: SPEC §2 e §14 aggiornate (account privati, nessuna funzione community).
- Dipendenza nuova: `bonjour-service` (mDNS). Password con scrypt di `node:crypto`. Server di sync nello stesso processo, sulla sua porta LAN.
- `pnpm setup` è un comando di pnpm (modifica PATH e shell): il comando del progetto è `pnpm bootstrap`.
- Node 24 (`.nvmrc` = 24, `engines` = `>=24 <25`). `user_settings` sincronizzata (qualità preferita, autoplay, sottotitoli). Dati esistenti al primo account registrato.
- Notifiche con UUIDv5, associazione X25519 + HMAC, hash della build, `.env` generato, firewall nel README.

### Fatto
- Avvio a un comando: `start.cmd`, `start.ps1`, `start.sh`, `pnpm bootstrap` → `scripts/bootstrap.mjs`: Node da `.nvmrc`/`engines` con istruzioni se sbagliato; pnpm senza admin (PATH → corepack → npx); `pnpm install --frozen-lockfile` se mancano o cambia il lockfile; controllo di better-sqlite3 con messaggio chiaro; `.env` da `.env.example` con segreto casuale, mai sovrascritto; DB e migrazioni; build se manca o è vecchia; avvio su http://localhost:3000 e browser.
- Portabilità: solo percorsi relativi, DB e cache in `./data/` (creata da sola, ignorata da git); better-sqlite3 13.2 contiene già i binari per Windows/macOS/Linux x64 e arm64 (nessuna compilazione).
- Account: registrazione, login, logout; scrypt; cookie di sessione httpOnly non persistente; tutte le pagine e le server action legate all'account; dati legacy al primo account (migrazione 0001).
- Sync LAN: server separato sulla porta `SYNC_PORT` (3210) con solo `/sync/v1/hello`, `/pair`, `/exchange`; solo IP privati; mDNS + IP manuale; associazione con codice (X25519 + HKDF), richieste e risposte firmate HMAC, corpo AES-256-GCM, anti-replay; UUID, `updated_at`, `device_id`, tombstone; vince l'ultima modifica (progresso: timestamp più recente); sync all'avvio, al login, ogni 30 s, dopo ogni modifica, quando mDNS rivede il dispositivo; offline con ripresa; account sincronizzati; cache AniList/episodi non sincronizzate; pagina `/pair` per un PC nuovo senza account; le pagine si aggiornano da sole quando arrivano dati.
- Impostazioni: preferenze, questo dispositivo, dispositivi associati con ultimo sync ed errore, "Sincronizza ora", codice di associazione, associazione per dispositivo trovato o IP, export/import JSON.
- SPEC: §1, §2 (eccezione LAN e account), §3, §5, §9, §10, §11, §12, §14, §15, §16 e nuove §17 Portabilità e §18 Account e sync. README con avvio e firewall.

### Verificato (2026-12-15, Windows 10, Node 24.14.1, pnpm 12.29.0)
- `pnpm lint` ok; `pnpm typecheck` ok; `pnpm test` 15 file, 133 test ok; `pnpm build` ok; `pnpm check:bundle` ok; `pnpm test:e2e` 8/8 ok.
- Test "due istanze" (Vitest): due DB, due server di sync reali su due porte; modifica su A → B e viceversa (account, watchlist, progresso, cronologia, continua a guardare, notifiche lette, preferenze), tombstone, paginazione, conflitti, offline e ripresa, sicurezza (codice errato/scaduto, firme, replay, solo API di sync).
- E2E con due istanze dell'app (3100 e 3101, due DB): associazione da `/pair`, login su B con l'account creato su A, watchlist / continua a guardare / preferenze uguali entro 10 s in entrambi i versi; il browser chiama solo localhost, nessuna violazione CSP.
- Clone pulito con `start.cmd`: installazione, `.env` (segreto di 64 caratteri esadecimali), DB, build, avvio, `/login` 200, sync in ascolto. Secondo avvio con `start.ps1`: salta installazione e build, `.env` invariato.
- Clone pulito con `./start.sh` **in Git Bash su Windows** (non su macOS/Linux reali): stesso risultato.
- Messaggi d'errore provati: Node di versione sbagliata (`start.sh` e bootstrap), pnpm sbagliato → corepack, corepack rotto → npx, tutto rotto → messaggio; binario di better-sqlite3 mancante → messaggio.
- mDNS reale: due istanze con `SYNC_MDNS=1` si vedono a vicenda sull'IP di rete (192.168.x.x). App raggiungibile solo su localhost (`[::1]:3100`, l'IP LAN rifiuta), sync su `0.0.0.0:3290`, altri percorsi 404.
- Migrazione 0001 provata su una copia del DB reale: i dati esistenti passano a `legacy_*`, nessuna violazione di foreign key.

### Non verificato / dubbi aperti
- Due PC fisici diversi: provato solo con due istanze sulla stessa macchina (accordato).
- `start.sh` su macOS e Linux reali: provato solo con Git Bash su Windows (accordato).
- Notifiche nell'e2e: il job delle uscite parte dopo 1 minuto e dipende dalla fixture AniList, quindi la sync delle notifiche è coperta dai test Vitest a due istanze, non dall'e2e.
- Firewall: con l'eccezione LAN, al primo avvio Windows chiede di consentire Node sulle reti private (spesso serve un amministratore). Senza permesso l'app funziona ma il PC non è raggiungibile. Documentato nel README.
- La regola "vince l'ultima modifica" dipende dagli orologi dei PC; le firme tollerano 5 minuti di differenza, oltre la sync si ferma con un errore chiaro.
- CI fuori da questo task (SPEC §16).
