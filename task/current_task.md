# Task 014: correzioni al collegamento To:Tally (watchlist = libreria To:Tally, scritture reali, niente blocchi)

Correzioni al task 013, sullo stesso branch `poc/totally`. Requisiti SPEC e AGENTS validi
alla lettera (la SPEC sul branch è già quella del 013). Niente nuove dipendenze. Il
browser parla solo con localhost. Il modulo AniGate di To:Tally (contratto v1.1) è
**online**: le chiamate vere ora funzionano.

## REGOLA 0: branch
1. `git status`: modifiche non committate = di Gian, **fermati e chiedi**.
2. `git switch poc/totally`, `git pull --ff-only`. Mai `main`, mai merge.
3. Commit dei soli file tuoi, uno per punto. Alla fine `git push`.

## REGOLA 1: tocca solo quello che serve
Non toccare mock, `/api/mock/*`, provider e `src/config/providers.ts`, adapter, proxy, `.env`.
Niente refactor fuori dai punti.

## Cosa non va oggi (diagnosi fatta sul codice del branch)
Gian ha 832 voci nella libreria To:Tally (molte importate da TV Time).
1. `listWatchlist()` per **ogni** voce: chiama AniZip (`?themoviedb_id=`) una alla volta,
   avvia in background la catena AniList e le traduzioni, e per le serie con più stagioni
   scarica le stagioni dal catalogo. Viene chiamata da home, watchlist, profilo,
   `/settings/totally` e pagina watch (`getWatchlistState` legge tutta la lista per un
   titolo solo). Risultato: carousel della home che non arriva, `/settings/totally` che
   carica all'infinito, pagine lente.
2. Le chiamate al catalogo To:Tally passano da **una sola coda seriale**: centinaia di
   calcoli in background ci finiscono dentro, e la traduzione che serve a una scrittura
   dell'utente (cambio stato, episodio visto) aspetta dietro di loro. Per questo
   "Watching" non arriva su To:Tally.
3. Se la traduzione degli episodi è rossa, `applyWatchlistState` manda il titolo nella
   extra-watchlist (privata di AniGate) anche quando l'ID TMDB c'è: il titolo non compare
   nell'app, senza nessun avviso.
4. I 404 di AniZip (`indice inverso di tv:328010 non calcolato: HTTP 404`): AniZip non
   conosce quell'ID TMDB. Gli errori non vanno in cache, quindi si ripetono a ogni
   caricamento.

## Principio
Ogni pagina chiede a To:Tally solo quello che mostra, e tutto ciò che si può riusare
va in cache. Le 832 voci si caricano solo, a pagine, nella pagina Watchlist.

## 1. Stessi stati di To:Tally (5)
Le liste di AniGate diventano **le stesse 5 di To:Tally**, con gli stessi nomi dell'app:
Watching (`inProgress`), Planned (`planned`), Completed (`completed`), On hold (`onHold`),
Dropped (`dropped`). Aggiungi `onHold` a `src/lib/watchlist-states.ts` (codice
`onhold`, etichetta "On hold" / "In pausa"), alle schede della watchlist, al menu
"Aggiungi alla lista", ai conteggi del profilo e alle traduzioni. Corrispondenza 1 a 1
in lettura e scrittura; togli l'etichetta "In pausa su To:Tally".

## 2. Lo stato è quello della serie, come nell'app
Niente più stato calcolato per stagione AniList. Lo stato di un anime in AniGate è lo
stato della sua voce nella libreria To:Tally (serie TMDB), identico a quello dell'app.
Tutte le stagioni AniList della stessa serie mostrano lo stesso stato.
- **Scrittura**: qualsiasi lista scelta in AniGate = `POST /library` (409 → `by-catalog`)
  o `PATCH status` con lo stato corrispondente, così com'è. Anche "Completed" (To:Tally
  segna visti gli episodi regolari: è lo stesso comportamento dell'app) e "Planned".
  Togli le eccezioni "Completed su una stagione" e "Planned non si scrive".
