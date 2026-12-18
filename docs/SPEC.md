# SPEC — AniGate (test di promozione, solo localhost)

Fonte di verità del progetto. Nessun task può contraddirla. Se un task è in
conflitto con questo file, il task si ferma e si corregge la SPEC.

## 1. Obiettivo

Applicazione web che gira solo su localhost, non deployata, non pubblica.
Permette di cercare titoli, tenerne traccia (watchlist, progresso al
secondo, "continua a guardare"), ricevere notifiche di nuovi episodi e
riprodurre gli episodi in un player HLS interno. I dati personali sono
legati ad account locali e privati e si sincronizzano tra i PC della stessa
rete di casa (§18).

I metadati arrivano da AniList (GraphQL pubblico). I flussi video arrivano
da provider esterni, contattati **solo lato server**. Il browser parla
esclusivamente con localhost.

## 2. Vincoli non negoziabili

- Solo `localhost`. Nessun deploy, nessun dominio, nessuna CDN. Il server
  dell'app ascolta solo su localhost (`next dev -H localhost`,
  `next start -H localhost`).
- **Eccezione LAN (approvata dal prof, task 003):** solo il servizio di sync
  (§18) ascolta sulla rete locale, su una porta dedicata, espone solo le API
  di sync, accetta e contatta solo indirizzi privati. L'app web e il browser
  restano su localhost.
- Account locali e privati (§18), senza funzioni community: niente
  commenti, niente condivisione, niente profili pubblici, niente voti.
- I provider si leggono **solo** da `src/config/providers.ts`. Nessun
  dominio hardcoded altrove, mai nel client.
- Nessuna richiesta di rete dal browser verso host esterni.
- Nessun player di terze parti in iframe: riproduzione sempre via HLS
  interno.
- Nessuna dipendenza a pagamento, nessuna API key obbligatoria.

## 3. Flusso funzionale

1. **Ricerca** → route server → GraphQL AniList → risultati → upsert in
   `media`.
2. **Scheda** → se non ci sono righe in `episodes` per il media, chiama
   `ensureEpisodes(mediaId)`.
3. `ensureEpisodes` interroga gli adapter **in ordine di priorità** e
   **persiste tutto ciò che risponde**, non solo il primo.
   Se nessun adapter risponde, imposta `media.availability = "unavailable"`
   e `media.unavailable_at = now`.
4. **`unavailable` scade dopo 24h**: al primo accesso successivo si
   ritenta da solo. In scheda c'è anche un pulsante "riprova" che azzera il
   flag immediatamente.
5. **Play** → `resolve(mediaId, episodeNumber)`: prova i provider che
   hanno quell'episodio, in ordine di priorità, con fallback sul
   successivo a ogni errore.
6. **Proxy** → `/api/proxy` firmato → HLS → player.
7. **Progresso** → posizione in secondi (`position_seconds`) salvata ogni
   5s in `progress`, ripresa automatica.

Tutte le pagine richiedono un account (§18), tranne `/login`, `/register`
e `/pair`. Watchlist, progresso, cronologia, notifiche e preferenze sono
dell'account; catalogo, episodi, cache e stato dei provider sono
dell'installazione.

## 4. Provider e adapter

`src/config/providers.ts` esporta:

```ts
export type ProviderConfig = { name: string; base: string; priority: number };
export const PROVIDERS: ProviderConfig[] = [
  { name: "p1", base: "", priority: 1 },
  { name: "p2", base: "", priority: 2 },
  { name: "p3", base: "", priority: 3 },
  { name: "p4", base: "", priority: 4 },
];
```

- `base === ""` → adapter ignorato.
- Le basi reali le compila l'umano, non l'agente. I nomi restano anonimi.
- Un adapter disattivato da `provider_state` viene saltato da
  `ensureEpisodes` e `resolve`, ma resta sondato dall'health check.

### 4.1 Modalità mock

- Con `ANIGATE_MOCK=1` l'unico adapter attivo è `mock`; i provider di
  `providers.ts` sono ignorati. Con il mock spento le route `/api/mock/*`
  rispondono 404.
- Il mock restituisce, per ogni `anilistId`, tanti episodi quanti ne ha
  l'anime su AniList (`episodes`; se manca, prossimo episodio in uscita − 1;
  se manca anche quello, 3; al massimo 5000), uno stream HLS locale e un
  sottotitolo SRT servito da `/api/mock/subs/<epId>.srt` (task 006: serve
  una scheda con molti episodi).
- Lo stream è una copia locale di 20 s di *Big Buck Bunny* (CC BY 3.0,
  attribuzione in `fixtures/hls/LICENSE.md`): master con due varianti
  (240p, 380p) in `fixtures/hls/`, servite da `/api/mock/hls/*` con una
  allowlist di nomi file. Passa comunque da `/api/proxy` come uno stream
  reale. Nessuna rete richiesta.

## 5. Modello dati (SQLite, Drizzle)

- `media`: id, anilist_id UNIQUE, title, cover_url, episodes_count, status,
  season_year, format, season, average_score (0-100), next_episode,
  availability (ok|unavailable), unavailable_at, last_winning_provider.
  È anche il "catalogo locale" della ricerca per lettera (§10).
- `episodes`: id, media_id, number, provider, ep_id,
  UNIQUE(media_id, number, provider)
- `kv_cache`: key, value, expires_at
- `provider_state`: provider, enabled, consecutive_failures, latency_ms,
  last_checked_at

Dati utente (sincronizzati, §18). Ogni riga ha anche le colonne di sync
`updated_at`, `device_id`, `deleted_at` (tombstone) e `rev` (contatore
locale, non viaggia in rete):

- `users`: id (UUIDv5 del nome utente), username UNIQUE (minuscolo),
  password_hash (scrypt), created_at
- `progress`: id, user_id, media_id, episode_number, position_seconds,
  duration_seconds (durata dell'episodio, se nota), watched_at (prima volta
  oltre l'80% della durata: l'episodio è "visto"; un secondo passaggio non
  conta di nuovo). UNIQUE(user_id, media_id, episode_number). Il progresso
  salvato prima del task 006 non ha durata: non risulta visto.
- `watchlist`: id, user_id, media_id, state, created_at.
  UNIQUE(user_id, media_id). 4 liste (task 006): `watching` (Watching),
  `completed` (Completed), `dropped` (Dropped), `planning` (Planned);
  l'elenco vive nel codice (`src/lib/watchlist-states.ts`), la colonna
  resta testo. Il vecchio `paused` (in pausa) diventa `watching`: dalla
  migrazione 0002, e anche quando arriva da sync o backup di un dispositivo
  non aggiornato.
- `notifications`: id, user_id, media_id, episode_number, airing_at, seen.
  UNIQUE(user_id, media_id, episode_number): al più una notifica per
  account, anime ed episodio.
- `user_settings`: id, user_id, key, value (JSON). UNIQUE(user_id, key).
  Chiavi: le preferenze (`src/server/preferences.ts`, comprese
  `autoplay`, `autoplayNext`, `autoSkip` del player e
  `notifyWatching` / `notifyCompleted` / `notifyDropped` /
  `notifyPlanning`, l'opzione notifiche di ogni lista: predefinite attive
  per Watching e Planned, spente per Completed e Dropped, e `language`,
  lingua dell'interfaccia `en` / `it`, predefinita `en`, task 009),
  `profile.displayName` (nick, §10), `openingAt.<anilistId>` (Auto
  skip, §10), `continueHidden.<anilistId>` (task 009: ora ISO 8601 UTC in
  cui il titolo è stato tolto da "Continua a guardare", §10) e
  `watchMinutes.<YYYY-MM-DD>` (task 011: `{ "seconds": n }`, secondi di
  riproduzione reale nel giorno locale del PC, per l'activity calendar,
  §10; stesso giorno su due PC: vince l'ultimo salvataggio, come per ogni
  riga).

Stato locale, mai sincronizzato:

- `sessions`: id (SHA-256 del token), user_id, created_at, expires_at
- `local_device`: id (UUIDv4 di questa installazione), created_at
- `sync_meta`: key, value (`rev`, `remote_version`)
- `sync_peers`: device_id, name, host, port, shared_key, paired_at,
  last_sync_at, last_attempt_at, last_error, pull_cursor, push_cursor
- `legacy_watchlist`, `legacy_progress`, `legacy_notifications`: dati di
  prima degli account, spostati qui dalla migrazione 0001 e assegnati al
  primo account registrato (poi svuotate).

Tutte le date in ISO 8601 UTC. Nessun blob nel DB. L'immagine profilo non
è nel DB (§10).

Chiavi e vincoli:

- Chiavi primarie: `media.id`, `episodes.id` (autoincrement); `id` UUID
  (testo) per `users`, `progress`, `watchlist`, `notifications`,
  `user_settings`; `kv_cache.key`; `provider_state.provider`;
  `sessions.id`; `local_device.id`; `sync_meta.key`;
  `sync_peers.device_id`.
- Ogni `media_id` è foreign key su `media.id` con `ON DELETE CASCADE`;
  ogni `user_id` su `users.id` con `ON DELETE CASCADE`.
- `media.availability` vale `ok` di default; `provider_state.enabled` vale
  `true` e `consecutive_failures` vale `0` di default; `notifications.seen`
  vale `false` di default; `rev` e i cursori valgono `0`.
- File del DB: `data/anigate.db`, oppure il percorso in `DATABASE_PATH`
  (relativo alla cartella del progetto). Un DB col nome di prima viene
  spostato su questo una volta sola (§19). I test usano un DB proprio: Vitest
  un file temporaneo per worker, Playwright `data/e2e.db` ricreato a ogni
  run.
  Migrazioni SQL in `drizzle/`, generate con `pnpm db:generate`, applicate
  all'avvio da `instrumentation.ts`, da `scripts/migrate.mjs` (avvio a un
  comando, §17) e con `pnpm db:migrate`.

