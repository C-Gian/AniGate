# SPEC — AniStream (test di promozione, solo localhost)

Fonte di verità del progetto. Nessun task può contraddirla. Se un task è in
conflitto con questo file, il task si ferma e si corregge la SPEC.

## 1. Obiettivo

Applicazione web che gira solo su localhost, non deployata, non pubblica, a
uso singolo. Permette di cercare titoli, tenerne traccia (watchlist,
progresso al secondo, "continua a guardare"), ricevere notifiche di nuovi
episodi e riprodurre gli episodi in un player HLS interno.

I metadati arrivano da AniList (GraphQL pubblico). I flussi video arrivano
da provider esterni, contattati **solo lato server**. Il browser parla
esclusivamente con localhost.

## 2. Vincoli non negoziabili

- Solo `localhost`. Nessun deploy, nessun dominio, nessuna CDN. Il server
  ascolta solo su localhost (`next dev -H localhost`, `next start -H localhost`).
- Nessuna funzionalità community: niente account, niente commenti, niente
  condivisione.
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

- Con `ANISTREAM_MOCK=1` l'unico adapter attivo è `mock`; i provider di
  `providers.ts` sono ignorati. Con il mock spento le route `/api/mock/*`
  rispondono 404.
- Il mock restituisce 3 episodi per qualunque `anilistId`, uno stream HLS
  locale e un sottotitolo SRT servito da `/api/mock/subs/<epId>.srt`.
- Lo stream è una copia locale di 20 s di *Big Buck Bunny* (CC BY 3.0,
  attribuzione in `fixtures/hls/LICENSE.md`): master con due varianti
  (240p, 380p) in `fixtures/hls/`, servite da `/api/mock/hls/*` con una
  allowlist di nomi file. Passa comunque da `/api/proxy` come uno stream
  reale. Nessuna rete richiesta.

## 5. Modello dati (SQLite, Drizzle)

- `media`: id, anilist_id UNIQUE, title, cover_url, episodes_count, status,
  season_year, availability (ok|unavailable), unavailable_at,
  last_winning_provider
- `episodes`: id, media_id, number, provider, ep_id,
  UNIQUE(media_id, number, provider)
- `progress`: media_id, episode_number, position_seconds, updated_at
- `watchlist`: media_id, state, created_at. `state` ∈ `watching` (in
  visione), `planning` (da vedere), `completed` (completato), `paused` (in
  pausa), `dropped` (abbandonato); l'elenco vive nel codice
  (`src/server/watchlist.ts`), la colonna resta testo.
- `kv_cache`: key, value, expires_at
- `provider_state`: provider, enabled, consecutive_failures, latency_ms,
  last_checked_at
- `notifications`: id, media_id, episode_number, airing_at, seen. Al più una
  notifica per `(media_id, episode_number)`: il controllo è nel codice.

Tutte le date in ISO 8601 UTC. Nessun blob nel DB.

Chiavi e vincoli:

- Chiavi primarie: `media.id`, `episodes.id`, `notifications.id`
  (autoincrement); `progress (media_id, episode_number)`;
  `watchlist.media_id`; `kv_cache.key`; `provider_state.provider`.
- Ogni `media_id` è foreign key su `media.id` con `ON DELETE CASCADE`.
- `media.availability` vale `ok` di default; `provider_state.enabled` vale
  `true` e `consecutive_failures` vale `0` di default; `notifications.seen`
  vale `false` di default.
- File del DB: `data/anistream.db`, oppure il percorso in `DATABASE_PATH`
  (relativo alla cartella del progetto). I test usano un DB proprio: Vitest
  un file temporaneo per worker, Playwright `data/e2e.db` ricreato a ogni run. Migrazioni SQL in `drizzle/`, generate
  con `pnpm db:generate`, applicate all'avvio da `instrumentation.ts` e
  con `pnpm db:migrate`.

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
- AniList, per tipo di dato: ricerca 1h, dettaglio 24h, trending / popolari
  / stagionali 6h, in uscita (airingSchedule) 1h, elenco generi 24h.
  Risultato vuoto o errore: 10 minuti, mai il TTL pieno.
