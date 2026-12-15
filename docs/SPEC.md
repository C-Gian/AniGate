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
  pubblico di test e un sottotitolo SRT servito da `/api/mock/subs/<epId>.srt`.
- L'URL dello stream di test non è un provider: vive in
  `src/server/adapters/mock.ts` (solo server) e richiede internet lato server.

## 5. Modello dati (SQLite, Drizzle)

- `media`: id, anilist_id UNIQUE, title, cover_url, episodes_count, status,
  season_year, availability (ok|unavailable), unavailable_at,
  last_winning_provider
- `episodes`: id, media_id, number, provider, ep_id,
  UNIQUE(media_id, number, provider)
- `progress`: media_id, episode_number, position_seconds, updated_at
- `watchlist`: media_id, state, created_at
- `kv_cache`: key, value, expires_at
- `provider_state`: provider, enabled, consecutive_failures, latency_ms,
  last_checked_at
- `notifications`: id, media_id, episode_number, airing_at, seen

Tutte le date in ISO 8601 UTC. Nessun blob nel DB.

Chiavi e vincoli:

- Chiavi primarie: `media.id`, `episodes.id`, `notifications.id`
  (autoincrement); `progress (media_id, episode_number)`;
  `watchlist.media_id`; `kv_cache.key`; `provider_state.provider`.
- Ogni `media_id` è foreign key su `media.id` con `ON DELETE CASCADE`.
- `media.availability` vale `ok` di default; `provider_state.enabled` vale
  `true` e `consecutive_failures` vale `0` di default; `notifications.seen`
  vale `false` di default.
- File del DB: `data/anistream.db`. Migrazioni SQL in `drizzle/`, generate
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
  e 5xx; mai su altri 4xx. Ritardo = valore casuale in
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
- Redirect seguiti lato server, max 5 hop: il browser non vede mai la CDN.
  Implementazione: `redirect: "manual"` e un ciclo esplicito, perché serve
  l'URL finale come base per risolvere gli URI relativi delle playlist (con
  `"follow"` non è disponibile in modo affidabile). Oltre 5 hop: 502.
- Redirect visibile al client (302 re-firmato verso `/api/proxy`): vedi §16.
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
- Su 403/410 dal proxy durante il play: invalida la entry `resolve`,
  ri-esegui una volta, ricarica la sorgente.
- `kv_cache` sempre con `expires_at`; nessuna entry senza scadenza.
- Mai più di un episodio in prefetch.

## 9. Non tracciabilità

- Nessuna chiamata di rete dal browser se non verso localhost.
- `ANILIST_TOKEN` (se usato) e `PROXY_SIGNING_SECRET` solo lato server.
- User-Agent fisso e realistico da `.env` (`OUTBOUND_UA`).
- Nessun cookie persistito: ogni richiesta server-side parte pulita.
- Egress e risoluzione: `server/http.ts` usa un resolver DoH
  (endpoint in `DOH_URL`, es. https://cloudflare-dns.com/dns-query) via
  undici Agent con `connect.lookup` custom. Se `OUTBOUND_PROXY` è
  impostato, il traffico esce dal proxy e il DoH è irrilevante.
  *Stato:* DoH rimandato a un task successivo (decisione del 2026-12-15).
  Oggi il dispatcher accetta un `lookup` iniettabile e usa di default il
  resolver di sistema.
- `next/image` solo con `remotePatterns` espliciti: s4.anilist.co.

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

Pagine: home (trending + continua a guardare), ricerca, scheda media con
lista episodi, player. Tema scuro, denso, stile catalogo. Nessuna
animazione oltre il necessario. Stati vuoti e di errore sempre definiti,
mai schermate bianche.

## 11. Job in background

Avviati da `instrumentation.ts` (`src/instrumentation.ts`), che all'avvio
applica anche le migrazioni del DB (§5).

- Prima riga: `if (process.env.NEXT_RUNTIME !== "nodejs") return;`
- Guardia anti-duplicazione su `globalThis` per l'HMR di dev.
- Health check ogni 24h: sonda un episodio noto per ogni adapter anche
  se disattivato, salva esito e latenza, disattiva dopo 3 fallimenti
  consecutivi, riattiva al primo successo.
- Controllo uscite ogni ora: airingSchedule AniList → notifications →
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
    sulla response e sulla request, matcher che esclude `/api` e gli asset.
- Bundle client: `pnpm build && pnpm check:bundle` fallisce se il codice
  inviato al browser contiene un dominio di `providers.ts` o lo stream mock.
- Smoke (Playwright) in modalità mock: ricerca → scheda → play → progresso
  salvato. webServer in playwright.config con `ANISTREAM_MOCK=1`. Arriva
  con le pagine di ricerca e scheda: lo scaffold non le ha ancora.
- Verifica manuale finché manca lo smoke: con `pnpm dev` e con
  `pnpm build && pnpm start` l'episodio mock parte, la console non mostra
  violazioni CSP e nella scheda Network ci sono solo richieste a localhost.

## 13. CI

lint, typecheck, test, build su ogni push. Nessun deploy.

## 14. Fuori scope

Deploy, dominio, PWA, account, community, download offline, transcodifica,
ad-blocking interno, supporto mobile nativo.

## 15. Struttura e strumenti

- Percorsi: codice applicativo in `src/`. `src/config/providers.ts`,
  `src/server/http.ts` (citato come `server/http.ts` nelle sezioni sopra),
  `src/instrumentation.ts`, `src/proxy.ts`, `src/server/db/`,
  `src/server/proxy/`, `src/server/adapters/`. Test in `tests/`,
  migrazioni in `drizzle/`, DB in `data/`.
- Stack: Next.js 16 (App Router, Turbopack), TypeScript strict, Tailwind 4,
  ESLint, better-sqlite3 + Drizzle, Zod, undici, Vitest, hls.js (player).
- pnpm è fissato dal campo `packageManager` di `package.json`
  (`corepack enable pnpm`).
- `pnpm typecheck` = `next typegen && tsc --noEmit`: i tipi delle route
  vengono generati prima, così funziona anche su un clone pulito.
- `next.config.ts` disattiva la riscrittura di `AGENTS.md` fatta da Next
  (`agentRules: false`, `experimental.agentUpgrade/agentFeedback: false`).
- ESLint: `@typescript-eslint/no-explicit-any` e `no-console` (ammessi
  solo `warn`/`error`) sono errori.
- Variabili `.env` (modello in `.env.example`): `PROXY_SIGNING_SECRET`
  (almeno 32 caratteri), `OUTBOUND_UA`, `DOH_URL` (riservata, non letta),
  `OUTBOUND_PROXY`, `ANISTREAM_MOCK`. Validate con Zod al primo uso, lato
  server.

## 16. Questioni aperte

Ogni punto qui sotto blocca il task che lo tocca finché non viene deciso e
spostato nella sezione giusta.

1. **Redirect visibile al client (§7).** La SPEC prevede un 302 re-firmato
   verso `/api/proxy` "se un provider lo richiede", ma non dice come lo si
   riconosce. Non implementato. Da decidere: chi lo segnala (l'adapter? un
   flag in `providers.ts`?) e in quali casi.
2. **`Referer`/`Origin` e DoH (§7, §9).** Rimandati a un task successivo
   (decisione del 2026-12-15).
3. **Telemetria di Next.js.** Next invia dati anonimi d'uso dal server a
   un host esterno. Non riguarda il browser, ma è traffico non richiesto. Da
   decidere se impostare `NEXT_TELEMETRY_DISABLED=1`.