- **Rimozione**: `DELETE` della voce, sempre con conferma ("rimuove la serie da To:Tally,
  anche dall'app, con gli episodi visti").
- **Extra-watchlist solo senza ID TMDB** (`kind: "none"`). Un titolo con ID TMDB ma
  episodi non abbinati (giallo/rosso) va comunque in libreria: lo stato non dipende dagli
  episodi.

## 3. Regola d'oro: la libreria intera si carica SOLO nella pagina Watchlist
Nessun'altra pagina, azione o job legge la libreria To:Tally per intero, e all'avvio non
si legge niente. Ogni pagina chiede solo quello che mostra:
- **Home**: niente lettura della libreria. Oggi il carousel (`src/app/_sections/home.tsx`)
  chiama `listWatchlist` solo per sapere se i titoli delle slide sono in lista: è questo
  che lo blocca. Al suo posto: una sola `POST /library/lookup` con le slide (pochi titoli,
  `{ items: [{ mediaType, provider, externalId }] }`), usando solo le traduzioni già in
  cache; le slide senza traduzione in cache si mostrano senza stato. Continue watching
  viene dalle posizioni del modulo AniGate (`GET /anigate/playback`), come già fa.
- **Scheda anime e pagina watch**: lo stato di **quel** titolo = traduzione di quel titolo
  (`getMapping`, in cache) + una sola `GET /library/by-catalog`. Mai la lista intera.
- **Profilo**: solo il riepilogo per stato, cioè quanti titoli per ognuno dei 5 stati, con
  5 chiamate `GET /library?mediaType=anime&status=<stato>&pageSize=1` lette dal campo
  `totalCount` (più il numero della extra-watchlist). Cache 60 s. Nessuna lista di titoli:
  un link "Apri la watchlist" porta alla pagina Watchlist.
- **Pagina Watchlist** (`/watchlist`): l'unica che mostra i titoli, **a pagine**:
  - una pagina = una chiamata `GET /library?mediaType=anime&status=<scheda>&pageSize=50`
    (con `cursor`/`page` per "Carica altri" o paginazione), più la extra-watchlist nella
    scheda giusta; ricerca per titolo col parametro `query` della libreria;
  - ogni riga usa solo i dati della libreria (`title`, `artworkUrl`, `status`,
    `lastActivityAtUtc`); copertine via server (aggiungi `image.tmdb.org` ai
    `remotePatterns` di `next/image`, unica modifica a quella lista);
  - il collegamento all'anime AniList si risolve **solo per le righe visibili**, dopo che
    la pagina è già mostrata (lazy, dal client verso una rotta/azione locale, una alla
    volta), leggendo prima la cache; il link della riga funziona anche prima: va a
    `/totally/open/<externalId>`, che risolve al momento e reindirizza (o mostra "Titolo non
    trovato su AniList" con titolo e stato);
  - cache delle pagine 60 s, invalidata da ogni scrittura dell'utente.
- Elimina `listWatchlist()` come funzione "tutto in una volta" e gli usi che restano.

## 4. Cache persistente delle traduzioni, anche negative
- Traduzione AniList → TMDB (`totally:map:<id>`) e inversa TMDB → AniList
  (`totally:rev:<externalId>`) in `kv_cache`, che è nel file SQLite e sopravvive ai
  riavvii.
- **Anche i risultati negativi** vanno in cache: 404 di AniZip o "nessun AniList" =
  negativo valido 7 giorni. Gli errori di rete/5xx/429 no.
- Nessun calcolo di massa: niente job che percorre la libreria, niente indice inverso
  calcolato al caricamento di una pagina. Si traduce solo quando un titolo viene aperto,
  mostrato nella pagina Watchlist, o scritto.

## 5. Le scritture non aspettano mai le letture
Le scritture (libreria, tracking, modulo AniGate) partono subito, fuori da qualsiasi coda
di lettura. Se una scrittura ha bisogno della traduzione del titolo e non è in cache, la
calcola con priorità sulle letture lazy della pagina Watchlist (due code: **utente**
prima, **lazy** dopo, quest'ultima al massimo 30 richieste al minuto al catalogo).

## 6. Scritture visibili e log chiari
- L'azione "Aggiungi alla lista" restituisce l'esito e la UI lo mostra con un messaggio
  breve sotto il menu: "Salvato su To:Tally", "Salvato solo su AniGate: titolo senza ID
  TMDB", "To:Tally non raggiungibile: in coda, verrà inviato", oppure l'errore.
- Log server per ogni scrittura verso To:Tally, una riga: metodo, percorso (senza query
  sensibili), esito HTTP e durata, es.
  `[totally] PATCH /library/<id>/status inProgress → 200 (180 ms)`. Per gli errori anche
  il `title` del ProblemDetails. Mai token, password o header.
- Stesso log per il tracking degli episodi e per la coda di uscita (tentativo n, esito).

## 7. Episodio "visto": 75%, una volta, correggibile a mano
- Soglia **75%** della durata (prima 80%): `WATCHED_FRACTION = 0.75`, SPEC aggiornata.
- Scatta da sola la prima volta che la posizione supera il 75%: posizione con
  `watchedAtUtc` + `PUT episodes/watched` su To:Tally (subito, non ogni 30 s). Non scatta
  di nuovo sullo stesso episodio, né riguardandolo.
- Aprire un episodio **non** lo segna mai visto. Aprirne uno già visto non cambia nulla.
- Nella lista episodi della pagina watch, su ogni episodio un controllo "Visto / Non
  visto" che segna o toglie la spunta su To:Tally (`PUT episodes/watched` con
  `watched: true|false`) e aggiorna la posizione (togliere: `watchedAtUtc` resta nella
  cronologia di AniGate ma il pallino segue To:Tally). Serve per correggere aperture o
  segnature sbagliate. Per gli anime senza ID TMDB il controllo agisce solo sulle
  posizioni di AniGate.

## 8. "Controlla traduzione" che finisce
`/settings/totally` usa la stessa paginazione della pagina Watchlist (50 per pagina, una
chiamata alla libreria per pagina): per ogni riga la traduzione in cache se c'è,
altrimenti "non calcolata" con il pulsante "Calcola" (per riga) e "Calcola questa pagina"
(in coda lazy). La pagina si apre sempre subito.

## Test (al minimo)
Nessun test nuovo oltre ad aggiornare quelli esistenti che si rompono (soglia 75%, stati).
Alla fine una volta: lint, typecheck, test, build, e2e smoke (aggiorna il finto To:Tally
dove serve, es. `onHold` e le copertine).

## Esito
Cosa hai fatto punto per punto, file toccati, dubbi e i comandi PowerShell (uno per riga)
per provare: cambio stato da AniGate e verifica nell'app; riepilogo nel profilo e pagina Watchlist
a pagine; episodio segnato al 75% e tolto a mano; `/settings/totally`.