## 6. Interfaccia Adapter

```ts
type Sub = { lang: string; label: string; url: string };

interface Adapter {
  name: string;
  episodes(anilistId: number): Promise<{ number: number; id: string }[]>;
  resolve(epId: string): Promise<{ m3u8: string; subs: Sub[] }>;
}
```

- Base comune con fetch timeout 8s, retry max 2 con backoff esponenziale
  e jitter.
- Validazione Zod di ogni risposta esterna: forma non valida = errore,
  mai crash.
- Nessun adapter conosce gli altri.
- `Sub.url` è sempre l'URL diretto del file di sottotitoli (`.srt` o
  `.vtt`). Se il provider descrive i sottotitoli in JSON, è l'adapter a
  estrarre l'URL prima di restituirlo: il proxy riceve solo URL di file.
- Retry (`src/server/http.ts`): si ritenta su errore di rete, timeout, 429
  e 5xx; mai su altri 4xx. Eccezione: per AniList il 429 lo gestisce la
  coda (§8.1), quindi `http.ts` non lo ritenta (`retryOn429: false`). Ritardo = valore casuale in
  `[0, min(3000, 300 · 2^tentativo))` ms (full jitter).
- Il timeout di 8s copre tutta la risposta (header e body) per JSON,
  playlist e sottotitoli; per i flussi video copre solo l'arrivo degli
  header, perché il download dura più a lungo. Body oltre il timeout nel
  proxy: 504.

## 7. Proxy `/api/proxy`

- Richiede `u` (url) e `s` (firma HMAC-SHA256 base64url su `u`), verifica
  con `PROXY_SIGNING_SECRET`.
- Richiesta server-side con `Referer` e `Origin` coerenti con l'host
  target, User-Agent fisso da `.env`.
  *Stato:* `Referer`/`Origin` rimandati a un task successivo (decisione
  del 2026-12-15). Oggi `buildHeaders(url)` invia solo `User-Agent`.
- Inoltra `Range` e `Content-Type`. Non inoltra cookie né altri header del
  client. Verso il client passano solo `Content-Type`, `Content-Length`,
  `Content-Range`, `Accept-Ranges` (mai `Set-Cookie`).
- Redirect seguiti **solo** lato server, dentro `/api/proxy`, max 5 hop. Il
  browser non vede mai un redirect verso un host esterno: riceve solo la
  risposta finale da localhost.
  Implementazione: `redirect: "manual"` e un ciclo esplicito, perché serve
  l'URL finale come base per risolvere gli URI relativi delle playlist (con
  `"follow"` non è disponibile in modo affidabile). Oltre 5 hop: 502.
- Riscrittura playlist: ogni URI relativo o assoluto diventa
  `/api/proxy?u=<encoded>&s=<firma>`. Vale per le righe URI e per gli
  attributi `URI="..."` dei tag. Gli URI non http(s) (es. `data:`) restano
  invariati. Una risposta è playlist se il `Content-Type` contiene
  `mpegurl` o il path finisce in `.m3u8`.
- Sottotitoli: passano dal proxy come `text/vtt`. Se il provider serve
  `.srt`, conversione a VTT. Il JSON non arriva mai al proxy: vedi §6.
- Errori del provider inoltrati con lo stesso status; `Content-Type`
  sempre esplicito. Errori del proxy stesso: firma assente o errata 403,
  URL non valido 400, timeout 504, errore di rete o redirect oltre il
  limite 502, segreto mancante in `.env` 500.

## 8. Cache

- `episodes`: TTL 24h. `resolve`: TTL 1h.
- AniList, per tipo di dato: ricerca (anche elenco di uno studio) 1h,
  dettaglio 24h, liste della home (hero, trending, popolari, stagionali,
  top rated, coming soon, trend giornalieri `mediaTrends`, metadati per id)
  6h, airingSchedule (schedule, uscite per le notifiche) 1h, generi e tag
  24h, relazioni per "Stagioni e correlati" 7 giorni (task 009), durate
  degli episodi per l'activity calendar 24h (task 011, `DURATIONS`, 50 id
  per richiesta). Le liste della home arrivano da **una sola richiesta GraphQL** con un
  alias per lista (task 008, `HOME` in `src/server/anilist/queries.ts`):
  così la coda (§8.1) non le serializza a ~2 s l'una. Lo schedule resta a
  parte (TTL 1h, numero di pagine variabile).
  Risultato vuoto: 10 minuti, mai il TTL pieno. Errori (compresi 429 e
  risposte non valide): **mai in cache** (task 008).
- **Stale-while-revalidate AniList (task 008).** Il TTL qui sopra è il
  periodo "fresco" (`freshUntil` nel valore); la entry resta in `kv_cache`
  altri 7 giorni (`expires_at` = fresco + 7 giorni). Dato fresco: subito.
  Dato scaduto: subito anche lui, e intanto parte l'aggiornamento in
  background; se fallisce resta lo scaduto. Niente in cache: si aspetta
  AniList. Richieste uguali in contemporanea (stessa chiave) fanno una sola
  chiamata. Il job delle notifiche (§11) vuole le uscite aggiornate: aspetta
  AniList e usa lo scaduto solo se AniList fallisce. Episodi e `resolve` non
  cambiano: senza stale.
- Chiave di cache AniList = `anilist:` + SHA-256 di query + variabili
  (chiavi ordinate: l'ordine non cambia la chiave). Le query con variabili
  di tempo (finestre di trend e schedule, stagione corrente) salvano anche
  l'ultima risposta in `anilist:latest:` + SHA-256 di query + variabili
  stabili: quando la finestra cambia (nuovo giorno) la si mostra subito come
  dato scaduto mentre arriva quella giusta (task 008). Il job delle notifiche
  non la usa.
- **Catena delle stagioni (task 009).** "Stagioni e correlati" non apre più
  un dettaglio per ogni anello: una query `RELATIONS` chiede le relazioni
  di più titoli insieme (`id_in`, fino a 50) con due livelli di
  annidamento, e la catena prequel/sequel si visita a blocchi (al massimo 6
  richieste anche per franchise lunghi). Il risultato (titoli, formato,
  date, relazione) va in `kv_cache` con chiave `franchise:<anilistId>` per
  ogni titolo della catena: 7 giorni fresco, poi stale-while-revalidate come
  sopra (entry tenuta altri 7 giorni). Richieste uguali in contemporanea
  fanno un solo calcolo. La pagina non lo aspetta (streaming, §10).
- **Dimensioni dei banner (task 011).** AniList non le dà: per l'hero il
  server legge solo l'intestazione del `bannerImage` (al massimo 64 KB,
  `Range`, timeout 5 s, solo `https://s4.anilist.co`) e salva larghezza e
  altezza in `kv_cache` con chiave `banner-size:<url>` per 30 giorni.
  Errori mai in cache.
- Ogni anime che arriva da ricerca, liste della home e dettaglio viene
  salvato con upsert in `media` (lo schedule no: la scheda lo salva
  all'apertura).
- Su 403/410 dal proxy durante il play: invalida la entry `resolve`,
  ri-esegui una volta, ricarica la sorgente.
- `kv_cache` sempre con `expires_at`; nessuna entry senza scadenza.
- Mai più di un episodio in prefetch.
- Impostazioni → "Svuota cache" cancella tutto `kv_cache`; le entry scadute
  vengono cancellate anche dal job orario (§11).

### 8.1 Coda AniList (rate limit)

- Tutte le chiamate ad AniList passano da un'unica coda seriale (una alla
  volta, condivisa via `globalThis`).
- Intervallo tra due richieste = 60 s / limite + 100 ms. Limite iniziale
  90/min, poi quello dichiarato da AniList in `X-RateLimit-Limit` a ogni
  risposta (il 2026-12-15 era 30/min: intervallo 2,1 s).
- `X-RateLimit-Remaining: 0` → la coda attende `X-RateLimit-Reset` (max 60 s).
- 429 → tutta la coda si ferma per `Retry-After` (60 s se assente), poi la
  richiesta si ritenta **una** volta. `Retry-After` oltre 60 s: nessun
  retry, errore. L'errore finale non va in cache (task 008): con un dato
  scaduto in cache si mostra quello.
