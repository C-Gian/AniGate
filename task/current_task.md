# Task 015: correzioni dopo la prova reale (stato che torna indietro, "solo AniGate", episodi non abbinati, Continue watching)

Stesso branch `poc/totally`. Requisiti SPEC e AGENTS validi alla lettera; il contratto è
`docs/contratto_totally.md`. Niente nuove dipendenze. Il browser parla solo con localhost.

## REGOLA 0: branch
1. `git status`: modifiche non committate = di Gian, **fermati e chiedi** (tranne
   `task/current_task.md`, che è questo file: lascialo com'è).
2. `git switch poc/totally`, `git pull --ff-only`. Mai `main`, mai merge.
3. Un commit per punto, solo file tuoi. SPEC (§10, §20) allineata in un commit a parte.
   Alla fine `git push`.

## REGOLA 1
Non toccare mock, `/api/mock/*`, provider e `src/config/providers.ts`, adapter, proxy, `.env`.
Niente refactor fuori dai punti.

---

## 1. Completed → Watching "non funziona": è la regola di To:Tally, va spiegata e risolta
**Causa (verificata sul codice di To:Tally, `LibraryTrackingConsistency.SynchronizeStatus`):**
quando tutti gli episodi regolari di una serie sono visti, To:Tally rimette **sempre**
`completed`, qualunque stato si mandi. Mettere Completed segna visti tutti gli episodi;
dopo, un `PATCH status = inProgress` risponde 200 ma con `status: "completed"`. AniGate
scrive davvero, ma il server lo riporta indietro (l'app invece toglie prima le spunte).

Correzione (Gian: nell'app passare da Completed a Watching toglie le spunte; caso raro,
niente dialoghi):
- Completed → Watching, On hold o Dropped con tutti gli episodi visti: AniGate toglie da
  solo la spunta all'**ultimo** episodio regolare uscito (`PUT episodes/watched`
  `watched: false`, trackingId dal catalogo, stagione più alta), poi `PATCH status`, poi
  rilegge. Completed → Planned: toglie tutte le spunte
  (`DELETE /library/{id}/episodes/watched/all`), poi `PATCH planned`.
- Se dopo la scrittura lo stato della risposta è ancora diverso da quello chiesto,
  mostra lo stato vero e un messaggio breve con il motivo.
- **Togli l'etichetta "Saved on To:Tally" / "Salvato su To:Tally"**: quando va tutto bene
  non si mostra nessun messaggio, cambia solo lo stato. Restano solo i messaggi utili:
  errore, "in coda, To:Tally non raggiungibile", "Non collegato a To:Tally", stato
  riportato dal server.

## 2. "Only on AniGate": troppi titoli senza collegamento. Collegamento migliore + a mano
**Causa:** un titolo finisce nella extra-watchlist (privata di AniGate, mai visibile
nell'app) quando AniZip non dà un ID TMDB. AniZip non ha l'ID per diversi titoli.
Correzione, in quest'ordine (il primo che trova vince, risultato in cache come oggi):
1. **Collegamento manuale** dell'utente, se c'è (punto 2c).
2. `src/config/totally-overrides.ts`, come oggi.
3. AniZip, come oggi.
4. **Ripiego sulla prima stagione (IMPORTANTE, nuovo).** Caso frequente: AniList divide in
   più voci (stagioni, parti, cour) quello che TMDB tiene in una sola serie, e AniZip ha
   l'ID TMDB solo per la prima voce. Allora: risali la catena dei **prequel** AniList
   (relazioni `PREQUEL`, solo formati TV/TV_SHORT/ONA, la stessa catena che AniGate già usa
   per "Seasons & related") fino alla prima stagione, e per ogni voce incontrata (dalla più
   vicina alla prima) chiedi ad AniZip l'ID TMDB: il primo trovato è la serie. Gli episodi
   si abbinano poi **per data su tutte le stagioni regolari** di quella serie (come già fa
   l'abbinamento: la stagione TVDB è solo il primo tentativo). Se nessun episodio si
   abbina per data, il ripiego non vale (evita serie sbagliate). Vale anche al contrario
   (una voce AniList che TMDB divide in più stagioni): l'abbinamento su tutte le stagioni
   lo copre già. Log della fonte: `ripiego prequel <anilistId della prima stagione>`.
5. **Ricerca nel catalogo To:Tally** (nuovo): `GET /api/v1/catalog/search?mediaType=anime&provider=tmdb&query=<titolo>`
   (coda utente). Si prova con il titolo romaji, poi inglese, poi nativo. Un risultato vale
   solo se **l'anno di inizio coincide** (±1) con quello AniList **e** il titolo coincide
   dopo normalizzazione (minuscole, senza punteggiatura/spazi) con uno dei titoli AniList
   (anche `alternativeTitle`/`originalTitle` della risposta). Se resta **esattamente un**
   risultato valido, è il collegamento (`externalId` della risposta). Altrimenti nessuno.
   Prima di scrivere lo schema Zod, controlla la forma della risposta su
   `docs/contratto_totally.md`; se lì manca, usa questa (dal codice di To:Tally):
   `{ provider, items: [{ provider, externalId, mediaType, title, alternativeTitle,
   originalTitle, startDate: { year, month, day } | null, ... }], pagination }`.
   Aggiungi la sezione "Ricerca catalogo" a `docs/contratto_totally.md`.

2b. **Spostamento automatico**: quando un titolo della extra-watchlist ottiene un
   collegamento (da 2.1, 2.3, 2.4 o 2.5), alla prossima scrittura o apertura del titolo viene
   spostato nella libreria To:Tally con lo stesso stato e tolto dalla extra-watchlist.
   Una volta sola, con log.

2c. **"Collega a mano"**: sulla riga "Only on AniGate" (watchlist e scheda anime) un
   pulsante "Collega a To:Tally" apre una piccola ricerca (stessa `catalog/search`, query
   precompilata col titolo) con i risultati (titolo, anno, copertina); scegliendone uno si
   salva `tmdbLink.<anilistId> = "<externalId>"` nelle impostazioni AniGate (contratto
   §2) e si applica 2b. Un pulsante "Scollega" lo toglie.

2d. Testi: sostituisci "Only on AniGate" con **"Non collegato a To:Tally"** e un tooltip:
   "Questo titolo non ha una corrispondenza su To:Tally, quindi è salvato solo per
   AniGate e non compare nell'app. Usa Collega a To:Tally per sceglierla."

## 3. Episodi non abbinati per data (es. Hunter x Hunter ep. 26)
**Causa:** l'episodio 26 su AniList e su TMDB ha date che differiscono di più di 1 giorno
(messa in onda spostata), mentre 25 e 27 sono abbinati.
Correzione nell'abbinamento (funzione pura, nel test esistente aggiungi questo caso):
- Dopo l'abbinamento per data, **riempi i buchi tra due ancore**: se gli episodi AniList
  da `a+1` a `b-1` non sono abbinati, `a` e `b` sono abbinati nella **stessa stagione**
  TMDB a `e` ed `f`, e gli episodi TMDB tra `e+1` e `f-1` sono liberi e **sono lo stesso
  numero** (`b-a == f-e`), allora si abbinano in ordine.
- Lo stesso in coda: se gli ultimi episodi AniList non sono abbinati ma l'ultimo
  abbinato è `a → e` e la stagione TMDB ha episodi liberi `e+1…` in numero sufficiente,
  si abbinano in ordine **solo se** la loro data è entro 7 giorni.
- I buchi che non rispettano queste regole restano non abbinati.

## 4. "Check translation" → "Titoli da collegare"
La pagina `/settings/totally` oggi elenca tutto ed è incomprensibile per l'utente.
Diventa **"Titoli da collegare"**: mostra solo i titoli con un problema, a pagine come oggi:
- "Non collegato a To:Tally" (extra-watchlist) con "Collega a To:Tally" (2c);
- "Episodi non abbinati: 26" (gialli) con il dettaglio a scomparsa e "Ricalcola".
Se non ci sono problemi: "Tutti i titoli sono collegati a To:Tally." Il link nelle
Impostazioni si chiama "Titoli da collegare (N)" e compare solo se N > 0 tra quelli già
calcolati (nessun calcolo nuovo per mostrare il numero).

## 5. Continue watching solo se l'hai guardato almeno un minuto
Oggi basta aprire un episodio per pochi secondi perché compaia in Continue watching.
- Un episodio entra in Continue watching (e la sua posizione viene mandata a To:Tally)
  quando succede **una** di queste cose: almeno **60 secondi di riproduzione reale** di
  quell'episodio (i secondi che il player già conta per il calendario, sommati per
  episodio), **oppure** posizione nel player oltre i **3 minuti**, oppure supera il 75%
  (visto). Costanti in un punto solo (`CONTINUE_MIN_PLAYED_SECONDS = 60`,
  `CONTINUE_MIN_POSITION_SECONDS = 180`).
- Prima della soglia la posizione resta solo nella cache locale (serve a riprendere su
  questo PC), non va a To:Tally e non compare in Continue watching.
- Gli episodi già in Continue watching sotto soglia restano come sono (niente migrazione).
- I secondi guardati vanno comunque al calendario come oggi.

## 6. Log
Per ogni cambio di stato, una riga: richiesto → risposta (es.
`[totally] PATCH /library/<id>/status inProgress → 200 status=completed (riportato dal server)`).
Per il collegamento: fonte usata (manuale, override, AniZip, ricerca) o "nessuna".

## Test (al minimo)
Solo il caso nuovo del punto 3 nel test di abbinamento esistente. Alla fine una volta:
lint, typecheck, test, build, e2e smoke (aggiorna il finto To:Tally: stato riportato a
completed quando tutti gli episodi sono visti; `catalog/search`).

## Esito
Cosa hai fatto punto per punto, file toccati, dubbi, e i comandi PowerShell (uno per riga)
per provare sul To:Tally vero: Frieren da Completed a Watching (senza messaggi se va bene); un seguito
(es. seconda parte) che si collega tramite la prima stagione; un titolo "Non collegato"
che si collega da solo o con "Collega a To:Tally" e poi compare nell'app; Hunter x Hunter
ricalcolato; un episodio aperto per 30 secondi che non entra in Continue watching e uno
guardato per più di un minuto che entra.
