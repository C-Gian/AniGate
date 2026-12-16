# Task 008 — Ritocchi player, ricerca istantanea, velocità

Requisiti SPEC e AGENTS validi alla lettera. Non toccare sync, account, proxy (salvo dove indicato per la velocità). Niente nuove dipendenze senza chiedere. Il browser parla solo con localhost.

## Parte A — Pagina Watch / player
1. **Lista episodi (colonna destra)**: ogni riga mostra numero, **titolo dell'episodio** e **miniatura** quando disponibile (AniList `streamingEpisodes` o dati dell'adapter). Se mancano: titolo "Episodio N" e nessuna miniatura, senza spazi vuoti. Le immagini passano dal proxy/localhost come le altre.
2. **Controlli del player**: rimuovi il pulsante "salta 85 s" e il pulsante screenshot (anche le relative scorciatoie da tastiera).
3. **Sotto il player**: elimina completamente la riga dei tasti rapidi ("spazio/k play-pausa…") e "Posizione salvata". Le scorciatoie restano funzionanti, solo non scritte.
4. **Riga opzioni (autoplay, autonext, autoskip…)**: rendila sottile ed elegante (una riga compatta, toggle piccoli, coerente col design system). Aggiungi su quella riga un **selettore dello stato in lista** del titolo (Watching / Completed / Dropped / Planned / rimuovi), che usa la stessa logica della watchlist e si sincronizza.
5. **Sorgenti video dentro il player**, in alto a sinistra come overlay (compare con i controlli, sparisce con loro). Toglile da sotto il player.

## Parte B — Ricerca istantanea
6. Mentre si scrive nella barra di ricerca dell'header compare un **menu a tendina con i risultati** (poster piccolo, titolo, anno/formato), dopo un debounce di ~250 ms e da 2 caratteri. Navigabile con frecce, Invio su un risultato evidenziato apre il titolo, Esc chiude.
   **Invio senza selezione** = ricerca completa sulla pagina /search come oggi. Risultati del menu in cache come le altre query AniList.

## Parte C — Velocità (priorità alta)
Problema riportato: ricerca "naruto" ~1+ s, ritorno alla home 1-2 s per il carousel, primo avvio ~10 s.

7. **Prima misura, poi correggi**: misura e riporta nell'Esito i tempi (prima/dopo) di: primo avvio a freddo della home, home con cache, ricerca, ritorno alla home, in **modalità produzione** (`pnpm build` + start, come fa start.cmd) e in `pnpm dev`. Indica quanto pesa la compilazione on-demand del dev.
8. **Home**: unisci le query della home in **una sola richiesta GraphQL** ad AniList (alias), così la coda adattiva non le serializza a ~2 s l'una.
9. **Cache stale-while-revalidate**: se un dato è in cache anche scaduto, mostralo subito e aggiorna in background. Nessuna pagina deve aspettare AniList se ha qualcosa in cache. Le risposte d'errore/429 non vanno in cache (regola già esistente).
10. **Navigazione**: tornando alla home (indietro o link) non deve rifare tutto: usa la cache del router di Next/streaming con Suspense in modo che header e carousel compaiano subito. Prefetch dei link principali.
11. **Primo avvio**: all'avvio del server fai un **warm-up** in background della cache della home, così la prima apertura del browser trova i dati pronti o quasi.
12. Immagini: dimensioni corrette, lazy loading fuori schermo, priorità per il primo slide del carousel.

Obiettivi (produzione, cache calda): home < 300 ms, ritorno alla home istantaneo, ricerca con risultati in cache < 300 ms, nuova ricerca limitata solo dal tempo di risposta di AniList. Primo avvio a freddo: home visibile in pochi secondi con skeleton, non 10 s di pagina bianca. Se un obiettivo non è raggiungibile per il rate limit di AniList, spiegalo con i numeri.