- Valori in `src/config/anilist.ts` (endpoint, limiti, host immagini).
  L'endpoint AniList non è un provider: vive lì e mai nel client.

## 9. Non tracciabilità

- Nessuna chiamata di rete dal browser se non verso localhost.
- `ANILIST_TOKEN` (se usato) e `PROXY_SIGNING_SECRET` solo lato server.
- User-Agent fisso e realistico da `.env` (`OUTBOUND_UA`).
- Nessun cookie persistito: ogni richiesta server-side in uscita parte
  pulita. Il browser riceve un solo cookie, di sessione (§18): httpOnly,
  `SameSite=Lax`, senza scadenza, solo per localhost.
- Telemetria di Next.js sempre disattivata: `NEXT_TELEMETRY_DISABLED=1` in
  testa agli script `dev`, `build`, `start`, `typecheck` di
  `package.json` e in `.env.example`.
- Egress e risoluzione: `server/http.ts` usa un resolver DoH
  (endpoint in `DOH_URL`, es. https://cloudflare-dns.com/dns-query) via
  undici Agent con `connect.lookup` custom. Se `OUTBOUND_PROXY` è
  impostato, il traffico esce dal proxy e il DoH è irrilevante.
  *Stato:* DoH rimandato a un task successivo (decisione del 2026-12-15).
  Oggi il dispatcher accetta un `lookup` iniettabile e usa di default il
  resolver di sistema.
- `next/image` solo con `remotePatterns` espliciti: s4.anilist.co. Le
  copertine le scarica il server di Next (timeout interno di 7 s), il
  browser chiede solo `/_next/image` su localhost.
  Caricamento (task 008): `sizes` uguale alla larghezza mostrata, lazy
  fuori dallo schermo; il primo banner dell'hero con `preload` e
  `fetchPriority="high"`, gli altri banner solo quando servono (slide già
  mostrate e la successiva).

### 9.1 Content Security Policy

La CSP è **sempre attiva**, in dev e in produzione. La applica
`src/proxy.ts` (convenzione "proxy" di Next 16, ex middleware) con un
nonce nuovo a ogni richiesta:

- nonce = `crypto.randomBytes(16).toString("base64")`;
- sulla **request**: header `x-nonce` e `Content-Security-Policy`. Next legge
  il nonce dalla CSP della request e lo applica ai suoi script inline;
- sulla **response**: la stessa `Content-Security-Policy`;
- matcher: tutte le pagine, esclusi `/api/*`, `/_next/static`,
  `/_next/image`, `favicon.ico` e le richieste di prefetch;
- il nonce richiede rendering dinamico: il layout radice chiama
  `await connection()`, quindi nessuna pagina è pre-renderizzata.

| Direttiva     | Produzione                  | Dev                                         |
|---------------|-----------------------------|---------------------------------------------|
| `default-src` | `'self'`                    | `'self'`                                    |
| `script-src`  | `'self' 'nonce-<valore>'`   | `'self' 'nonce-<valore>' 'unsafe-eval'`     |
| `style-src`   | `'self' 'unsafe-inline'`    | `'self' 'unsafe-inline'`                    |
| `media-src`   | `'self' blob:`              | `'self' blob:`                              |
| `img-src`     | `'self' data:`              | `'self' data:`                              |
| `connect-src` | `'self'`                    | `'self' ws://localhost:*` (HMR)             |
| `font-src`    | `'self'`                    | `'self'`                                    |
| `worker-src`  | `'self' blob:` (hls.js)     | `'self' blob:`                              |

Dev = `NODE_ENV === "development"`; ogni altro valore usa la colonna
produzione. `'unsafe-inline'` in `style-src` serve perché Tailwind e React
iniettano stili inline.

Header statici, sempre attivi e impostati da `next.config.ts`:
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: no-referrer`.

## 10. UI

Pagine, tutte raggiungibili dalla navigazione principale (task 006:
struttura e contenuti, i riferimenti in `docs/reference/`, fuori da git,
danno solo contenuti e disposizione; task 007: estetica dal design system
di Claude Design, export in `docs/design/`, fuori da git):

- Header (task 007): barra flottante con logo (link alla home; task 010:
  icona dell'app in piccolo + "AniGate", "Ani" bianco e "Gate" arancio), ricerca
  globale (il tasto "/" la mette a fuoco, fuori dai campi di testo; invio
  vuoto apre `/search`), campanella notifiche (contatore non lette,
  pannello con le ultime e "Vedi tutte") e menu dell'avatar: avatar, nick e
  @nome utente sul pulsante; nel menu Profilo, Watchlist, Impostazioni,
  Esci (task 009: niente "Modifica profilo"; task 011: niente Cronologia).
  Nessun link nella barra. Task 012: icona e "AniGate" centrati in
  verticale tra loro e con ricerca e avatar (il riquadro del testo è
  tagliato all'altezza delle maiuscole). Sotto i 640 px: logo (solo
  icona), icona della ricerca che apre la barra a tutta larghezza sopra
  l'header (✕ o Esc chiudono; cambiando pagina si chiude), campanella e
  avatar.
  Campo di ricerca (task 009): su `/search` mostra la `q` dell'URL (anche
  tornando indietro); uscendo da `/search` si svuota e il menu si chiude;
  aprendo un risultato dal menu istantaneo (clic o Invio) si svuota.
  Ricerca istantanea (task 008): da 2 caratteri, 250 ms dopo l'ultimo tasto,
  un menu a tendina (combobox ARIA) mostra fino a 8 risultati con poster
  piccolo, titolo, anno e formato, da `GET /api/search/suggest?q=` (solo
  localhost, sessione richiesta, testo validato con Zod, timeout 10 s: 504;
  errore AniList: 502). Usa la stessa ricerca AniList della prima pagina di
  `/search` con quel testo: stessa chiave di cache. Frecce su/giù per
  scegliere, Invio su un risultato evidenziato apre il titolo, Esc chiude;
  Invio senza selezione apre `/search?q=…` come prima. I testi già cercati
  restano in memoria nella pagina. Le form GET verso `/search` (header e
  filtri) usano `next/form`: navigazione client, niente ricarica completa.
- Niente footer (task 009). I suoi link restano raggiungibili: Questa
  stagione e In arrivo dai "Vedi tutti" di Discover → Season e Coming soon,
  Film e Serie TV dal filtro Formato di `/search`, Schedule è una sezione
  della home.
- Lingua (task 009): inglese predefinito, italiano in alternativa, scelta in
  Impostazioni → Preferenze (`language`, sincronizzata). Testi in
  `src/i18n/en.ts` e `src/i18n/it.ts` (stesse chiavi, controllate da
  TypeScript), `t()` unica per server (`getI18n()`) e client
  (`useI18n()`, `<T>`), nessuna dipendenza: al browser va solo il
  dizionario attivo. Date e numeri con `Intl` nella lingua scelta (`en` =
  formato `en-GB`, 24 h; `it` = `it-IT`); i dati AniList (titoli,
  sinossi, generi, studi) restano come arrivano, e così i nomi delle liste
  Watching / Completed / Dropped / Planned. Task 011: dalla sinossi si
  tolgono le note di fonte ("(Source: Crunchyroll)", "[Written by MAL
  Rewrite]" e simili) in un solo punto, `plainText` di
  `src/server/anilist/api.ts`, quindi ovunque. Formato e stato AniList hanno
  etichette leggibili nei dizionari (`format.*`, `status.*`, una sola mappa
  per card, carousel, ricerca, classifica e scheda): TV "TV Series", TV_SHORT
  "TV Short", MOVIE "Movie", SPECIAL "Special", OVA "OVA", ONA "ONA (web)",
  MUSIC "Music video"; RELEASING "Airing", FINISHED "Finished",
  NOT_YET_RELEASED "Upcoming", CANCELLED "Cancelled", HIATUS "On hiatus"
  (in italiano Serie TV, TV corto, Film, Speciale, OVA, ONA (web), Video
  musicale; In corso, Concluso, In arrivo, Cancellato, In pausa). Senza sessione (`/login`,
  `/register`, `/pair`) l'interfaccia è in inglese. `<html lang>` segue
  la lingua.
- Caricamento (task 009): skeleton con sheen al posto dei testi
  "Caricamento…" in ogni pagina (`loading.tsx`) e in ogni sezione in
  streaming, con la forma del contenuto che arriva.
- Loader dell'app (task 010): un solo componente `<AppLoader size />`
  (`src/components/brand/AppLoader.tsx`) col logo animato di
  `docs/brand/loader.svg`, copiato da `pnpm icons` in
  `public/brand/loader.svg` e servito come `<img>` locale: niente script né
  stili inline, quindi nessun conflitto con la CSP. Con
  `prefers-reduced-motion` mostra `public/brand/loader-static.svg` (stesso
  disegno senza animazioni). `role="status"` con "Loading…" /
  "Caricamento…" nascosto (`loading.generic`). Dove: avvio a freddo della
  home finché il warm-up non ha le liste (al centro, con "AniGate" sotto;
  con una cache anche scaduta non compare), buffering del player (al posto
  del pulsante play mentre il video carica), azioni lunghe nei pulsanti
  (versione piccola, es. "Load more" dello schedule). Gli skeleton restano
  per il contenuto delle pagine.
- Card di un anime ovunque: copertina, punteggio, numero episodi (senza
  icona elenco, task 009), titolo, tipo e anno; link alla scheda. Ogni "Vedi tutti" apre `/search` con i
  filtri già impostati.
- `/` home, dall'alto: hero carousel (trending con episodi in uscita:
  banner via next/image, titolo, tipo, anno, punteggio, episodi, sinossi
  breve, Play / Info / Aggiungi alla lista, scorrimento automatico, frecce,
  indicatori; task 009: niente box "Inizia/Riprendi episodio N"); Continua
  a guardare (almeno due righe, barra di avanzamento, numero episodio);
  Trending now
  (riga orizzontale); Discover (schede Season / Popular / Top rated) a
  sinistra e Top anime 1-10 (task 011: schede Sempre / Settimana / Oggi,
  aperta su Settimana) a destra;
  Schedule (7 giorni da oggi, ora locale, "Uscito" o countdown); Coming soon
  (badge "Presto"). Ogni sezione carica e fallisce da sola, con il suo stato
  di errore. Le liste AniList arrivano da una sola richiesta (§8, task 008):
  se quella fallisce, tutte le sezioni che ne dipendono mostrano il proprio
  errore; Continua a guardare (dati locali) e Schedule (richiesta a parte)
  restano indipendenti.
  Top anime: AniList non ha classifiche per periodo. Oggi = trend AniList
  (`mediaTrends`) del giorno più recente disponibile (finestra dalla
  mezzanotte UTC di due giorni fa); Settimana = somma dei trend degli ultimi
  7 giorni (finestra dalla mezzanotte UTC); Sempre = i più popolari di
  sempre.
  Hero (task 011; misure task 012): solo titoli con un `bannerImage` largo almeno 1500 px
  (dimensioni lette dal server, §8): AniList dà 24 candidati trending in
  uscita, il carousel ne tiene i primi 8 con un banner adatto; gli altri
  restano fuori. L'immagine riempie sempre tutta l'hero (`object-fit:
  cover`, centrata), con le sfumature scure per il testo; niente sfondi
  sfocati né mezze immagini. Da bordo a bordo della finestra (task 012).
  Da 640 px il banner, con l'hero alto 36vw tra 520 e 860 px; sotto i 640
  px `coverImage.extraLarge` con ritaglio verso l'alto del viso/titolo in
  una fascia corta in alto, testo sotto, pulsanti Play / Info / lista grandi
  su una riga, niente frecce (swipe), indicatori con area di tocco di 40 px.
  `sizes="100vw"`,
  qualità 85 (`images.qualities` = 75, 85), la prima slide caricata subito
  con priorità alta, mai ingrandite oltre la sorgente. Card e classifica
  usano `extraLarge` dove servono più pixel.
  Info (task 009) porta a `/anime/<id>?info=1`, quindi alla pagina del
  titolo scorsa fino alla card info (`#info`) e senza autoplay per quella
  apertura (la preferenza non cambia); Play invariato.
  Continua a guardare (task 009): X in alto a destra al passaggio del mouse
  (sempre visibile sui dispositivi touch) toglie il titolo solo da questa
  sezione: `continueHidden.<anilistId>` in `user_settings` con l'ora,
  quindi sincronizzato; watchlist, cronologia e progresso restano. Il
  titolo ricompare quando si salva un progresso più recente di quell'ora
  (si riguarda un suo episodio).
  Top anime (task 009): titolo di sezione vero, più grande delle schede;
  titolo, schede e classifica in un unico blocco; righe alte circa 2/3 di
  prima (poster più piccolo, meno padding, titolo su una riga con i
  puntini), sfondo con la copertina poco sfocata (3 px) e velo scuro per la
  leggibilità.
  Schedule (task 009): in ogni giorno le uscite in ordine di popolarità
  AniList decrescente (a parità, per ora); al primo caricamento le prime 10,
  poi "Load more" aggiunge blocchi di 10 (scelta: blocchi, non "tutte",
  per tenere corta la pagina) chiesti al server con una server action che
  legge lo schedule già in cache. L'ora resta su ogni riga. AniList non
  ordina le uscite per popolarità: il server chiede comunque la settimana
  (stessa query, stessa cache di prima), ma al browser arrivano solo le
  righe mostrate.
- `/search`: testo, formato, anno, stagione, stato, tag, studio,
  ordinamento, "Pulisci"; generi come chip a scelta multipla; filtro per
  iniziale A-Z e "#". Parametri GET validati con Zod: tutto lo stato è
  nell'URL. "Risultati per X" col totale, griglia di card, paginazione con
  numeri di pagina e precedente/successiva (24 per pagina). Niente filtro
  sub/dub: AniList non ha il dato.
  Totale: AniList restituisce un totale finto, quindi il totale è "aperto":
  "oltre N titoli" e numeri di pagina fino alla successiva nota, finché si
  arriva all'ultima pagina (lì il totale è esatto). Nessuna richiesta in
  più per contarli.
  Studio: AniList non filtra i media per studio; con uno studio si usa
  l'elenco degli anime dello studio (ordinamento e pagine), gli altri filtri
  non valgono e la pagina lo dice.
  Lettera: AniList non filtra per iniziale; il filtro cerca solo nel
  catalogo locale (`media`, gli anime già visti dall'app) con testo,
  formato, stato, anno e stagione, e la pagina lo dice.
- `/anime/<anilistId>`: rimanda a `/watch/<anilistId>/<ep>`
  sull'episodio da riprendere (ultimo toccato, o il successivo se è già
  visto), altrimenti il primo. Con `?info=1` (task 009) rimanda a
  `/watch/<anilistId>/<ep>?info=1#info`.
- `/watch/<anilistId>/<episodio>`: pagina unica scheda/player.
  Niente breadcrumb (task 009). Da 1536 px (task 012) il player a
  sinistra e gli episodi a destra, alti uguali, e sotto, a tutta larghezza,
  la scheda; sotto i 1536 px (telefono, tablet, portatile piccolo) una
  colonna: player a tutta larghezza, scheda, episodi (pannello alto al
  massimo 36rem, numeri in colonne secondo la larghezza).
  La scheda (task 012) in tre colonne da 1280 px: a sinistra solo la
  copertina; al centro titolo, generi, sinossi e, staccati di 28 px, i
  riquadri delle stagioni; a destra un pannello a parte con i badge di
  formato e stato in alto (etichette leggibili, niente episodio corrente:
  task 011) e sotto la lista Uscita, Episodi, Punteggio (evidenziato:
  stella, valore grande, "/ 10"), Preferiti, Studio, Durata (una riga per
  voce, etichetta attenuata a sinistra e valore a destra, separatori
  sottili). Sotto i 1280 px una sotto l'altra: copertina e titolo
  affiancati, pannello, sinossi, stagioni. Niente menu watchlist né
  prossimo episodio nella scheda.
  Apertura veloce (task 009): la pagina aspetta solo il dettaglio AniList
  (una query); intestazione, scheda e layout arrivano subito, player,
  episodi e riquadri delle stagioni in streaming ognuno col suo skeleton.
  `?info=1` (pulsante Info del carousel): la card info in vista e niente
  autoplay per quell'apertura. Player: hls.js con controlli propri
  (play/pausa, volume, tempo, ±10 s, impostazioni con qualità / velocità /
  sottotitoli, PiP, schermo intero, scorciatoie da tastiera funzionanti ma
  non scritte), ripresa, salvataggio del progresso con la durata, prefetch
  del successivo all'80%. Task 008: niente "salta 85 s" né screenshot (né i
  loro tasti), niente riga dei tasti rapidi né "Posizione salvata" sotto il
  player. Task 011: niente pulsanti Intro e Outro nei controlli (i dati di
  intro/outro e Auto skip restano). Selettore di sorgente ("Episodio non funziona? Prova un'altra
  sorgente": la sorgente scelta, `?source=`, va provata per prima) dentro il
  player, in alto a sinistra; se il player non c'è (episodio non
  riproducibile) sta sotto il messaggio. Aspetto (task 012): voci compatte
  che vanno a capo senza mai uscire, la corrente piena; dentro il player
  sotto i 640 px un menu a tendina nativo (`<details>`) con le stesse voci. Controlli e sorgenti visibili in
  pausa, col mouse sul video o usando la tastiera (anche con il focus da
  tastiera su un controllo); in riproduzione spariscono dopo 3 s senza mouse
  né tasti (dissolvenza 200 ms). Sotto il player una riga sottile: toggle
  piccoli Auto play / Auto next / Auto skip (preferenze sincronizzate) e lo
  stato del titolo in lista (Watching / Completed / Dropped / Planned /
  Rimuovi), con la stessa azione della watchlist, quindi sincronizzato:
  dal task 009 è l'unico menu watchlist della pagina. Accanto, se AniList
  ha il prossimo episodio, "Next episode: dd/MM/yyyy - HH:mm" (in italiano
  "Prossimo episodio: …"; ora locale, 24 h); altrimenti niente.
  Episodi:
  numero e titolo (titoli da AniList `streamingEpisodes`, dove ci
  sono, altrimenti "Episodio N"; niente miniature: sono su host esterni non
  ammessi, §9, decisione confermata nel task 008), corrente
  evidenziato, visti segnati; oltre 100 episodi griglia di numeri a blocchi
  (1-100, 101-200…) con selettore; ricerca per numero e toggle
  lista/griglia sempre. "Stagioni e correlati" (task 009: riquadri dentro
  la scheda, sotto la sinossi; la vecchia sezione sotto la scheda non c'è
  più): catena prequel/sequel di AniList con film, special, OVA e gli altri
  anime collegati, in ordine cronologico, un riquadro per titolo con
  etichetta breve ("Season N" per gli anelli TV / TV corto / ONA della
  catena, altrimenti il formato: "Movie", "OVA"…) e anno, cliccabile,
  l'attuale evidenziato; una riga che scorre in orizzontale dentro la
  scheda (mai la pagina), riquadri con più spazio interno (task 012).
  Senza altri titoli non compare nulla. Sotto la scheda i consigliati,
  al massimo 7 (task 012).
  Auto skip: AniList non ha i tempi dell'opening. Fino al task 007 lo si
  imparava premendo "Salta 85 s" (`openingAt.<anilistId>`, sincronizzato).
  Dal task 008 il pulsante non c'è più: Auto skip usa solo gli `openingAt`
  già salvati o arrivati dalla sync/backup (gli 85 s da quel punto) e non ne
  impara di nuovi.
