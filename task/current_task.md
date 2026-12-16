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
(da compilare: cosa è cambiato, tabella tempi prima/dopo, dubbi)