## Verifica
pnpm lint, typecheck, test, build, check:bundle, test:e2e. Aggiorna gli e2e toccati (player, ricerca). Aggiungi un e2e per il menu dei risultati istantanei.

## Esito

Data: 2026-12-16. Commit da `ce1d777` a `154f883` più quello di questo Esito, tutti su `main` con prefisso `task-008:`.

### Cosa è cambiato

**A. Player**
- A1, titoli: la lista mostra già il titolo AniList, altrimenti "Episodio N". Niente miniature (decisione tua): stanno su host esterni non ammessi dalla CSP.
- A2: tolti "Salta 85 s", lo screenshot e i tasti `s` e screenshot. Auto skip resta e usa solo gli `openingAt` già salvati o sincronizzati (decisione tua).
- A3: tolte la riga dei tasti e "Posizione salvata". Le scorciatoie funzionano ancora (k, spazio, frecce, f, m...). Lo stato del salvataggio resta negli attributi `data-saved-position` e `data-resume-from`, usati dagli e2e.
- A4: la riga sotto il player è sottile (≤ 48 px). Ha toggle piccoli (`Switch size="sm"`) e un selettore compatto dello stato in lista: Watching, Completed, Dropped, Planned, Rimuovi. Il selettore è lo stesso `AddToListMenu` della scheda, con le stesse server action.
- A5: "Sorgenti" sta dentro il player, in alto a sinistra in sovraimpressione. Compare e scompare con i controlli (decisione tua): visibili in pausa, al movimento del mouse o con la tastiera, nascosti dopo 3 s di inattività durante la riproduzione, sempre visibili con un menu aperto.

**B. Ricerca istantanea**
- Nuovo menu sotto la barra dell'header (combobox ARIA). Si apre da 2 caratteri, dopo un debounce di 250 ms. Ogni risultato ha poster piccolo (servito dal proxy locale), titolo e anno · formato, fino a 8 risultati. Frecce per muoversi, Invio su un risultato apre la scheda, Esc chiude, Invio senza selezione va a `/search?q=`.
- API `/api/search/suggest`: risponde 401 senza sessione, 400 con testo corto, 504 dopo 10 s, 502 se AniList fallisce. Usa la stessa chiave di cache della pagina 1 di `/search`, quindi dopo il menu la pagina risultati è già in cache. I testi già cercati restano in memoria nel browser, gli errori no: riscrivendo si riprova.
- I form di ricerca usano `next/form`: navigazione client invece di ricaricare tutta la pagina.

**C. Velocità**
- C8: le 9 liste della home (hero, trending, popolari, top rated, stagione, in arrivo, top giorno/settimana) partono in **una sola richiesta GraphQL con alias** (`HOME`, circa 1,2 s da AniList). Lo schedule resta a parte (decisione mia).
- C9: cache stale-while-revalidate solo per AniList (decisione mia). Un dato scaduto viene mostrato subito e aggiornato in background, con le richieste uguali raggruppate in una sola. Le entry restano 7 giorni oltre la scadenza. Errori, 429 e risposte non valide non vanno mai in cache. Le query con variabili di tempo (home, schedule) hanno anche una chiave "ultima risposta", quindi dopo mezzanotte UTC la home non resta vuota. Il job notifiche aspetta sempre AniList e usa il dato scaduto solo se AniList fallisce.
- C10: cache del router di Next per 30 s (`staleTimes.dynamic`), con `Suspense` per sezione. Se lasci un episodio dopo aver salvato il progresso parte un `router.refresh()`, così "Continua a guardare" è aggiornato. Il prefetch automatico dei link vale per logo, card e "Vedi tutti".
- C11: all'avvio del server un warm-up in background carica home, schedule, generi e tag.
- C12, immagini: `sizes` corretti (lo sfondo della top 10 è sceso da 372 px a 128 px). Il primo slide dell'hero è caricato con `preload` e `fetchPriority="high"`, gli altri slide solo quando servono, il resto in lazy.
- SPEC aggiornata: §8, §8.1, §9, §10 (header, home, /watch, navigazione), §11, §12, §16.