- `/profile` (task 009: profilo e modifica in una pagina): avatar, nick e
  @nome utente, data di iscrizione; contatori Watching / Completed / Planned / Dropped / episodi
  visti; barra di distribuzione con legenda; watchlist a schede (le 4
  liste) con ricerca per titolo, ordinamento (data di aggiunta, titolo,
  punteggio, anno) crescente o decrescente, tabella (#, copertina, titolo,
  punteggio AniList, tipo, episodi, anno; su telefono scorre in
  orizzontale dentro il suo riquadro, task 012) e, in ogni scheda, l'opzione
  "Ricevi notifiche per gli elementi di questa lista"; activity calendar
  delle ultime 60 settimane (7 righe). Task 011: minuti guardati per giorno.
  Il player conta il tempo di riproduzione reale (solo mentre il video va:
  niente pausa, buffering né salti con la barra o Auto skip; a velocità
  diversa da 1 il tempo vero) e lo manda con il salvataggio del progresso
  (`saveProgressAction`), che lo somma a `watchMinutes.<giorno>` (§5),
  sincronizzato. Giorni senza tempo registrato (dati di prima): episodi
  visti quel giorno × durata AniList dell'episodio (`duration`, 24 min se
  manca o se AniList non risponde). Intensità a soglie: 0, 1-30, 31-60,
  61-120, oltre 120 minuti; tooltip con data e "N min" ("X h Y min" da
  un'ora); totale sopra la griglia in ore.
  Modifica in linea (task 009): matita accanto al nick, Invio o ✓ salva,
  Esc o ✕ annulla, stesse validazioni (nome visualizzato in
  `user_settings`, sincronizzato; il nome utente del login non cambia).
  Immagine: clic sull'avatar (matita in sovraimpressione) per cambiarla,
  pulsante per toglierla.
- `/profile/edit` rimanda a `/profile` (task 009). La password si cambia in
  Impostazioni → Account (serve quella attuale; il nuovo hash è una
  modifica di `users` e arriva agli altri dispositivi con la sync).
  Immagine profilo: solo nel browser (IndexedDB), mai sul server, nel DB o
  nella sync. PNG, JPG o WebP fino a 5 MB, ridimensionata nel browser a
  256×256 (ritaglio centrale) e mostrata come `data:` URL. Senza immagine:
  l'iniziale del nick.
- Niente elementi "community" (amici, commenti, forum, chat, voti,
  condivisioni, achievement).
- `/watchlist` (schede per lista), `/history` rimanda alla home (task 011:
  la pagina della cronologia non c'è più; i dati di visione in `progress`
  restano per Continua a guardare, progressi e activity calendar),
  `/notifications` (segna lette, "Segna tutte come lette"), `/settings`
  (account: cambio password, senza la riga "Signed in as" né Esci, che resta
  nel menu dell'avatar, task 011; preferenze con la lingua e la sezione
  Player con tutte le opzioni del player: qualità preferita, Auto play, Auto
  next, Auto skip, sottotitoli all'avvio, le stesse preferenze dei toggle
  sotto il player, task 011; sincronizzazione: questo dispositivo, dispositivi associati
  con ultimo sync, "Sincronizza ora", codice di associazione, associazione
  per dispositivo trovato o IP; backup: esporta/importa JSON; stato provider
  da `provider_state`, health check manuale, svuota cache).
- `/login`, `/register`, `/pair` (associa questo PC senza account, per
  poi entrare con un account creato su un altro PC): uniche pagine senza
  login. Senza sessione ogni altra pagina rimanda a `/login`.
- Quando la sync porta modifiche da un altro dispositivo la pagina aperta
  si aggiorna da sola (`/api/sync/version` ogni 3 s, solo localhost; non
  nel player, per non interrompere la riproduzione).
- Navigazione (task 008): le pagine visitate restano nella cache del router
  di Next per 30 s (`experimental.staleTimes.dynamic`), così tornare alla
  home (indietro o link) non rifà tutto: header e layout restano, ogni
  sezione ha il suo `Suspense`. La cache si svuota con le server action che
  chiamano `revalidatePath`, con la sync e lasciando un episodio dopo aver
  salvato il progresso (`router.refresh()` da `SyncRefresher`): "Continua a
  guardare" e la cronologia non restano vecchi. I link visibili (logo, card,
  "Vedi tutti") hanno il prefetch automatico di Next in produzione.