- Chiave di cache AniList = `anilist:` + SHA-256 di query + variabili
  (chiavi ordinate: l'ordine non cambia la chiave).
- Ogni anime che arriva da ricerca, trending, popolari, stagionali e
  dettaglio viene salvato con upsert in `media` ("In uscita" no: la scheda
  lo salva all'apertura).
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
  retry, errore. L'errore finale va in cache 10 minuti come gli altri.
- Valori in `src/config/anilist.ts` (endpoint, limiti, host immagini).
  L'endpoint AniList non è un provider: vive lì e mai nel client.

### 8.2 Fixture AniList

- Con `ANILIST_FIXTURES=1` AniList viene letto solo da
  `fixtures/anilist/<operazione>-<hash>.json`: nessuna rete, nessuna cache.
  Fixture mancante = errore gestito. Le immagini AniList diventano
  `/cover-placeholder.svg` (locale).
- L'hash del nome file usa query + variabili stabili; le variabili che
  dipendono dall'ora (stagione corrente, finestre di airingSchedule) ne sono
  escluse.
- Le fixture si generano con `pnpm fixtures:record`, che esegue gli smoke
  test contro AniList reale con `ANILIST_RECORD=1` (cache saltata, risposte
  scritte su disco), e si committano.
## 9. Non tracciabilità

- Nessuna chiamata di rete dal browser se non verso localhost.
- `ANILIST_TOKEN` (se usato) e `PROXY_SIGNING_SECRET` solo lato server.
- User-Agent fisso e realistico da `.env` (`OUTBOUND_UA`).
- Nessun cookie persistito: ogni richiesta server-side parte pulita.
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

Pagine, tutte raggiungibili dalla navigazione principale:

- `/` home: Continua a guardare, Trending, Stagionali, Più popolari, In
  uscita (7 giorni). Ogni sezione carica e fallisce da sola.
- `/search`: testo + filtri genere, anno, stagione, formato, stato
  (parametri GET validati con Zod), paginazione. Senza testo: più popolari.
- `/anime/<anilistId>`: dati, generi, studio, relazioni (solo anime),
  consigliati, watchlist, lista episodi (`ensureEpisodes`), "non
  disponibile" con "Riprova".
- `/watch/<anilistId>/<episodio>`: player hls.js con scelta qualità,
  ripresa, episodio successivo (link e passaggio automatico a fine
  episodio), salvataggio progresso, prefetch del successivo all'80%.
- `/watchlist` (schede per stato), `/history` (cronologia),
  `/notifications` (segna lette), `/settings` (stato provider da
  `provider_state`, health check manuale, svuota cache).

Tema scuro, denso, stile catalogo; componenti shadcn/ui di base. Nessuna
animazione oltre il necessario. Stati di caricamento, vuoti, di errore e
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
  gli anime in watchlist (esclusi "completato" e "abbandonato") →
  `notifications` (una per episodio) → ntfy. Pulisce anche le entry
  scadute di `kv_cache`.
- ntfy: opzionale, attivo solo se `NTFY_URL` è impostato. Fire-and-forget:
  timeout 5 s, nessun retry, errore solo loggato; il job non aspetta mai
  ntfy.

## 12. Test

- Unit (Vitest, cartella `tests/`), minimo obbligatorio:
  - firma proxy (valida, URL alterato, firma alterata, segreto diverso);
  - riscrittura playlist (master, media, `URI="..."`, `data:` invariati);
  - retry (5xx/429 sì, 4xx no, massimo 2, backoff con jitter, timeout);
  - Zod su risposte malformate (forma errata, body non JSON, status non 2xx);
  - route `/api/proxy` (403 senza firma, redirect massimo 5, status del
    provider inoltrato, `Range` sì e cookie no, srt→vtt);
  - CSP dev/prod come da tabella §9.1;
  - `src/proxy.ts`: nonce da 16 byte, diverso a ogni richiesta, presente
    sulla response e sulla request, matcher che esclude `/api` e gli asset;
  - client AniList: chiave di cache, TTL pieno / 10 minuti, errore in cache,
    coda (intervallo, adattamento, reset, 429), fixture, Zod;
  - cache `kv_cache`, episodi (`ensureEpisodes`, unavailable 24h, riprova),
    `resolve` (priorità, fallback, cache, refresh), prefetch singolo,
    health check, watchlist, progresso, notifiche.
  - I test con DB usano un SQLite temporaneo (`DATABASE_PATH`), mai
    `data/anistream.db`.
- Bundle client: `pnpm build && pnpm check:bundle` fallisce se il codice
  inviato al browser contiene un dominio di `providers.ts` o l'endpoint
  AniList.
- Smoke (Playwright, `pnpm test:e2e`) sulla build di produzione
  (`pnpm build` + `pnpm start` sulla porta 3100), con `ANISTREAM_MOCK=1`
  e `ANILIST_FIXTURES=1`: i test non toccano mai la rete. Coprono home,
  ricerca con filtri, scheda + watchlist, player (riproduzione, qualità,
  progresso salvato e ripreso, cronologia, continua a guardare), notifiche e
  impostazioni. Ogni test fallisce se il browser chiama un host diverso da
  localhost o se la console mostra una violazione CSP.
- Browser degli smoke: canale `msedge` (sovrascrivibile con `PW_CHANNEL`,
  es. `chrome`), perché il Chromium di Playwright non ha i codec H.264/AAC.

## 13. CI

lint, typecheck, test, build su ogni push. Nessun deploy. La CI imposta
sempre `ANILIST_FIXTURES=1`.

## 14. Fuori scope

Deploy, dominio, PWA, account, community, download offline, transcodifica,
ad-blocking interno, supporto mobile nativo.

## 15. Struttura e strumenti

- Percorsi: codice applicativo in `src/`. `src/config/providers.ts`,
  `src/server/http.ts` (citato come `server/http.ts` nelle sezioni sopra),
  `src/instrumentation.ts`, `src/proxy.ts`, `src/server/db/`,
  `src/server/proxy/`, `src/server/adapters/`, `src/server/anilist/`,
  `src/config/anilist.ts`. Pagine in `src/app/`, componenti in
  `src/components/` (shadcn in `src/components/ui/`). Test unit in
  `tests/`, smoke in `e2e/`, fixture in `fixtures/` (`hls/` e
  `anilist/`, escluse da TypeScript ed ESLint), migrazioni in `drizzle/`,
  DB in `data/`.
- Stack: Next.js 16 (App Router, Turbopack), TypeScript strict, Tailwind 4,
  ESLint, better-sqlite3 + Drizzle, Zod, undici, Vitest, hls.js (player),
  shadcn/ui (radix) per i componenti di base, Playwright (smoke).
- Nessun font da Google: `next/font/google` scaricherebbe dalla rete in
  build. Si usa lo stack di font di sistema.
- pnpm è fissato dal campo `packageManager` di `package.json`
  (`corepack enable pnpm`). `pnpm-workspace.yaml` ha `shellEmulator: true`,
  così gli script `VAR=x comando` funzionano anche su Windows.
- `pnpm typecheck` = `next typegen && tsc --noEmit`: i tipi delle route
  vengono generati prima, così funziona anche su un clone pulito.
- `next.config.ts` disattiva la riscrittura di `AGENTS.md` fatta da Next
  (`agentRules: false`, `experimental.agentUpgrade/agentFeedback: false`).
- ESLint: `@typescript-eslint/no-explicit-any` e `no-console` (ammessi
  solo `warn`/`error`) sono errori.
- Variabili `.env` (modello in `.env.example`): `PROXY_SIGNING_SECRET`
  (almeno 32 caratteri), `OUTBOUND_UA`, `DOH_URL` (riservata, non letta),
  `OUTBOUND_PROXY`, `ANISTREAM_MOCK`, `ANILIST_TOKEN` (opzionale, solo
  server), `ANILIST_FIXTURES`, `NTFY_URL` (opzionale), `DATABASE_PATH`
  (opzionale), `NEXT_TELEMETRY_DISABLED=1`. `ANILIST_RECORD` la imposta solo
  `pnpm fixtures:record`. Validate con Zod al primo uso, lato server.

## 16. Questioni aperte

Ogni punto qui sotto blocca il task che lo tocca finché non viene deciso e
spostato nella sezione giusta.

1. **`Referer`/`Origin` e DoH (§7, §9).** Rimandati a un task successivo
   (decisione del 2026-12-15).
2. **Workflow di CI (§13).** Il repository non ha ancora un workflow (es.
   `.github/workflows/`). Da creare in un task dedicato, con
   `ANILIST_FIXTURES=1`.

Risolte nel task 002 (2026-12-15):

- Redirect visibile al client: eliminato. I redirect li segue solo il
  server dentro `/api/proxy` (§7).
- Telemetria di Next.js: sempre disattivata (§9).
