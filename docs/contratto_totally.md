# Contratto API: modulo AniGate nel backend To:Tally (v1.1, 18/12, approvato dal Claude di To:Tally con 4 correzioni)

Stesso testo nel prompt per il Claude di To:Tally e in appendice al task 013 di AniGate.
Se uno dei due lati deve cambiarlo, si aggiorna questo file e poi l'altro lato.

Tutte le rotte: `Authorization: Bearer <accessToken>` di To:Tally, agiscono solo
sull'utente del token (`sub`). JSON camelCase. Errori ProblemDetails come il resto
dell'API. Date ISO 8601 UTC. `anilistId` è un intero > 0, `episode` un intero ≥ 1.

## 1. Posizioni di riproduzione (Continue watching, History, "visto" per titoli non TMDB)
Una riga per (utente, anilistId, episode).

- `GET /api/v1/anigate/playback?limit=50`
  → 200 `{ items: [PlaybackItem] }`, ordinati per `updatedAtUtc` decrescente, `limit` 1–200.
- `GET /api/v1/anigate/playback/{anilistId}`
  → 200 `{ items: [PlaybackItem] }`, tutti gli episodi di quell'anime, per `episode`.
- `PUT /api/v1/anigate/playback`
  body `{ items: [PlaybackItem] }`, da 1 a 100 elementi → 204.
  Upsert per (anilistId, episode). Se la riga esiste e ha `updatedAtUtc` più recente di
  quella inviata, quella inviata si ignora (vince il dato più recente, non l'ultimo
  arrivato). `watchedAtUtc`, una volta valorizzato, non torna mai null e non si sposta
  in avanti (resta la prima volta).
- `DELETE /api/v1/anigate/playback/{anilistId}` → 204 (toglie tutte le righe dell'anime).

`PlaybackItem` = `{ anilistId, episode, positionSeconds (int ≥ 0), durationSeconds (int > 0 | null),
watchedAtUtc (string | null), updatedAtUtc (string) }`.

## 2. Impostazioni AniGate (chiave → valore JSON)
Lingua, auto skip opening, titoli nascosti da Continue watching, preferenze varie.

- `GET /api/v1/anigate/settings` (facoltativo `?prefix=`) → 200
  `{ items: [{ key, value, updatedAtUtc }] }`.
- `PUT /api/v1/anigate/settings/{key}` body `{ value }` (qualsiasi JSON) → 204.
- `DELETE /api/v1/anigate/settings/{key}` → 204.
Limiti: `key` 1–200 caratteri `[A-Za-z0-9._:-]`; `value` serializzato ≤ 16 KB;
massimo **500 chiavi e 1 MB in totale** per utente (oltre → 422).

## 3. Tempo guardato per giorno (calendario attività)
- `POST /api/v1/anigate/watch-time` body `{ eventId, day: "YYYY-MM-DD", seconds: 1..3600 }` → 204.
  `eventId` = UUID generato da AniGate per ogni invio. **Somma** atomica ai secondi già
  salvati per quel giorno; un `eventId` già visto viene ignorato (ripetere dopo un timeout
  non somma due volte).
- `GET /api/v1/anigate/watch-time?from=YYYY-MM-DD&to=YYYY-MM-DD` (intervallo ≤ 400 giorni)
  → 200 `{ items: [{ day, seconds }] }`.

## 4. Watchlist per anime senza ID TMDB
Per i titoli AniList che non si traducono in TMDB (la libreria To:Tally per gli anime
accetta solo TMDB). Gli altri titoli usano la libreria normale.
- `GET /api/v1/anigate/extra-watchlist` → 200
  `{ items: [{ anilistId, state, createdAtUtc, updatedAtUtc }] }`.
- `PUT /api/v1/anigate/extra-watchlist/{anilistId}` body `{ state }` → 204.
  `state` ∈ `watching | completed | dropped | planning` (stati di AniGate). **`onHold` non è
  accettato** (400): per i titoli senza TMDB AniGate non offre "On hold".
- `DELETE /api/v1/anigate/extra-watchlist/{anilistId}` → 204.

## 5. Episodi visti con data (libreria esistente)
- `GET /api/v1/library/{libraryEntryId}/episodes/watched/details` → 200
  `{ items: [{ trackingId, watchedAtUtc }] }` del ciclo attivo (stagione e numero li ricava
  AniGate dalle stagioni del catalogo, che già scarica)
  (`watchedAtUtc` può essere null, come nel DB).

## Regole comuni
- `updatedAtUtc` o `watchedAtUtc` oltre 5 minuti nel futuro → 400. AniGate non manda mai
  date future: se l'orologio del PC è avanti, usa al massimo "adesso".
- **Dati privati di AniGate:** posizioni, impostazioni, tempo guardato ed extra-watchlist
  non li legge mai l'app (né Library, stati, notifiche, ricerca). Gli anime della
  extra-watchlist **non compaiono nell'app**.
- Per un anime con ID TMDB, "visto" si registra **solo** con le API di tracking esistenti;
  `watchedAtUtc` delle posizioni è solo la cronologia di AniGate, non la verità.
- Il limite dedicato (120/min) vale solo per le rotte `/api/v1/anigate/*`. Le API
  esistenti (libreria, tracking) restano nel limite di 60/min condiviso con l'app.
- Limite di scrittura: policy dedicata di 120 scritture al minuto per utente.
- I dati seguono l'account: inclusi nell'eliminazione dell'account (e nell'export, se
  esiste) come gli altri dati personali.