Tema scuro (unico), stile catalogo, design system del task 007: token
(colori, font, spazi, raggi, ombre) in `src/app/globals.css`, componenti
shadcn/ui restilizzati in `src/components/ui/`; `cn` (`src/lib/utils.ts`)
conosce la scala tipografica e i token del design.
Layout e misure (task 012, zoom 100%):
- Nessun contenitore centrato con larghezza massima: le pagine usano tutta
  la larghezza con un margine laterale unico, `--spacing-gutter` (classe
  `px-gutter`, `CONTAINER` in `src/components/layout/container.ts`):
  16 px su telefono, 24 px da 640 px (tablet, portatile piccolo), 48 px da
  1536 px. L'hero della home va da bordo a bordo.
- Scala tipografica e misure di layout sono token del tema, in rem, solo in
  `globals.css` (niente `text-[Npx]` nei componenti). Scala
  dell'interfaccia: `font-size` di `html` 16 px fino a 1599 px di finestra,
  poi 18 px (da 1600), 20 px (da 1900), 22 px (da 2400); testi, spazi,
  card, hero e player crescono insieme, i breakpoint restano quelli di
  Tailwind.
- Griglie di card a colonne automatiche (`auto-fill`, card larghe almeno
  6.5rem su telefono, 9.5rem dopo): il numero di card segue la larghezza;
  i consigliati al massimo 7 colonne. Righe orizzontali a scorrimento.
- Nessuno scorrimento orizzontale della pagina a 2560×1440, 1920×1080,
  1366×768 e 390×844: righe e tabelle scorrono dentro il loro riquadro.
  Su telefono le aree di tocco sono di almeno 40 px. Animazioni ammesse, tutte
spente con `prefers-reduced-motion`: hover, pressione, menu e schede
150–200 ms; slide del carousel 400 ms; sheen degli skeleton 1,4 s;
sollevamento delle card al passaggio. Stati di caricamento, vuoti, di errore e
"non disponibile" sempre definiti, mai schermate bianche. I componenti
ricevono dati già pronti: le chiamate stanno in `src/server/` e nelle
server action.

## 11. Job in background

Avviati da `instrumentation.ts` (`src/instrumentation.ts`), che all'avvio
applica anche le migrazioni del DB (§5).

- Prima riga: `if (process.env.NEXT_RUNTIME !== "nodejs") return;`
- Guardia anti-duplicazione su `globalThis` per l'HMR di dev.
- Primo giro di entrambi i job 1 minuto dopo l'avvio; timer `unref`,
  errori solo loggati.
- Health check ogni 24h (e a mano da Impostazioni): per ogni adapter, anche
  se disattivato, sonda con `resolve` l'`ep_id` più recente in `episodes`
  per quel provider. Salva esito e latenza, disattiva dopo 3 fallimenti
  consecutivi, riattiva al primo successo. Se il provider non ha ancora
  episodi: stato "sconosciuto", nessuna disattivazione, contatore invariato.
  Nessuna modifica al modello dati.
- Controllo uscite ogni ora: airingSchedule AniList delle ultime 25 h per
  gli anime delle liste di ogni account che hanno l'opzione notifiche
  attiva (predefinite: Watching e Planned) → `notifications` (una per account ed episodio) → ntfy
  (una per episodio). Pulisce anche le entry scadute di `kv_cache` e le
  sessioni scadute.
