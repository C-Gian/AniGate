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
(da compilare)
