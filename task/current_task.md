# Task 013: AniGate usa To:Tally come database (via DB locale, sync e account locali)

Task lungo, da fare in una sessione unica, a blocchi (A–J) nell'ordine indicato, con un
commit per blocco. Obiettivo: tutti i dati dell'utente stanno su To:Tally (il backend
dell'app mobile di Gian, ospitato su un VPS); AniGate ci accede **solo dalle API HTTPS,
lato server**. SQLite resta solo per: cache, sessioni con il token To:Tally, coda delle
scritture non ancora inviate. Spariscono account locali, registrazione, sync LAN e
backup/import.

Requisiti SPEC e AGENTS validi alla lettera, **tranne ciò che questo task cambia nella SPEC**
(blocco J). Niente nuove dipendenze (bastano `fetch`/undici, `zod`, `drizzle`,
`node:crypto`). Il browser parla solo con localhost.

## REGOLA 0: branch separato, mai `main`
1. `git status`. Se ci sono modifiche non committate, sono di Gian: **fermati e chiedi**
   prima di cambiare branch (non fare stash, non committarle, non scartarle).
2. `git switch main`, `git pull --ff-only`, `git switch -c poc/totally`.
3. Tutto su `poc/totally`. Mai merge né push su `main`. Commit dei soli file tuoi
   (`git add <file>` o `git rm <file>`, mai `git add .`/`-A`). Alla fine
   `git push -u origin poc/totally`.
4. **Il DB di `main` non si tocca:** su questo branch il file SQLite predefinito diventa
   `data/anigate-cache.db` (in `src/server/db/client.ts`, `scripts/migrate.mjs`,
   `drizzle.config.ts`). `data/anigate.db` resta intatto, così tornando su `main` tutto
   funziona come prima. `DATABASE_PATH` continua a valere per i test.

## REGOLA 1: tocca solo quello che serve
- **Non toccare** l'adapter mock, le rotte `/api/mock/*`, provider e
  `src/config/providers.ts`, gli adapter, il proxy, il player HLS (salvo il salvataggio
  della posizione, blocco F), `.env`. In `.env.example` puoi solo **aggiungere in fondo**
  le righe del blocco A.
- Niente refactor, rinomine o riformattazioni fuori da questi blocchi.

## Contesto: To:Tally
API REST ASP.NET, base `https://totally-api.duckdns.org`, rotte sotto `/api/v1`, JSON
camelCase, errori ProblemDetails. Tutte le chiamate (tranne login/refresh) con
`Authorization: Bearer <accessToken>`.

**Auth**
- `POST /api/v1/auth/login` `{ email, password }` → `{ accessToken, expiresAtUtc,
  refreshToken, refreshExpiresAtUtc, tokenType, user: { id, email, displayName, ... } }`.
  Access 15 min, refresh 30 giorni. Limite 10 login ogni 5 min per IP.
- `POST /api/v1/auth/refresh` `{ refreshToken }` → stessa risposta. **Ogni refresh consuma
  il token**: se lo stesso refresh token viene usato due volte, To:Tally revoca tutta la
  sessione.
- `POST /api/v1/auth/logout` `{ refreshToken }`.

**Libreria (watchlist)** — anime identificati da TMDB: `mediaType: "anime"`,
`provider: "tmdb"`, `externalId: "tv:<id>"` o `"movie:<id>"`.
- `GET /api/v1/library?mediaType=anime&page=&pageSize=(≤50)` → `{ items[], page, pageSize,
  hasNextPage, nextCursor, totalCount }`; item: `id, mediaType, provider, externalId, title,
  artworkUrl, status, isFavorite, lastActivityAtUtc`.
- `GET /api/v1/library/by-catalog?mediaType=anime&provider=tmdb&externalId=tv:1429` → voce o 404.
- `POST /api/v1/library` `{ mediaType, provider, externalId, status }` → 201 voce; **409** se c'è già
  (in quel caso rileggi con `by-catalog`).
- `PATCH /api/v1/library/{id}/status` `{ status }` → 200. `DELETE /api/v1/library/{id}` → 204.
- Stati (sensibili alle maiuscole): `planned`, `inProgress`, `completed`, `onHold`, `dropped`.
  Lo stato **segue gli episodi lato server** (primo visto: planned→inProgress; tutti gli
  episodi regolari visti → completed). Dopo ogni scrittura rileggi, non ricalcolare.
  `PATCH status = completed` su una serie segna visti **tutti** gli episodi regolari.