- Servizio e motore di sync (§18), avviati da `instrumentation.ts` (non
  durante `next build`), con guardia su `globalThis`.
- **Warm-up della cache (task 008)**, avviato da `instrumentation.ts` (non
  durante `next build`, guardia su `globalThis`, `src/server/warmup.ts`):
  subito all'avvio, in background, chiede in ordine le liste della home (una
  richiesta), lo schedule di oggi, generi e tag della ricerca, passando dalla
  cache e dalla coda AniList come le pagine. La prima apertura del browser
  trova i dati pronti o li aspetta dalla stessa richiesta. Errori solo
  loggati.
- ntfy: opzionale, attivo solo se `NTFY_URL` è impostato. Fire-and-forget:
  timeout 5 s, nessun retry, errore solo loggato; il job non aspetta mai
  ntfy.

## 12. Test

Dieta dei test (decisione del 2026-12-18, definitiva): solo questi, e
nessun test nuovo senza una richiesta esplicita.

- Unit (Vitest, cartella `tests/`):
  - retry e backoff di `src/server/http.ts` (5xx/429 sì, 4xx no, massimo 2,
    full jitter, timeout);
  - adapter con fetch mockato;
  - `ensureEpisodes` (tutti gli adapter, dati freschi 24h, unavailable 24h,
    riprova);
  - riscrittura delle playlist m3u8;
  - firma del proxy (valida, URL alterato, firma alterata, segreto diverso);
  - cache `kv_cache` con scadenza (TTL).
  I test con DB usano un SQLite temporaneo (`DATABASE_PATH`), mai
  `data/anigate.db`.
- Bundle client: `pnpm build && pnpm check:bundle` fallisce se il codice
  inviato al browser contiene un dominio di `providers.ts` o l'endpoint
  AniList.
- Un solo smoke e2e (Playwright, `pnpm test:e2e`, `e2e/smoke.spec.ts`)
  sulla build di produzione (`pnpm build` + `pnpm start` sulla porta 3100,
  DB `data/e2e.db`) con `ANIGATE_MOCK=1`: home, ricerca, scheda, player
  che parte, e nessuna richiesta del browser verso host diversi da
  localhost. AniList è quello reale, contattato solo dal server: lo smoke
  richiede la rete. DoH e proxy in uscita restano quelli del `.env`.
- Browser dello smoke: canale `msedge` (sovrascrivibile con `PW_CHANNEL`,
  es. `chrome`), perché il Chromium di Playwright non ha i codec H.264/AAC.

## 13. CI

lint, typecheck, test, build su ogni push. Nessun deploy.

## 14. Fuori scope

Deploy, dominio, PWA, community (commenti, condivisione, profili pubblici),
account online o su server esterni, sync via internet, download offline,
transcodifica, ad-blocking interno, supporto mobile nativo.

## 15. Struttura e strumenti

- Percorsi: codice applicativo in `src/`. `src/config/providers.ts`,
  `src/server/http.ts` (citato come `server/http.ts` nelle sezioni sopra),
  `src/instrumentation.ts`, `src/proxy.ts`, `src/server/db/`,
  `src/server/proxy/`, `src/server/adapters/`, `src/server/anilist/`,
  `src/server/account/` (account, sessioni, backup), `src/server/sync/`
  (servizio di sync), `src/config/anilist.ts`. Avvio: `start.cmd`,
  `start.ps1`, `start.sh`, `scripts/bootstrap.mjs` (§17). Pagine in `src/app/`, componenti in
  `src/components/` (shadcn in `src/components/ui/`). Test unit in
  `tests/`, smoke in `e2e/`, stream mock in `fixtures/hls/` (escluso da
  TypeScript ed ESLint), migrazioni in `drizzle/`,
  DB in `data/`.
- Stack: Next.js 16 (App Router, Turbopack), TypeScript strict, Tailwind 4,
  ESLint, better-sqlite3 + Drizzle, Zod, undici, Vitest, hls.js (player),
  shadcn/ui (radix) per i componenti di base, Playwright (smoke),
  bonjour-service (mDNS/DNS-SD, task 003). Crittografia e hash solo con
  `node:crypto` (scrypt, X25519, HKDF, HMAC, AES-GCM).
- Nessun font dalla rete (`next/font/google` scaricherebbe in build).
  Un solo font per tutta l'app (task 011): Poppins (SIL OFL 1.1, licenza in
  `src/app/fonts/LICENSES.txt`), pesi 400, 500, 600, 700, 800, file
  `.woff2` (latino ed esteso) in `src/app/fonts/` caricati con
  `next/font/local`: il browser li chiede solo a localhost (`font-src
  'self'`). Definito una volta sola nel layout root come variabile CSS
  `--font-sans`, che il tema (`globals.css`) usa per tutto; nessun altro
  font né `font-family` scritto a mano altrove (il tema non ha più
  `font-mono`). Cambiare font = cambiare i file e la dichiarazione nel
  layout.
- Icone dell'app (task 009): sorgente unica `docs/brand/app-icon.png`
  (PNG quadrato, almeno 512×512). `pnpm icons` (`scripts/icons.mjs`, sharp
  già installato con Next, nessuna dipendenza nuova) genera in `src/app/`
  `favicon.ico` (16/32/48), `icon.png` (512) e `apple-icon.png` (180) e
  toglie le icone vecchie; senza sorgente non tocca nulla e lo dice.
  Task 010: genera anche il logo dell'header (`public/brand/logo.png`,
  96×96, mostrato a 28 px) e, da `docs/brand/loader.svg` (rifiutato se ha
  script, gestori di eventi o risorse esterne), `public/brand/loader.svg` e
  `public/brand/loader-static.svg`. Nessun manifest web: niente icone
  192/512.
- Node 24: `.nvmrc` = `24`, `engines.node` = `>=24 <25`; versione esatta
  per il download automatico in `.node-version` (`24.24.0`, task 004).
- pnpm è fissato dal campo `packageManager` di `package.json`; gli script di
  avvio lo rendono disponibile da soli (§17). `pnpm-workspace.yaml` ha `shellEmulator: true`,
  così gli script `VAR=x comando` funzionano anche su Windows.
- `pnpm typecheck` = `next typegen && tsc --noEmit`: i tipi delle route
  vengono generati prima, così funziona anche su un clone pulito.
- `next.config.ts` disattiva la riscrittura di `AGENTS.md` fatta da Next
  (`agentRules: false`, `experimental.agentUpgrade/agentFeedback: false`).
- ESLint: `@typescript-eslint/no-explicit-any` e `no-console` (ammessi
  solo `warn`/`error`) sono errori.
- Variabili `.env` (modello in `.env.example`): `PROXY_SIGNING_SECRET`
  (almeno 32 caratteri), `OUTBOUND_UA`, `DOH_URL` (riservata, non letta),
  `OUTBOUND_PROXY`, `ANIGATE_MOCK`, `ANILIST_TOKEN` (opzionale, solo
  server), `NTFY_URL` (opzionale), `DATABASE_PATH`
  (opzionale), `NEXT_TELEMETRY_DISABLED=1`, `SYNC_PORT` (default 3210),
  `SYNC_MDNS` (default 1), `SYNC_DEVICE_NAME` (default nome del computer).
  Validate con Zod
  al primo uso, lato server.

## 16. Questioni aperte

Ogni punto qui sotto blocca il task che lo tocca finché non viene deciso e
spostato nella sezione giusta.

1. **`Referer`/`Origin` e DoH (§7, §9).** Rimandati a un task successivo
   (decisione del 2026-12-15).
2. **Workflow di CI (§13).** Il repository non ha ancora un workflow (es.
   `.github/workflows/`). Da creare in un task dedicato.

Risolte nel task 011 (2026-12-18):

- Font unico Poppins con `next/font/local`, al posto di Plus Jakarta Sans e
  JetBrains Mono (§15).
- Activity calendar a minuti: tempo di riproduzione in
  `watchMinutes.<YYYY-MM-DD>` di `user_settings`, senza colonne nuove,
  migrazioni né modifiche alla sync (§5, §10).
- Hero: solo banner larghi almeno 1500 px, a tutta area in 3:1; sotto i
  640 px la copertina come prima (§8, §10).
- Niente pagina della cronologia (`/history` porta alla home), niente
  "Signed in as" nelle impostazioni, opzioni del player anche nelle
  impostazioni, schede di Top anime Sempre / Settimana / Oggi (§10).

Risolte nel task 010 (2026-12-17):

- Nome AniGate ovunque; dati, sync e chiavi di prima migrati da soli (§19).
- Icone, logo dell'header e loader dai file di `docs/brand/` (§10, §15).

Risolte nel task 009 (2026-12-17):

- Interfaccia in inglese di default con italiano in Impostazioni, dizionari
  propri senza dipendenze (§10).
- Profilo e modifica in una pagina; password in Impostazioni (§10).
- Niente footer né breadcrumb; scheda con box informativi e riquadri delle
  stagioni; watchlist solo sotto il player (§10).
