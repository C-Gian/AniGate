# Task 017: pagina dettaglio, player rifatto, errori e log, carousel nuovo, indagine HLS

Si lavora direttamente su `main`. Requisiti SPEC e AGENTS validi alla lettera; contratto
To:Tally in `docs/contratto_totally.md`. Niente nuove dipendenze senza chiedere. Il
browser parla solo con localhost. Task lungo: fai i punti nell'ordine, **l'indagine HLS
(punto 11) per ultima**.

## REGOLA 0: main
1. `git status`: modifiche non committate = di Gian, **fermati e chiedi** (tranne
   `task/current_task.md`, che è questo file: lascialo com'è).
2. `git switch main`, `git pull --ff-only`. Niente branch.
3. Un commit per punto, solo file tuoi (`git add <file>`, mai `git add .`/`-A`); SPEC
   allineata in un commit a parte alla fine. Alla fine `git push`.

## REGOLA 1
Non toccare l'adapter mock, `/api/mock/*`, provider e `src/config/providers.ts`, `.env`.
Adapter e proxy solo se l'indagine del punto 11 trova lì il problema (spiegalo
nell'Esito). Niente refactor fuori dai punti.

---

## 1. Lista episodi centrata su quello in visione
Nella pagina watch, all'apertura e a ogni cambio episodio la lista episodi scorre (dentro
il suo contenitore, non la pagina) fino a mostrare l'episodio corrente al centro e lo
evidenzia. Se la lista è divisa in blocchi/pagine (es. 1–100), si apre sul blocco giusto.

## 2. Pagina di dettaglio dell'anime
Oggi `/anime/[anilistId]` fa solo redirect al player. Diventa una **pagina di dettaglio**:
- in alto: banner, copertina, titolo, punteggio, stato, formato, anno, episodi, generi,
  studio, sinossi (le info che oggi stanno nella scheda sotto il player); stato in lista
  (menu "Aggiungi alla lista") e pulsante principale **"Guarda"** (riprende da Continue
  watching se c'è, altrimenti episodio 1; testo "Riprendi Ep. N" o "Guarda Ep. 1");
- **Stagioni e correlati** (i riquadri di oggi);
- **Episodi disponibili**: griglia/lista degli episodi usciti (task 016) con numero, stato
  visto e progresso; clic su un episodio → `/watch/<id>/<n>`;
- prossimo episodio (stile del task 016) se in corso.
Navigazione:
- clic su qualsiasi card/elemento (home, ricerca, watchlist, correlati, notifiche) →
  **pagina di dettaglio**;
- carousel: **"More Info"** → dettaglio; **"Watch Now"** → player (ripresa o episodio 1);
- sezione **"Latest episodes"** (ultimi episodi usciti) → direttamente
  `/watch/<id>/<ultimo episodio uscito>`;
- Continue watching → resta diretto al player, all'episodio e secondo salvati.
La pagina watch tiene la sua parte info compatta con un link "Dettagli" alla pagina nuova.

## 3. Bug: i controlli non spariscono dopo i tasti
Dopo aver usato i tasti (frecce, spazio, j/l, ecc.) i controlli restano visibili finché
non si mette in pausa e si riprende. Ogni pressione di tasto deve **riavviare** il timer
di inattività come il movimento del mouse; i controlli spariscono dopo lo stesso tempo di
sempre se il video va. Verifica anche dopo clic sui pulsanti (focus che resta su un
pulsante non deve tenerli accesi: il focus visibile da tastiera sì, il focus da mouse no).

## 4. Server e riga sotto il player come continuazione della card
Riferimento: allegato 1 (screenshot di Gian), solo come disposizione:
- **I server escono dal player** (niente più menu server dentro i controlli).
- Sotto i controlli del player, **dentro la stessa card** (stesso sfondo scuro, angoli
  arrotondati solo in fondo, nessuno spazio tra video e riga, bordo continuo), una
  **barra sottile** con: Auto play, Auto next, Auto skip, Precedente, Successivo
  (task 016) a sinistra; "Prossimo episodio" (task 016) a destra. Icone piccole + testo,
  separatori verticali sottili tra i gruppi.
- Sotto la card, una **riga server**: a sinistra "Stai guardando l'episodio N" in grassetto
  e sotto, piccolo e maiuscolo attenuato, "Cambia server se il collegamento non è
  stabile"; a destra i server come pulsanti a pillola ("SERVER 1", "SERVER 2"…, quello
  attivo evidenziato) e, se il provider li distingue, il selettore SUB/DUB a pillola
  doppia. Usa i nomi/sorgenti che il codice già ha; niente provider nuovi.