- Niente cambiamenti alle API esistenti usate dall'app.

## Appendice: API esistenti di To:Tally usate da AniGate (verificate sul codice, main d4f22d53)

### Libreria a pagine
`GET /api/v1/library?mediaType=anime&status=<s>&query=<testo>&sort=recent|title|status&direction=asc|desc&page=<n>&pageSize=<1-50>&cursor=<c>`
- Tutti i filtri si combinano (`status`, `query` max 100 caratteri, `favorites=true`).
  `status` ∈ `planned|inProgress|completed|onHold|dropped` (sensibile alle maiuscole).
- Risposta 200: `{ items: [LibraryCard], page, pageSize, hasNextPage, nextCursor, totalCount }`.
  `LibraryCard = { id, mediaType, provider, externalId, title, artworkUrl|null, status,
  isMetadataFallback, isFavorite, lastActivityAtUtc }`.
- `totalCount` = quanti titoli corrispondono **ai filtri**; c'è solo nella prima pagina
  (senza `cursor`), nelle successive è null.
- Paginazione a cursore: pagina 1 senza `cursor`; per la pagina n+1 manda `page=n+1` **e**
  il `nextCursor` ricevuto (page > 1 senza cursor → 400). Se la libreria cambia mentre
  scorri → **409** "Library activity changed": riparti dalla pagina 1.
- Per il riepilogo del profilo: `status=<s>&pageSize=1`, leggi `totalCount`.

### Stato di più titoli in una chiamata
`POST /api/v1/library/lookup` body `{ items: [{ mediaType, provider, externalId }] }` (1–100)
→ 200 **array** di `LibraryEntry` solo per i titoli presenti in libreria (quelli assenti non
compaiono): `{ id, mediaType, provider, externalId, status, createdAtUtc, updatedAtUtc, title,
artworkUrl, isMetadataFallback, isFavorite, lastActivityAtUtc }`. 0 o più di 100 elementi → 400.

### Episodi visti con data
`GET /api/v1/library/{libraryEntryId}/episodes/watched/details` → 200
`{ items: [{ trackingId, watchedAtUtc|null }] }`.

### Ricerca catalogo
`GET /api/v1/catalog/search?mediaType=anime&provider=tmdb&query=<titolo>` → 200
`{ provider, items: [CatalogSearchItem], pagination }`.
`CatalogSearchItem = { provider, externalId, mediaType, title, alternativeTitle|null,
originalTitle|null, startDate: { year, month, day } | null, ... }` (campi in più tollerati).
Forma presa dal codice di To:Tally (task 015), non ancora verificata su una risposta vera.
Uso in AniGate (task 015): coda del catalogo "user"; collegamento automatico solo con
**esattamente un** risultato con anno di inizio uguale (±1) a quello AniList e titolo
uguale dopo normalizzazione (minuscole, senza punteggiatura e spazi) a un titolo AniList;
"Collega a To:Tally" mostra i risultati e l'utente sceglie (`tmdbLink.<anilistId>`, §2).

### Limiti
`/api/v1/anigate/*`: policy `AniGateMutation`, 120 scritture/min per utente. Libreria e
tracking: 60/min per utente, condivisi con l'app. Catalogo: 90/min.