- Episodi: `GET /api/v1/library/{id}/episodes/watched` → array di `trackingId`;
  `PUT /api/v1/library/{id}/episodes/watched` `{ episodeIds: [trackingId…] (1–500), watched: true|false }`
  → 204. Episodio non ancora uscito → 400. Episodi visti con data: contratto §5.
- Limite: 60 scritture al minuto per utente su libreria/tracking, condiviso con l'app
  (il limite da 120 delle rotte nuove non vale qui): usa sempre le chiamate a gruppi.

**Catalogo** (serve il Bearer, 90 richieste/min per utente)
- `GET /api/v1/catalog/anime/tmdb/tv:{id}` → dettaglio; stagioni in `typeSpecific.seasons[]`
  (`number`, `episodeCount`, `isSpecial`).
- `GET /api/v1/catalog/anime/tmdb/tv:{id}/seasons/{n}` → `{ season, episodes[] }`; episodio:
  `seasonNumber, episodeNumber, trackingId, isSpecial, airDate: { year, month, day }` (mese
  e giorno possono essere null).

**Profilo e notifiche** (esistenti)
- `GET /api/v1/users/me/profile`, `PATCH /api/v1/users/me/profile/nickname`.
- `GET /api/v1/notifications?pageSize=&cursor=&unreadOnly=` → `{ items[], hasNextPage,
  unreadCount, nextCursor }`; item: `id, type, mediaType, provider, externalId, seasonNumber,
  episodeNumber, mediaTitle, episodeTitle, releasedAtUtc, createdAtUtc, ...` (leggi lo
  schema con Zod tollerante ai campi in più). `GET /api/v1/notifications/unread-count`,
  `POST /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all`.

**Modulo AniGate (nuovo, lo sta aggiungendo il backend)**: vedi l'appendice, copiata da
`contratto_api_totally_anigate.md`. **Non è ancora online**: si implementa sul contratto e
si prova con il finto To:Tally del blocco I. La prova vera si fa dopo il deploy.

**AniZip** (`https://api.ani.zip/mappings?anilist_id={id}`, pubblico, senza chiave):
`mappings.themoviedb_id`, `mappings.type` e `episodes` (chiave = numero episodio AniList,
"1", "2"…; ogni episodio ha `airDate` `YYYY-MM-DD`, `airDateUtc`, `seasonNumber`,
`episodeNumber`). **Stagione ed episodio di AniZip sono numerati come TVDB, non TMDB**
(Bleach TYBW parte 2: TVDB stagione 17, TMDB stagione 2): la traduzione si fa con le date.
`?themoviedb_id={id}` restituisce **una sola** voce AniList (di solito la prima stagione).

---