- "Stagioni e correlati" con una query di relazioni a blocchi e cache
  `franchise:` di 7 giorni (§8). Scelta lasciata all'agente.
- X di "Continua a guardare" come dato utente sincronizzato (§5, §10).
- Schedule per popolarità con "Load more" a blocchi di 10 (§10). Scelta
  (blocchi invece di "tutte") lasciata all'agente.
- Icone dell'app da `docs/brand/app-icon.png` con `pnpm icons` (§15).

Risolte nel task 008 (2026-12-16):

- "Salta 85 s" e screenshot tolti; Auto skip resta e usa solo gli
  `openingAt` già salvati o sincronizzati, senza impararne di nuovi (§10).
- Miniature degli episodi: no, solo titoli o "Episodio N" (§9, §10).
- Cache AniList: errori e 429 mai in cache; stale-while-revalidate con
  entry tenute 7 giorni dopo il periodo fresco (§8, §8.1, §11). Scelta
  lasciata all'agente.
- Home: le liste in una sola richiesta con alias, lo schedule a parte (§8,
  §10). Scelta lasciata all'agente.
- Controlli del player a scomparsa, con le sorgenti in sovraimpressione
  (§10).

Risolte nel task 007 (2026-12-16):

- Font: Plus Jakarta Sans e JetBrains Mono locali al posto dei font di
  sistema (§15).
- Estetica: design system di Claude Design con le sue animazioni, spente
  con `prefers-reduced-motion` (§10).
- `/watch`: player ed episodi in alto, scheda a tutta larghezza sotto (§10).
- Header senza link: navigazione nel menu dell'avatar (§10).

Risolte nel task 006 (2026-12-15):

- Nick = nome visualizzato in `user_settings`; il nome utente del login non
  cambia (§5, §10).
- Episodi visti e activity calendar: `progress.duration_seconds` e
  `progress.watched_at` (oltre l'80%), sincronizzati; il progresso vecchio
  senza durata non conta (§5).
- Scheda e player in una pagina unica `/watch/<id>/<ep>`; `/anime/<id>`
  rimanda all'episodio da riprendere; i consigliati restano sotto
  "Stagioni e correlati" (§10).
- Mock con tanti episodi quanti l'anime su AniList (§4.1).
- Totale della ricerca "aperto"; lettera A-Z/# solo sul catalogo locale;
  studio esclusivo (§10).
- `docs/reference/` (screenshot di riferimento) fuori da git.

Risolte nel task 004 (2026-12-15):

- "Versione giusta" di Node: un Node di sistema va bene se è della serie
  di `.nvmrc` (24); la versione esatta di `.node-version` vale per il Node
  scaricato (§17).

Risolte nel task 003 (2026-12-15):

- Account locali e privati: approvati dal prof (§2, §14, §18).
- Eccezione LAN per il solo servizio di sync: approvata dal prof (§2, §18).
- `pnpm setup` è un comando di pnpm: il comando del progetto è
  `pnpm bootstrap` (§17).
- Dati di prima degli account: al primo account registrato (§5).

Risolte nel task 002 (2026-12-15):

- Redirect visibile al client: eliminato. I redirect li segue solo il
  server dentro `/api/proxy` (§7).
- Telemetria di Next.js: sempre disattivata (§9).

## 17. Portabilità

Chi clona la repo su Windows, macOS o Linux avvia l'app con un comando,
senza preparare nulla a mano. Niente è legato al PC di sviluppo.

- Requisiti: solo git (oppure lo ZIP della repo). Node non va installato
  a mano.
- Avvio: `start.cmd` (Windows, doppio clic), `start.ps1` (PowerShell),
  `./start.sh` (macOS, Linux; in Git Bash/MSYS/Cygwin su Windows passa a
  `start.ps1`), `pnpm bootstrap` (chi ha già Node 24 e pnpm; `pnpm setup`
  non si può usare perché è un comando di pnpm).
- **Node portabile (task 004).** Gli script `start.*` scelgono Node così:
  1. Node di sistema, se c'è ed è della serie di `.nvmrc` (24): lo usano
     e `.runtime/` non viene creata;
  2. altrimenti `.runtime/node/`, se contiene esattamente la versione di
     `.node-version`: nessun download;
  3. altrimenti scaricano la build ufficiale di quella versione da
     `https://nodejs.org/dist/v<versione>/` (`ANIGATE_NODE_MIRROR` cambia
     la base): `node-v<versione>-win-<arch>.zip` su Windows,
     `node-v<versione>-<darwin|linux>-<arch>.tar.xz` su macOS e Linux, con
     `arch` = `x64` o `arm64` (su un Mac Apple Silicon anche da terminale
     Rosetta). Scaricano anche `SHASUMS256.txt` (HTTPS) e confrontano lo
     SHA-256 del file: se non corrisponde, cancellano tutto e si fermano.
     La firma GPG di `SHASUMS256.txt` non si verifica (servirebbe gpg).
     Estraggono in una cartella temporanea dentro `.runtime/` e la
     spostano in `.runtime/node/` solo a estrazione riuscita; controllano
     che `node -v` risponda con la versione attesa. Una versione diversa
     in `.runtime/node/` (es. `.node-version` aggiornato) viene sostituita.
  - Solo strumenti del sistema, nessuna dipendenza: su Windows PowerShell
    5.1 (`Invoke-WebRequest`, `Get-FileHash`, `System.IO.Compression`);
    su macOS e Linux `curl` o `wget`, `sha256sum` o `shasum -a 256`,
    `tar -xJf`. Timeout espliciti sui download.
  - Niente permessi di amministratore, PATH di sistema intatto: il PATH
    con `.runtime/node` vale solo per il processo dello script e i suoi
    figli (pnpm, next). `.runtime/` è ignorata da git, ESLint e TypeScript.
  - Messaggi in italiano per ogni passo (cerco, scarico, verifico,
    estraggo) e per gli errori: niente rete, risposta HTTP di errore,
    checksum diverso, spazio su disco (controllo di 300 MB liberi prima
    del download ed errore di disco pieno durante download ed
    estrazione), strumenti mancanti, sistema senza build ufficiale (Linux
    musl, 32 bit): lì si installa Node 24 a mano.
- Poi gli script delegano tutto a `scripts/bootstrap.mjs` (solo moduli di
  Node):
  1. versione di Node da `.nvmrc` ed `engines`; se è sbagliata (solo con
     `pnpm bootstrap` lanciato a mano), spiega come rimediare (script di
     avvio, nodejs.org, nvm, nvm-windows, fnm);
  2. pnpm della versione di `packageManager`, senza permessi di
     amministratore: quello nel PATH se è la versione giusta, altrimenti
     `corepack pnpm@<versione>`, altrimenti `npx pnpm@<versione>`
     (anche con il Node portabile, che include corepack e npm); se nessuno
     funziona, messaggio chiaro;
  3. `pnpm install --frozen-lockfile` se `node_modules` manca o se lockfile,
     `package.json` o versione di Node sono cambiati (impronta in
     `node_modules/.anigate-install`);
  4. better-sqlite3: il pacchetto contiene già i binari per Windows, macOS
     e Linux (x64, arm64; nessuna compilazione). Lo script lo carica; se non
     si carica mostra piattaforma, versione di Node e cosa fare;
  5. `.env` creato da `.env.example` se manca, con
     `PROXY_SIGNING_SECRET` casuale (32 byte) e un `OUTBOUND_UA` di browser;
     un `.env` esistente non viene mai toccato;
  6. DB creato e migrazioni applicate (`scripts/migrate.mjs`);
  7. build di produzione se manca o è vecchia: impronta SHA-256 di `src/`,
     `public/`, `next.config.ts`, `package.json`, lockfile e `tsconfig.json`
     in `.next/anigate-build`;
  8. avvio con `pnpm start` su http://localhost:3000 (solo localhost; porta
     occupata = messaggio chiaro) e apertura del browser
     (`ANIGATE_NO_BROWSER=1` la salta). `--no-start` prepara senza avviare.
- Percorsi solo relativi alla cartella del progetto. DB e cache (in
  `kv_cache`) stanno in `./data/`, ignorata da git e creata da sola.
- DB portabile: SQLite è un file unico e indipendente dal sistema. Per
  spostare i dati su un altro PC: sync (§18) oppure Impostazioni → Esporta
  / Importa JSON.

## 18. Account e sync

### 18.1 Account