## 5. Timeline del player
La barra di avanzamento è troppo spessa e con contorni brutti: diventa **sottile**
(circa 4 px, 6 px al passaggio del mouse), **senza bordo/contorno**, angoli arrotondati,
parte guardata nel colore principale del tema, parte caricata (buffer) grigio chiaro,
resto grigio scuro; pallino visibile solo al passaggio del mouse/trascinamento. Le
evidenziazioni di opening/ending (se ci sono) restano come segmenti sottili.

## 6. Controlli del player
- **CC** come icona a sé stante nella barra (apre direttamente la scelta dei sottotitoli,
  con "Off"), non più solo dentro le impostazioni.
- I pulsanti **indietro/avanti** vanno **a destra**, nel gruppo con CC, impostazioni, PiP,
  schermo intero (come nell'allegato 1), e saltano di **5 secondi** (icone con "5").
- Frecce sinistra/destra e j/l: anche loro ±5 s. Una sola costante (`SEEK_STEP = 5`).

## 7. Errori dentro il player
- **Errore bloccante** (la riproduzione si interrompe o non parte): overlay **al centro del
  player**, sopra il video oscurato: icona, messaggio breve e comprensibile, pulsanti
  "Riprova" (riprende dal secondo in cui era) e "Cambia server". Niente più riga di
  errore sotto il player.
- **Errore non bloccante** (es. To:Tally non raggiungibile, scrittura in coda, sottotitoli
  non caricati): **notifica piccola in alto a destra dentro il player**, che sparisce da
  sola dopo qualche secondo (o con la X), impilabile, senza fermare il video.
- Fuori dal player gli errori non bloccanti restano dove sono oggi.

## 8. Pagina Log (solo problemi)
- Nuova tabella SQLite `app_log` (migrazione nuova): `id`, `at` (UTC), `level` (`warn` |
  `error`), `source` (`server` | `client`), `area` (es. `player`, `totally`, `proxy`,
  `anilist`, `provider`), `message`, `detail` (JSON breve: codice HTTP, URL **senza**
  query sensibili, anime/episodio, server usato). Solo **warn ed error**: niente log di
  operazioni riuscite. Mai token, password, cookie, header `Authorization`, URL firmati
  completi.
- Scrivono nel log: gli errori già loggati con `console.warn/error` lato server (una
  funzione unica, es. `logProblem(area, message, detail)`, che fa console + tabella), e gli
  errori del player lato client tramite una server action locale (rate limit semplice: max
  30 al minuto, messaggi uguali ravvicinati accorpati con un contatore).
- Pulizia: si tengono gli ultimi 7 giorni e al massimo 2.000 righe.
- Pagina **Impostazioni → Log** (`/settings/logs`): elenco dal più recente, filtro per
  livello e area, dettaglio espandibile, pulsante "Copia" (testo da incollare in chat) e
  "Svuota log". Disponibile anche fuori da dev.

## 9. Cambio server/sorgente: ripresa esatta
Cambiando server, sorgente, SUB/DUB o qualità, il video riprende **dallo stesso secondo**
(e nello stesso stato play/pausa, stessa velocità e sottotitoli). Vale anche per il
"Riprova" del punto 7 e per il recupero automatico del punto 11.

## 10. Carousel della home come l'allegato 2
Riferimento: allegato 2 (screenshot di Gian). Rifallo con questa disposizione, usando i
dati AniList che abbiamo e i font/colori del nostro tema (niente loghi o asset presi da
altri siti):
- hero **più alto** di oggi, immagine banner a tutta larghezza con sfumatura scura da
  sinistra e dal basso per leggere il testo;
- in alto a sinistra il **titolo** molto grande (peso 800, 2 righe al massimo; AniList non
  ha loghi del titolo, quindi testo);
- riga meta con pillole piccole: ★ punteggio su 10 (es. 8.7 da 87), stato (pillola verde
  con pallino per "In corso"), formato, anno, numero episodi, poi i generi (max 3) come
  pillole grigie arrotondate; separatore verticale sottile tra meta e generi;
- sinossi in testo chiaro, massimo 3 righe con "…", larghezza massima circa 720 px;
- due pulsanti grandi a pillola: **"Watch Now"** bianco con testo nero e icona play, e
  **"More Info"** scuro semitrasparente con bordo sottile e icona "i" (punto 2);
- spaziature generose come nell'allegato; su telefono testo e pulsanti si riducono e la
  sinossi va a 2 righe.

## 11. Indagine seria sulla riproduzione HLS (alla fine)
**Segnalazione di Gian:** episodio dal mock del professore, durata circa 23:40, a circa
20:51 si blocca con questo errore: `Playback failed (fragLoadTimeOut)`. Su quel PC poi non riparte più; da un altro PC, stesso
account, riprendendo da Continue watching allo stesso secondo, parte. Era già successo, e
si era risolto invalidando la cache.

Indizi già visti nel codice (`src/components/player/Player.tsx`, `src/server/playback.ts`),
da verificare:
- il player recupera solo da 403/410 e **una volta sola**; ogni altro errore fatale di
  hls.js (rete, 404, 5xx, timeout, parsing di un segmento, errore media) mostra l'errore e
  si ferma: niente `startLoad()` per gli errori di rete, niente `recoverMediaError()` per
  quelli media, niente nuovo tentativo con backoff;
- la risoluzione della sorgente è in cache **lato server per 1 ora** (`RESOLVE_TTL`) nel
  SQLite **di quel PC**: se la sorgente in cache è diventata invalida, quel PC continua a
  riceverla (spiegherebbe "su un PC non riparte, sull'altro sì"); il refresh forzato
  (`refresh: true`) parte solo per 403/410;
- da controllare anche il proxy (`src/server/proxy/*`): timeout, risposte parziali,
  riscrittura dei segmenti vicino alla fine della playlist, cache delle playlist e degli
  URL firmati, scadenza della firma rispetto alla durata dell'episodio.

Cosa fare:
1. Riproduci il problema (mock, episodio lungo, salti vicino alla fine, rete interrotta
   e ripristinata, errore 404/500 simulato su un segmento) e trova la causa vera.
2. Correggi con una gestione robusta, documentata in SPEC: errori di rete → nuovo
   tentativo con backoff (es. 3 tentativi), poi **refresh della sorgente** (cache
   invalidata per quell'episodio) e ripresa dallo stesso secondo; errori media →
   `recoverMediaError()` (poi swap audio codec una volta); solo se tutto fallisce,
   overlay del punto 7. Un refresh fallito non deve lasciare in cache una sorgente rotta.
3. Ogni errore e ogni recupero (riuscito o no) va nel log del punto 8 con area `player`
   o `proxy`, così la prossima volta si legge cosa è successo.
4. Nell'Esito spiega in parole semplici la causa trovata (o, se non riproducibile, le
   ipotesi e cosa hai reso più robusto).

## Test (al minimo)
Nessun test nuovo, salvo **uno** unitario per la logica di recupero degli errori del punto
11 se la estrai in una funzione pura. Aggiorna solo i test esistenti che si rompono. Alla
fine una volta: lint, typecheck, test, build, e2e smoke.

## Esito
Cosa hai fatto punto per punto, file toccati, dubbi, la spiegazione dell'indagine HLS, e
i comandi PowerShell (uno per riga) per provare: pagina dettaglio da una card, Watch Now e
More Info del carousel, Latest episodes, riga sotto il player e server, ±5 s e CC, un
errore simulato nel player, pagina Log, cambio server con ripresa allo stesso secondo.
