# Task 018: anteprima al passaggio del mouse con "Aggiungi alla lista" + revisione prestazioni e stabilità

Si lavora direttamente su `main`. Requisiti SPEC e AGENTS validi alla lettera; contratto
To:Tally in `docs/contratto_totally.md`. Niente nuove dipendenze senza chiedere (usa i
componenti già presenti, es. popover/tooltip di `src/components/ui`). Il browser parla
solo con localhost.

## REGOLA 0: main
commita solo il cambiamento richiesto riguardo l'hover, invece il risultato dell'analisi e dei fix proposti no, quelli lasciali nelle changes cosi gian può vederli. 

---

## Obiettivo
Gian vuole mettere un titolo in una lista **senza aprirlo**: per esempio dalla home,
vedere un anime e metterlo in Planned al volo.

## 1. Anteprima al passaggio del mouse
Su **ogni card di anime** del sito (righe e griglie della home, ricerca, correlati,
"Latest episodes", watchlist a griglia se c'è; **non** il carousel e non Continue
watching):
- dopo circa **400 ms** di mouse fermo sulla card si apre un pannello accanto alla card
  (a destra; a sinistra se non c'è spazio; mai fuori dallo schermo), con una piccola
  animazione di comparsa;
- il pannello resta aperto mentre il mouse passa dalla card al pannello (piccolo margine
  di tolleranza) e si chiude quando il mouse esce da entrambi o con Esc;
- se il mouse attraversa velocemente le card non si apre nulla (niente sfarfallio), e ne
  è aperto uno solo alla volta.
- attenzione a quando si sta vicino ai bordi, la feature deve risultare comunque di buon uso.

Contenuto del pannello, in quest'ordine:
1. titolo (2 righe max) e riga meta piccola: ★ punteggio su 10, stato (In corso /
   Finito / In arrivo), formato, anno;
2. **sinossi breve**: massimo 4 righe con "…" (testo pulito come nella pagina dettaglio);
3. **generi** come pillole (max 4);
4. **riepilogo stagioni ed episodi**: es. "Stagione 2 · 12 episodi · in corso, prossimo Ep. 8
   il 24/12" oppure "24 episodi · finito"; se la catena di stagioni è già in cache, anche
   "3 stagioni" (senza nuove chiamate solo per questo);
5. **stato in lista e azioni**: lo stato attuale (o "Non in lista") e i 5 stati di To:Tally
   come pulsanti compatti (Watching, Planned, Completed, On hold, Dropped) più "Rimuovi"
   se è in lista; clic = stessa scrittura del menu "Aggiungi alla lista" (stesse regole,
   stessi messaggi: niente messaggio se va bene, errore/coda/"Non collegato" se serve,
   conferma per la rimozione). Lo stato si aggiorna nel pannello e nella card.
   Sotto, un link "Apri dettagli" alla pagina di dettaglio.

## 2. Dati: veloci e senza sprechi
- I dati del pannello arrivano da **una** server action/rotta locale per `anilistId`,
  chiamata solo all'apertura del pannello: info da `media` e dalla cache AniList esistente
  (se manca la sinossi, una richiesta AniList con la cache di sempre), stato in lista con
  la lettura di **quel solo titolo** (`getTitleState`: traduzione in cache + una
  `by-catalog`, come la pagina dettaglio). Mai la libreria intera.
- Sul client i risultati restano in memoria per la sessione della pagina (riaprire lo
  stesso pannello non richiama il server); dopo una scrittura si aggiorna solo quel titolo.
- Mentre carica: scheletro nel pannello (titolo e generi dalla card subito, il resto dopo).

## 3. Touch e tastiera
- **Touch** (telefono, tablet): niente hover; in un angolo della card un piccolo pulsante
  "+" (target ≥ 40 px) apre lo stesso pannello come foglio dal basso o popover; il tocco
  sulla card continua ad aprire il dettaglio.
- **Tastiera**: con il focus sulla card, il pannello si apre con Invio sul "+" o con il
  tasto menu/Maiusc+F10; è navigabile con Tab e si chiude con Esc riportando il focus
  alla card. Ruoli ARIA corretti (dialog/menu).

## 4. Stile
Coerente con il design system attuale: sfondo della card scuro, bordo sottile,
ombra morbida, angoli arrotondati come le altre card, larghezza circa 320–360 px su
desktop; pulsanti di stato come pillole piccole, quello attivo evidenziato con il colore
dello stato. Testi IT/EN come il resto del sito.

## 5. Revisione completa: velocità, efficienza, stabilità (dopo i punti 1–4)
Gian ha l'impressione che AniGate sia fragile e lento rispetto ai siti di streaming
"veri" (tipo hianime) che usano gli stessi provider e servizi: quindi il problema è
probabilmente nella nostra implementazione. Fai uno **studio serio** e correggi quello
che trovi.

### 5a. Misura prima di cambiare
Con il mock e, se configurato, il servizio reale del professore, misura e annota (prima e
dopo le correzioni):
- tempo dal clic su un episodio al **primo fotogramma**, e da un salto in avanti alla
  ripresa;
- tempo di `resolve` della sorgente (cache fredda e calda) e di `ensureEpisodes`;
- throughput del proxy su un segmento (proxy vs richiesta diretta lato server), e
  latenza aggiunta per playlist e segmenti;
- tempo di risposta (TTFB) di home, dettaglio, watch, ricerca; quante chiamate esterne
  (AniList, provider, To:Tally, AniZip) fa ognuna;
- comportamento con rete lenta/instabile (throttling nei DevTools, interruzione e
  ripristino) e con un server/provider che non risponde.

### 5b. Dove guardare (non solo questi)
- **Proxy** (`src/server/proxy/*`): i segmenti passano in **streaming** (pipe con
  backpressure) o vengono letti interi in memoria? Connessioni riusate (keep-alive,
  dispatcher undici condiviso) o nuove ogni volta? Timeout adatti ai segmenti grossi?
  Range request, `Content-Length`, header di cache per il browser
  (segmenti immutabili cacheabili, playlist no)? Riscrittura delle playlist efficiente?
  Firma degli URL con scadenza abbastanza lunga per un episodio intero?
- **Resolve e provider** (`src/server/playback.ts`, adapter, `src/server/providers/*`):
  i server/provider si provano **in sequenza** con timeout lunghi o in parallelo (il primo
  che risponde vince)? Stato di salute dei provider usato bene? Cache del resolve
  coerente con la scadenza reale degli URL (indagine del task 017)? Prefetch del
  prossimo episodio utile o dannoso?
- **Episodi** (`src/server/episodes.ts`): richieste ripetute, lock, scritture SQLite nel
  percorso caldo, refresh troppo frequenti.
- **Player** (`Player.tsx`, hls.js): configurazione (buffer avanti/indietro,
  `maxBufferLength`, `backBufferLength`, livello iniziale, ABR, `lowLatencyMode` spento
  per il VOD, numero di tentativi e timeout per playlist/frammenti), recupero errori del
  017, nessun lavoro pesante nei listener `timeupdate`, salvataggi del progresso non
  troppo frequenti.
- **Pagine server**: chiamate esterne in serie che si potrebbero fare in parallelo,
  parti lente da mettere in streaming (Suspense) per non bloccare la pagina, cache
  AniList (stale-while-revalidate) usata ovunque, niente lavoro ripetuto per richiesta.
- **SQLite**: indici mancanti sulle query frequenti, transazioni, `WAL`, pulizia di
  `kv_cache`.

### 5c. Correggi e documenta
- Correggi subito le cause, ma ripeto, non committarle o pusharle, devono restare nelle changes cosi che gian possa vedere cosa hai fatto.

### 5d. Analisi veloce finale del progetto
- Gian vuole che fai un'analisi accurata finale di tutte quelle cose "minori" ma comunque importanti di un progetto di questo calibro, diciamo il fine tuning finale, ad esempio la navigazione tramite tab, etc.. 

### ESITO
scrivimi se tutto è andato bene nella creazione della feature dell'hover, scrivimi un riassunto di cosa hai trovato per i problemi di stabilità e velocità che diceva gian ed infine scrivi un riassunto se hai trovato e sistemato qualcosa relativo al finetuning finale del punto 5d.

## Test (al minimo)
Nessun test nuovo. Aggiorna solo quelli esistenti che si rompono. Alla fine una volta:
lint, typecheck, test, build, e2e smoke.