- Account locali e privati: registrazione e login (nome utente 3–32
  caratteri `[a-zA-Z0-9._-]`, salvato minuscolo; password almeno 8
  caratteri). Hash scrypt (`node:crypto`, N=2^15, r=8, p=1, sale casuale;
  parametri salvati con l'hash).
- Sessione: token casuale di 32 byte in un cookie di sessione httpOnly
  (`anigate_session`, `SameSite=Lax`, senza Max-Age/Expires: sparisce
  alla chiusura del browser; il cookie col nome di prima non vale più:
  dopo il task 010 si rientra una volta); nel DB solo lo SHA-256 del token; validità
  massima lato server 30 giorni. Le sessioni non si sincronizzano.
- Tutti i dati utente sono dell'account; ogni server action e pagina
  verifica la sessione e agisce solo sui dati di quell'account.
- I dati di prima degli account vanno al primo account registrato.

### 18.2 Eccezione LAN: il servizio di sync

- **Unica eccezione a "solo localhost", approvata dal prof (task 003).**
  Il servizio di sync è un server HTTP separato dall'app, nello stesso
  processo (avviato da `instrumentation.ts`), sulla porta `SYNC_PORT`
  (default 3210), in ascolto su tutte le interfacce IPv4 (`0.0.0.0`).
- Espone **solo** `GET /sync/v1/hello` (id e nome del dispositivo),
  `POST /sync/v1/pair` (associazione) e `POST /sync/v1/exchange` (dati).
  Ogni altro percorso: 404. Nessuna pagina, nessuna API dell'app.
- Solo rete privata, mai internet: le connessioni da indirizzi non privati
  vengono chiuse subito; il client contatta solo IP privati. Ammessi:
  10/8, 172.16/12, 192.168/16, 169.254/16, 127/8, ::1, fc00::/7, fe80::/10
  (e IPv4 mappati in IPv6). Mai `OUTBOUND_PROXY`.
- Timeout espliciti: client 8 s (connessione, header, body), server 10 s
  sugli header e 15 s sulla richiesta. Corpo massimo 16 MB.
- L'app web resta su localhost e il browser chiama solo localhost.
- Windows chiede di consentire Node nel firewall la prima volta che il
  servizio di sync apre la porta: va consentito sulle reti private (vedi
  README). Senza, l'app funziona ma il PC non è raggiungibile dagli altri.

### 18.3 Scoperta e associazione

- Scoperta con mDNS/DNS-SD (bonjour-service), servizio
  `_anigate-sync._tcp` con TXT `id` e `name`. `SYNC_MDNS=0` la spegne.
  Durante la migrazione del nome (§19) si pubblica e si cerca anche il
  servizio di prima.
  Se mDNS non funziona: in Impostazioni (o in `/pair`) si scrive l'IP
  (`192.168.1.20` o `192.168.1.20:3210`).
- Associazione, la prima volta: il dispositivo A mostra in Impostazioni un
  codice di 8 caratteri (`ABCD-EF23`, alfabeto senza caratteri ambigui,
  circa 40 bit), valido 5 minuti e per al massimo 5 tentativi. Su B si
  sceglie A (trovato o per IP) e si inserisce il codice. Si scambiano
  chiavi pubbliche X25519, ciascuna autenticata con un HMAC del codice; la
  chiave condivisa è HKDF-SHA256(X25519, salt = codice) da 64 byte: 32 per
  l'HMAC, 32 per AES-256-GCM. Mostrare il codice richiede il login;
  inserirlo no (`/pair`), perché su un PC nuovo l'account arriva proprio
  dall'altro dispositivo.
- Dopo: ogni richiesta e ogni risposta di `/exchange` sono firmate
  (HMAC-SHA256 su metodo, percorso, device_id, timestamp, nonce e SHA-256
  del corpo; la risposta è legata al nonce della richiesta), con tolleranza
  di 5 minuti sull'ora e nonce usabile una volta sola. Il corpo è cifrato
  con AES-256-GCM.
- L'associazione è tra dispositivi: tutti gli account si sincronizzano tra
  i dispositivi associati. In Impostazioni si vede l'elenco dei dispositivi
  associati con ultimo sync ed eventuale errore, e si può rimuoverli.

### 18.4 Dati e conflitti

- Si sincronizzano: `users` (compreso l'hash della password: un account
  creato su un PC permette di entrare sugli altri), `watchlist`,
  `progress` (cronologia e "continua a guardare"), `notifications` (lette
  / non lette), `user_settings`. Non si sincronizzano: `media` (arriva con
  le righe come snapshot e si ricrea se manca), `episodes`, `kv_cache`,
  `provider_state`, `sessions`: si ricostruiscono da soli.
- ID UUID. Le righe con chiave naturale usano UUIDv5 della chiave
  (`users`: nome utente; `watchlist`: utente + anilist_id; `progress` e
  `notifications`: utente + anilist_id + episodio; `user_settings`:
  utente + chiave): due dispositivi che creano la stessa riga producono lo
  stesso id. In rete gli anime viaggiano come anilist_id + snapshot. Una
  riga con id non coerente con la sua chiave viene scartata.
- Ogni riga ha `updated_at` e `device_id` dell'ultima modifica; le
  cancellazioni sono tombstone (`deleted_at`) e si propagano come le altre
  modifiche.
- Conflitti: vince l'ultima modifica (`updated_at` più recente; a parità
  il `device_id` maggiore, così tutti scelgono la stessa riga). Per il
  progresso `updated_at` è l'ora del salvataggio della posizione: vince il
  timestamp più recente. Le notifiche create dal job hanno `updated_at` =
  ora di uscita dell'episodio: due dispositivi producono righe identiche e
  un "letta" non torna "non letta". La regola dipende dagli orologi dei PC
  (normalmente sincronizzati dal sistema).
- Scambio: ogni scrittura locale assegna una `rev` locale crescente. Per
  ogni dispositivo associato si tengono due cursori (sue righe già
  ricevute, nostre righe già confermate). `/exchange` manda le modifiche
  dopo il cursore e riceve le sue, a pagine da 500, finché entrambi sono
  in pari; con ogni pagina viaggiano gli account a cui appartengono le
  righe. Se l'altro ha un DB ricreato, i cursori ripartono da zero. Ogni
  messaggio passa da Zod: forma non valida = errore gestito.
- Quando: all'avvio (dopo 2 s), al login e alla registrazione (attesa
  massima 4 s), ogni 30 s, subito dopo ogni modifica (300 ms di attesa per
  raggruppare), quando mDNS rivede un dispositivo associato, con
  "Sincronizza ora" e dopo un'associazione. Offline le modifiche restano
  nel DB locale e partono al primo scambio riuscito; l'errore è mostrato in
  Impostazioni.
- Backup: Impostazioni → Esporta JSON (watchlist, progresso, notifiche,
  preferenze dell'account, cancellazioni comprese; niente password,
  sessioni, chiavi o cache) e Importa (fino a 10 MB, validato con Zod,
  unito con la stessa regola dei conflitti, anche in un altro account).

## 19. Nome dell'app e migrazione dal nome di prima (task 010)

L'app si chiama AniGate dal task 010. I nomi di prima stanno solo in
`src/lib/legacy-names.ts` (e, per gli script di avvio che non importano
TypeScript, in `scripts/legacy-env.mjs` e `scripts/migrate.mjs`). Nessun
dato si perde; ogni migrazione è automatica e si fa una volta sola:

- **File del DB**: se `DATABASE_PATH` punta a `anigate.db` (anche il
  default), il file manca e accanto c'è il DB col nome di prima, questo
  viene chiuso pulito (checkpoint del WAL) e rinominato insieme a `-wal` e
  `-shm`. Lo fanno sia l'app all'apertura del DB sia `scripts/migrate.mjs`
  (avvio con gli script). Se il nuovo file c'è già non si tocca nulla. La
  cartella dei dati resta `data/` (non aveva il nome dell'app).
- **`.env`**: gli script di avvio rinominano le chiavi col prefisso di
  prima in `ANIGATE_*` (se la nuova c'è già, la vecchia resta come
  commento). Finché non succede (es. `pnpm dev` diretto), anche la
  variabile del mock col nome di prima vale.
- **Cookie di sessione**: nome nuovo, il vecchio non vale più: si rientra
  una volta per browser. Le sessioni restano nel DB fino alla scadenza.
- **localStorage**: l'app non ne usa (preferenze e lingua stanno nel DB):
  niente da migrare.
- **Immagine profilo (IndexedDB)**: alla prima apertura il browser copia
  le voci del DB IndexedDB di prima nel nuovo (senza sovrascrivere voci già
  presenti) e cancella quello vecchio.
- **Backup**: si esporta col formato `anigate-backup`; si importano anche
  i backup col formato di prima.
- **Sync in LAN**: un PC aggiornato e uno non ancora aggiornato continuano
  a vedersi e a sincronizzarsi. Il PC aggiornato pubblica e cerca entrambi
  i servizi mDNS, accetta associazioni con le etichette HKDF/HMAC di prima
  (rispondendo con le stesse), firma ogni scambio con gli header nuovi e
  con quelli di prima (`x-anigate-*` e quelli col prefisso di prima) e
  risponde nel dialetto della richiesta. La chiave condivisa delle coppie
  già associate è nel DB e non cambia. La compatibilità col nome di prima
  si toglie in un task successivo, quando tutti i PC sono aggiornati.
- **Cartella e repository**: la cartella del progetto e la repo GitHub
  non vengono rinominate dall'app; se si rinominano, va aggiornato solo il
  remote di git.

Test: nessuno dedicato (dieta dei test del 2026-12-18, §12). Le migrazioni
sono state verificate dai test del task 010 prima che venissero tolti.
