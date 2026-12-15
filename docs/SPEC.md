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

- Solo `localhost`. Nessun deploy, nessun dominio, nessuna CDN.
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

## 6. Interfaccia Adapter

```ts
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

## 7. Proxy `/api/proxy`

- Richiede `u` (url) e `s` (firma HMAC-SHA256 base64url su `u`), verifica
  con `PROXY_SIGNING_SECRET`.
- Richiesta server-side con `Referer` e `Origin` coerenti con l'host
  target, User-Agent fisso da `.env`.
- Inoltra `Range` e `Content-Type`. Non inoltra cookie né altri header del
  client.
- Redirect seguiti lato server con `redirect: "follow"`, max 5 hop: il
  browser non vede mai la CDN. Se un provider richiede un redirect visibile
  al client, il target viene re-firmato e restituito come 302 verso
  `/api/proxy`.
- Riscrittura playlist: ogni URI relativo o assoluto diventa
  `/api/proxy?u=<encoded>&s=<firma>`.
- Sottotitoli: passano dal proxy come `text/vtt`. Se il provider serve
  `.srt`, conversione a VTT. Se li serve come JSON, si estrae l'URL prima
  di proxare.
- Errori del provider inoltrati con lo stesso status; `Content-Type`
  sempre esplicito.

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
- CSP: in produzione default-src 'self', media-src 'self' blob:,
  img-src 'self' data:, connect-src 'self', font-src 'self'.
  In dev aggiungi 'unsafe-eval' a script-src e 'unsafe-inline' a
  style-src. L'header si applica solo con `NODE_ENV === "production"`.
- `next/image` solo con `remotePatterns` espliciti: s4.anilist.co.

## 10. UI

Pagine: home (trending + continua a guardare), ricerca, scheda media con
lista episodi, player. Tema scuro, denso, stile catalogo. Nessuna
animazione oltre il necessario. Stati vuoti e di errore sempre definiti,
mai schermate bianche.

## 11. Job in background

Avviati da `instrumentation.ts`.

- Prima riga: `if (process.env.NEXT_RUNTIME !== "nodejs") return;`
- Guardia anti-duplicazione su `globalThis` per l'HMR di dev.
- Health check ogni 24h: sonda un episodio noto per ogni adapter anche
  se disattivato, salva esito e latenza, disattiva dopo 3 fallimenti
  consecutivi, riattiva al primo successo.
- Controllo uscite ogni ora: airingSchedule AniList → notifications →
  ntfy.

## 12. Test

- Unit (Vitest): firma proxy, riscrittura playlist, retry, Zod su risposte
  malformate.
- Smoke (Playwright) in modalità mock: ricerca → scheda → play → progresso
  salvato. webServer in playwright.config con `ANISTREAM_MOCK=1`.

## 13. CI

lint, typecheck, test, build su ogni push. Nessun deploy.

## 14. Fuori scope

Deploy, dominio, PWA, account, community, download offline, transcodifica,
ad-blocking interno, supporto mobile nativo.