## A. Configurazione
`src/config/totally.ts`: base URL To:Tally (default `https://totally-api.duckdns.org`,
sovrascrivibile da `TOTALLY_API_URL`, che serve solo all'e2e), base URL AniZip, timeout e
TTL. Nessun altro file contiene questi domini. In fondo a `.env.example`: commento +
`TOTALLY_API_URL=` vuoto. Solo lato server.

## B. Client To:Tally (`src/server/totally/`)
- Helper HTTP esistente (`src/server/http.ts`), timeout esplicito, Zod su ogni risposta.
- **Login, refresh e logout mai ritentati in automatico.** Le GET sì, col retry normale;
  le scritture idempotenti (PUT/DELETE) sì; i POST no, **tranne** `watch-time`, che si
  può ritentare perché porta un `eventId` (lo stesso nei tentativi).
- **Un solo refresh alla volta per sessione**: mappa in memoria `sessionId → Promise`
  (guardia su `globalThis` contro HMR). Nuovo refresh token salvato nel DB **prima** di
  usare il nuovo access token.
- Access token solo in memoria (per sessione), rinnovato 60 s prima della scadenza o dopo
  un 401 (una volta). Refresh fallito con 400/401 → sessione AniGate chiusa, si torna al login.
- 429: rispetta `Retry-After`. Catalogo: richieste in fila, una alla volta.
- Token, password e header `Authorization` **mai** in log, errori mostrati o browser.

## C. Login con To:Tally, via account locali e sync
- `/login`: email + password di To:Tally (testi IT/EN come il resto). Errori chiari:
  credenziali (401), troppi tentativi (429), To:Tally non raggiungibile (rete/timeout/503).
  Sotto: "Non hai un account? Crealo dall'app To:Tally."
- Sessione: cookie come oggi (`anigate_session`, httpOnly, `SameSite=Lax`, senza scadenza).
  Tabella `sessions` rifatta: `id` (SHA-256 del token del cookie), `totally_user_id`,
  `email`, `display_name`, `refresh_token_enc`, `refresh_expires_at`, `created_at`,
  `expires_at` (30 giorni). Logout = `POST /auth/logout` + cancella la riga.
- Cifratura del refresh token: AES-256-GCM, chiave in `data/totally.key` (32 byte casuali,
  creata al primo uso; `data/` è già ignorata da git).
- **Elimina**: pagina `/register`, cambio password locale, la sync LAN per intero
  (`src/server/sync/*`, `/pair`, `PairForm`, `PeerTable`, `SyncRefresher`,
  `src/app/api/sync/*`, `_actions/sync.ts`, avvio in `instrumentation.ts`), backup/export/
  import (`api/account/export`, `ImportForm`, `server/account/backup.ts`, `legacy.ts`),
  hash delle password, codice di migrazione dai dati "di prima degli account". Togli i
  relativi pulsanti/link dall'interfaccia e le chiavi di traduzione non più usate.
- Migrazione Drizzle 0003: rimuove `users`, `progress`, `watchlist`, `notifications`,
  `user_settings`, `local_device`, `sync_meta`, `sync_peers`, le colonne di sync; ricrea
  `sessions`; aggiunge `outbox` (blocco G). Restano `media`, `episodes`, `kv_cache`,
  `provider_state`.

## D. Traduttore AniList ↔ To:Tally (`src/server/totally/mapping.ts`)
Output per `anilistId`, in `kv_cache` (`totally:map:<anilistId>`):
`{ anilistId, kind: "tv"|"movie"|"none", externalId, episodes: [{ anilist, season,
episode, trackingId }], unmatched: [n], status: "green"|"yellow"|"red", reason }`.
1. AniZip → `themoviedb_id`, `type`. Nessun ID → `none`, rosso. Film → `movie:<id>`, verde.
2. Serie: dettaglio To:Tally → stagioni; scarica prima la stagione con lo stesso numero
   della stagione TVDB di AniZip, poi le altre regolari solo se restano episodi senza
   corrispondenza. Mai la stagione 0.
3. Per ogni episodio AniList con data: candidati TMDB a **±1 giorno**. Uno → abbinato. Più
   nello stesso giorno → in ordine di numero. Nessuno → `unmatched`. Mai due abbinamenti
   sullo stesso episodio TMDB. Episodi senza data (non usciti) non contano.
4. Verde = tutti gli usciti abbinati; giallo = una parte; rosso = nessuno.
5. Correzioni manuali in `src/config/totally-overrides.ts` (vuoto):
   `anilistId → { externalId, season, firstEpisode }`, vincono sul calcolo.
6. Cache 7 giorni se l'anime è finito, 12 ore se in corso; errori non in cache.
7. **Al contrario** (To:Tally → AniList), per mostrare la libreria: AniZip
   `?themoviedb_id=` dà la prima voce AniList; da lì la catena prequel/sequel AniList che
   AniGate già calcola per "Seasons & related"; si traduce ogni voce della catena e si
   tengono quelle con lo stesso `externalId`. Indice inverso in `kv_cache`.

## E. Watchlist, stati ed episodi su To:Tally
Corrispondenza stati AniGate ↔ To:Tally: `watching`↔`inProgress`, `completed`↔`completed`,
`dropped`↔`dropped`, `planning`↔`planned`; `onHold` si mostra come Watching con
l'etichetta "In pausa su To:Tally" e AniGate non lo scrive mai.
- **Lettura**: libreria To:Tally (mediaType anime) + `extra-watchlist` (titoli senza TMDB).
  Gli anime della extra-watchlist sono **privati di AniGate**: nell'app non compaiono
  (avvisa con una piccola nota "solo su AniGate" sulla riga). Una serie TMDB con più stagioni AniList: lo stato di ogni stagione AniList si ricava
  dagli episodi visti nel suo intervallo (tutti = Completed, alcuni = Watching, nessuno =
  stato della serie, cioè Planned o Dropped). Le stagioni AniList senza episodi visti e
  non la prima non compaiono in watchlist (se la serie è planned compare solo la prima).
- **Scrittura**:
  - Aggiungi/cambia lista: titolo tradotto → `POST /library` (409 → `by-catalog`) o
    `PATCH status`; **"Completed" su una stagione non si scrive come stato** (segnerebbe
    tutta la serie): si segnano visti gli episodi di quella stagione con
    `PUT episodes/watched`. Titolo `none` o rosso → `extra-watchlist`.
  - Rimuovi: se la serie TMDB ha altre stagioni AniList con episodi visti, chiedi conferma
    ("rimuove tutta la serie da To:Tally, anche gli episodi visti"); poi `DELETE`.
  - Titolo giallo: si scrive solo per gli episodi abbinati.
- **Episodio visto** (oltre l'80%, come oggi): `watchedAtUtc` nella posizione (blocco F)
  e, se l'episodio è tradotto, `PUT episodes/watched` con il suo `trackingId` (titolo non in
  libreria → prima `POST /library` con `inProgress`). Per gli anime TMDB la verità è il
  tracking di To:Tally; `watchedAtUtc` è solo la cronologia di AniGate.
- Pallini "visto" nella pagina dell'anime: per gli episodi tradotti, **solo** il tracking
  To:Tally (se l'utente toglie la spunta nell'app, sparisce anche in AniGate); per quelli
  non tradotti, `watchedAtUtc` delle posizioni.

## F. Posizioni, Continue watching, History, calendario, impostazioni, profilo, notifiche
- **Posizioni** (contratto §1): il player continua a salvare ogni 5 s, ma in cache
  locale; verso To:Tally si manda al massimo ogni 30 s, alla pausa, al cambio episodio e
  all'uscita dalla pagina (a gruppi). Continue watching e History leggono `GET playback`.
- **Calendario a minuti** (contratto §3): i secondi accumulati si mandano con
  `POST watch-time` ogni 30 s (e all'uscita), ogni invio con un `eventId` UUID nuovo,
  conservato con l'invio in coda così i tentativi successivi lo riusano. Giorno = giorno locale del PC, come oggi.
- **Impostazioni** (contratto §2): lingua, auto skip opening (`openingAt.<anilistId>`),
  titoli nascosti da Continue watching (`continueHidden.<anilistId>`) e le altre chiavi
  utente che oggi stanno in `user_settings`. Letture in cache breve (30 s).
- **Profilo**: nickname = `displayName` di To:Tally (`GET/PATCH profile`). Avatar resta
  com'è (IndexedDB del browser).
- **Notifiche**: si usano quelle di To:Tally (lista, conteggio non lette, segna letta,
  segna tutte). Elimina il job e la tabella locale delle notifiche e le opzioni
  "notifiche per lista" dalle Impostazioni (le preferenze sono nell'app To:Tally).

## G. Coda di uscita e To:Tally non raggiungibile
- Tabella `outbox` (id, session/user, tipo, payload JSON, tentativi, prossimo tentativo,
  creato). Scritture fallite per rete/timeout/5xx/429 vanno in coda e ripartono con
  backoff da un job (non i 4xx diversi da 429: errore mostrato).
- Le posizioni in coda si fondono (ultima per anime+episodio). `watch-time` in coda **non**
  si fonde: ogni voce tiene il suo `eventId`.
- Date: `updatedAtUtc` e `watchedAtUtc` mai nel futuro (To:Tally rifiuta oltre 5 minuti):
  usa l'ora attuale; un 400 per data futura non va in coda, si scarta e si registra.
- To:Tally irraggiungibile in lettura: si mostra l'ultima cache se c'è, con un avviso
  "To:Tally non raggiungibile, dati di HH:MM"; altrimenti uno stato di errore chiaro.

## H. Pagina "Controlla traduzione" (`/settings/totally`)
Elenca i titoli della watchlist: titolo, ID AniList, `externalId`, intervalli leggibili
("AniList 1–12 → stagione 4, episodi 17–28"), semaforo e motivo, pulsante "Ricalcola" per
riga. Link dalle Impostazioni. Nessuna scrittura.

## I. Finto To:Tally per l'e2e
Rotta `src/app/api/fake-totally/[...path]/route.ts`, attiva **solo** se
`TOTALLY_FAKE=1` (altrimenti 404), che implementa in memoria quello che serve allo smoke:
login con credenziali fisse, refresh, libreria vuota, playback, settings, watch-time,
notifiche vuote, catalogo minimo. `playwright.config.ts` avvia il server con
`TOTALLY_FAKE=1` e `TOTALLY_API_URL=http://localhost:<porta>/api/fake-totally`. Lo smoke
fa login invece di registrarsi; il controllo "tutte le richieste del browser verso
localhost" resta. AniZip nello smoke: nessuna chiamata necessaria (lo smoke non apre la
pagina di controllo traduzione).

## J. SPEC (sul branch)
- §1, §2, §14: AniGate è un client di To:Tally; **l'eccezione LAN sparisce** e la sostituisce
  l'**Eccezione To:Tally (in attesa di approvazione del prof)**: solo il server di AniGate
  contatta in HTTPS `totally-api.duckdns.org` (dati dell'utente) e `api.ani.zip`
  (traduzione degli ID), entrambi in `src/config/totally.ts`; token solo sul server,
  cifrato; nessuna porta in ascolto oltre localhost; il browser parla solo con localhost.
- §5 modello dati: SQLite = cache + sessioni + outbox.
- §17/§18: via account locali e sync; login To:Tally.
- Nuova §20 "To:Tally": blocchi B–H in breve, con il riferimento al contratto.
- README: come si entra (account To:Tally), niente più firewall per la sync.

## Test (al minimo)
- Elimina i test della sync e degli account locali se esistono.
- Un solo test unitario nuovo, senza rete: l'abbinamento per data del blocco D (1 a 1;
  parte 2 che parte dall'episodio 17 della stagione 4; due episodi lo stesso giorno;
  episodio senza candidato; stagione TVDB diversa da TMDB).
- Durante il lavoro solo lint e typecheck. Alla fine una volta: lint, typecheck, test,
  build, e2e smoke.

## Esito
Cosa hai fatto blocco per blocco, file toccati/eliminati, dubbi, cosa non si può provare
finché il modulo AniGate non è online, e i comandi PowerShell (uno per riga, niente `&&`)
per: passare al branch, avviare, fare login con l'account To:Tally, aprire "Controlla
traduzione".

---

## Appendice: contratto API del modulo AniGate (da `contratto_api_totally_anigate.md`)

Tutte le rotte con Bearer, solo sull'utente del token, JSON camelCase, ProblemDetails,
date ISO 8601 UTC. `anilistId` > 0, `episode` ≥ 1.

1. **Posizioni**: `GET /api/v1/anigate/playback?limit=50` (1–200, più recenti prima) →
   `{ items: [PlaybackItem] }`; `GET /api/v1/anigate/playback/{anilistId}` → `{ items }`;
   `PUT /api/v1/anigate/playback` `{ items: [PlaybackItem] (1–100) }` → 204 (upsert, vince
   `updatedAtUtc` più recente; `watchedAtUtc` una volta valorizzato resta la prima data);
   `DELETE /api/v1/anigate/playback/{anilistId}` → 204.
   `PlaybackItem = { anilistId, episode, positionSeconds, durationSeconds|null,
   watchedAtUtc|null, updatedAtUtc }`.
2. **Impostazioni**: `GET /api/v1/anigate/settings[?prefix=]` →
   `{ items: [{ key, value, updatedAtUtc }] }`; `PUT /api/v1/anigate/settings/{key}`
   `{ value }` → 204; `DELETE …/{key}` → 204. Chiave 1–200 `[A-Za-z0-9._:-]`, valore ≤ 16 KB,
   ≤ 500 chiavi e 1 MB in totale per utente.
3. **Tempo guardato**: `POST /api/v1/anigate/watch-time` `{ eventId (UUID nuovo per ogni invio), day: "YYYY-MM-DD", seconds: 1..3600 }`
   → 204 (somma atomica; stesso `eventId` ripetuto = ignorato, quindi si può ritentare); `GET /api/v1/anigate/watch-time?from=&to=` (≤ 400 giorni) →
   `{ items: [{ day, seconds }] }`.
4. **Watchlist senza TMDB**: `GET /api/v1/anigate/extra-watchlist` →
   `{ items: [{ anilistId, state, createdAtUtc, updatedAtUtc }] }`;
   `PUT /api/v1/anigate/extra-watchlist/{anilistId}` `{ state }` (`watching|completed|dropped|planning`)
   → 204; `DELETE …/{anilistId}` → 204.
5. **Episodi visti con data**: `GET /api/v1/library/{libraryEntryId}/episodes/watched/details`
   → `{ items: [{ trackingId, watchedAtUtc|null }] }` (stagione e numero si ricavano dalle stagioni del catalogo).
Limite dedicato 120/min per utente, **solo** per `/api/v1/anigate/*`; libreria e tracking
restano nel limite di 60/min condiviso con l'app. Date oltre 5 minuti nel futuro → 400.
Dati privati di AniGate: l'app non li legge mai.