### Tempi prima/dopo

Misure con AniList vero, Edge via Playwright, DB separato, utente nuovo, stesso script e stessi passi prima e dopo. Ogni tempo parte dall'azione e arriva al momento in cui header, hero e tutte le sezioni sono visibili ("tutto"). Ogni misura è stata fatta una volta sola, quindi tra un giro e l'altro c'è qualche decina di ms di rumore.

**Produzione** (`pnpm build` + `next start`, come start.cmd)

| Scenario | Prima | Dopo |
|---|---|---|
| Cache vuota: server pronto | 1682 ms | 1691 ms |
| Cache vuota: prima home, hero | 13469 ms | **1352 ms** |
| Cache vuota: prima home, tutto | 25626 ms | **6123 ms** |
| Cache vuota: da avvio processo a home completa | 27308 ms | **7815 ms** |
| Cache piena: prima home, tutto | 858 ms | 845 ms |
| Cache piena: da avvio processo a home completa | 2442 ms | 2548 ms |
| Cache piena: ricarica home, header / tutto | 380 / 435 ms | 356 / 590 ms |
| Cache piena: ritorno alla home con "indietro" | 370 / 528 ms | **115 / 127 ms** |
| Cache piena: ritorno alla home col logo | 886 / 901 ms | **150 / 370 ms** |
| Ricerca già fatta (naruto), cache piena | 262 ms | **menu 42 ms**, pagina 144 ms |
| Ricerca già fatta (naruto), cache vuota | 248 ms | **menu 51 ms**, pagina 90 ms |
| Prima ricerca a freddo (naruto) | 5983 ms | menu 3932 ms + pagina 1888 ms |
| Nuova ricerca (AniList) | 553–574 ms | menu 836–1328 ms, poi pagina 353–835 ms |

Stessi percorsi misurati lato server con `curl` (produzione, cache calda, diversi campioni):
- home completa: 86–110 ms (prima richiesta 190 ms);
- `/api/search/suggest` in cache: 8–93 ms;
- `/search?q=` dopo il menu: 45–125 ms (dati condivisi col menu).

Con un profilo temporaneo (non committato), la home in cache costa lato server: query HOME 6–20 ms, upsert dei titoli 18–27 ms, schedule 27–41 ms. Il resto del tempo nel browser va nella pagina stessa: 1 MB di HTML (56 KB compressi), con circa 190 card, 385 KB di payload RSC e 130 KB di icone SVG inline sulle card.

**Dev** (`pnpm dev`, Turbopack)

| Scenario | Prima | Dopo |
|---|---|---|
| Server pronto | 3002–3022 ms | 3150–3236 ms |
| Cache vuota: prima home, hero / tutto | 21554 / 27576 ms | **4457 / 6973 ms** |
| Cache piena: prima home, tutto | 4115 ms | 4016 ms |
| Ricarica home, hero | 2416–2456 ms | 2493–3982 ms |
| Ritorno alla home col logo, hero | 1446–1661 ms | **874–1253 ms** |
| Ritorno alla home con "indietro", hero | 2375–2529 ms | **384–427 ms** |
| Ricerca già fatta | 1326–1333 ms | **menu 61–86 ms**, pagina 155–206 ms |
| Nuova ricerca | 1297–1299 ms | menu 891–915 ms, pagina 843–864 ms |

**Peso della compilazione on-demand del dev:** circa **1,6 s** in più alla prima apertura della home (header 3957 ms alla prima apertura contro 2360 ms alla ricarica; prima del task: 4006 contro 2416). Lo stesso succede alla prima apertura di ogni route (`/search`, `/api/search/suggest`, `/watch`). In più, ogni caricamento completo in dev costa circa 2,4–4 s di render non ottimizzato, contro circa 0,1 s in produzione. In dev il ritorno alla home è veloce solo con "indietro", grazie alla cache del router. I numeri che contano sono quelli di produzione.

