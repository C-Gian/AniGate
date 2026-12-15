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
(da compilare)