### Obiettivi

- **Home < 300 ms (produzione, cache calda):** raggiunto lato server (86–110 ms) e col ritorno via "indietro" (127 ms). Col logo l'header compare in 150 ms ma la pagina completa arriva in 370 ms. Con una ricarica completa del browser tutte le sezioni compaiono in 435–620 ms, a seconda del giro, perché 1 MB di HTML va analizzato e disegnato. Ridurlo vuol dire cambiare le card (icone, payload RSC), cosa fuori dal perimetro del task: lo lascio come dubbio.
- **Ritorno alla home istantaneo:** sì, 115–127 ms con "indietro". Col logo l'header compare in 150 ms.
- **Ricerca in cache < 300 ms:** sì, il menu appare in 42–51 ms e la pagina risultati in 90–144 ms.
- **Nuova ricerca limitata solo da AniList:** sì. Il server aggiunge 10–50 ms, il resto è la risposta di AniList più lo spazio minimo di 2,1 s tra due richieste della coda (30/min).
- **Primo avvio a freddo:** la home completa arriva in 6,1 s invece di 25,6 s, con l'hero in 1,35 s e le altre sezioni che mostrano skeleton. Con i numeri del rate limit: la home è 1 richiesta (circa 1,2 s), poi lo schedule della settimana e il dettaglio dei titoli in onda. Ogni richiesta successiva aspetta almeno 2,1 s nella coda adattiva (30/min), quindi il primo avvio senza cache non può scendere sotto qualche secondo. La prima ricerca a freddo (circa 5,8 s) aspetta in coda dietro al warm-up (schedule, generi, tag).

### Verifiche (eseguite davvero)

- `pnpm lint`: ok, 0 errori e 0 warning.
- `pnpm typecheck`: ok.
- `pnpm test`: 21 file, **181 test passati**.
- `pnpm build`: ok. C'è la nuova route `/api/search/suggest`.
- `pnpm check:bundle`: "OK: 29 file client controllati, 1 domini vietati, nessuna occorrenza."
- `pnpm test:e2e`: **14 passati su 14** (1,8 min). Aggiornati smoke, sync e task006 (ruolo combobox, controlli a scomparsa, attributi di salvataggio). Nuovo `e2e/task008.spec.ts` con due test: menu della ricerca istantanea, e player con la riga delle opzioni.
- `pnpm fixtures:record` contro AniList vero: fixture registrate di nuovo, con la nuova `home-*`. In quel giro 2 test su 14 sono falliti:
  - **sync:** AniList ha risposto HTTP 429, quindi un limite reale delle richieste e non un bug. La pagina mostrava l'errore gestito "AniList non risponde: HTTP 429".
  - **ricerca istantanea:** un errore restava in memoria e il menu non riprovava. L'ho corretto in `731571d`.
  
  Dopo la correzione gli e2e passano tutti, 14 su 14. La fixture `aired-*` del job notifiche non era stata riscritta in questo giro: l'ho ripresa da quella registrata prima (`154f883`).

### Dubbi e limiti

- Ricarica completa della home sopra i 300 ms nel browser (vedi Obiettivi). Le cause sono la quantità di card e le icone inline. Serve un task a parte se vuoi scendere sotto.
- Auto skip non impara più l'opening, perché il pulsante "Salta 85 s" che lo salvava non c'è più. Funziona solo per gli episodi che hanno già `openingAt`, come avevi deciso.
- Lo stale-while-revalidate può mostrare per un giro dati AniList scaduti fino a 7 giorni (es. classifiche), mentre l'aggiornamento parte in background. Episodi e risoluzione delle sorgenti non lo usano.
- Il warm-up consuma 4 o più richieste AniList a ogni avvio. Se il server viene riavviato molte volte di seguito, il limite di 30/min si raggiunge prima.
- `data/.gitkeep` risultava cancellato prima che iniziassi. L'ho ripristinato.
