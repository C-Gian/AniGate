# Task 001 — Scaffold

Obiettivo: progetto che compila, gira in mock e non fa uscire il browser.

## Passi

1. Next.js (App Router) + TypeScript strict + Tailwind.
2. `better-sqlite3` in `serverExternalPackages`.
3. Drizzle + schema completo della SPEC §5.
4. `src/config/providers.ts` con 4 slot `base: ""`.
5. `server/http.ts`: fetch con timeout 8s, retry+jitter, `OUTBOUND_UA`,
   `OUTBOUND_PROXY` se impostato. Predisposti con implementazione minima:
   `buildHeaders(url)` (solo `User-Agent`) e dispatcher undici con
   `lookup` iniettabile (default: resolver di sistema).
   *Decisione 2026-12-15:* DoH e `Referer`/`Origin` esclusi dallo
   scaffold, rimandati a un task successivo.
6. Adapter mock gated da `ANISTREAM_MOCK=1`, route `/api/mock/*`, stream
   HLS pubblico di test.
7. Proxy `/api/proxy`: HMAC, riscrittura playlist, redirect follow max 5,
   conversione srt→vtt.
8. `instrumentation.ts` con le due guardie.
9. Header di sicurezza solo in produzione, CSP dev/prod come SPEC §9.
10. `.env.example` con `PROXY_SIGNING_SECRET`, `OUTBOUND_UA`, `DOH_URL`,
    `OUTBOUND_PROXY`, `ANISTREAM_MOCK`, e commento
    `# genera con: openssl rand -hex 32`.
11. `remotePatterns` per `s4.anilist.co`.
12. Home minimale con logo.

## Criteri di accettazione

- `pnpm build` e `pnpm lint` puliti.
- Schema migrato, tabelle presenti.
- Con `ANISTREAM_MOCK=1` un episodio mock parte nel player.
- Nella scheda Network **nessuna richiesta verso host esterni**.
- `/api/proxy` senza firma valida risponde 403.
- Nessun dominio provider nel bundle client.

## Verifica

    pnpm lint && pnpm typecheck && pnpm test && pnpm build
    ANISTREAM_MOCK=1 pnpm dev
    curl -s localhost:3000/api/proxy?u=https://example.com/a.m3u8   # 403

## Fine

Commit `task-001: scaffold`. Nessuna funzionalità oltre a quelle elencate.
## Esito

*Aggiornato il 2026-12-15, branch `feat/001-scaffold`, non ancora mergiato su main.*

### Fatto
- Next.js 16.5.1 (App Router, Turbopack), TypeScript strict, Tailwind 4, ESLint
  (`no-explicit-any` e `no-console` come errori). Server legato a `localhost`
  (`next dev -H localhost`, `next start -H localhost`).
- `better-sqlite3` in `serverExternalPackages`. Schema Drizzle completo (SPEC §5)
  in `src/server/db/schema.ts`, migrazione `drizzle/0000_init.sql`, applicata
  all'avvio da `instrumentation.ts` oppure con `pnpm db:migrate`. DB in `data/anistream.db`.
- `src/config/providers.ts` con 4 slot `base: ""`; registry che li ignora se vuoti.
- `src/server/http.ts`: timeout 8s esplicito, 2 retry con backoff esponenziale e
  jitter (su rete, timeout, 429, 5xx), `OUTBOUND_UA`, `OUTBOUND_PROXY`,
  `buildHeaders(url)` minimo (solo User-Agent), dispatcher undici con `lookup`
  iniettabile (default resolver di sistema), `fetchJson` con validazione Zod.
- Adapter mock (`ANISTREAM_MOCK=1`): 3 episodi, stream HLS pubblico di test,
  sottotitoli SRT da `/api/mock/subs/*`. Route `/api/mock/*` rispondono 404 se il mock è spento.
- `/api/proxy`: firma HMAC-SHA256 base64url (403 se assente o errata), redirect
  seguiti lato server max 5 hop, riscrittura playlist (righe e `URI="..."`),
  srt→vtt, Range inoltrato, niente cookie, status di errore del provider inoltrato,
  Content-Type sempre esplicito.
- `src/instrumentation.ts` con le due guardie (runtime nodejs come prima riga, flag su `globalThis`).
- CSP dev/prod (SPEC §9) con header applicati solo con `NODE_ENV === "production"`.
  `remotePatterns` per `s4.anilist.co`.
- `.env.example` con le variabili richieste.
- UI scura minima: home con logo, pagina `/watch/[anilistId]/[episode]` con
  player hls.js, pagine di errore e 404.
- 28 test unitari (firma, playlist, retry/timeout, Zod, srt→vtt, CSP, proxy).
  Script `pnpm check:bundle` che cerca i domini provider e quello dello stream mock nel bundle client.

### Verificato (risultati reali)
- `pnpm lint` ✔, `pnpm typecheck` ✔, `pnpm test` ✔ 28/28, `pnpm build` ✔, `pnpm check:bundle` ✔.
- DB nuovo: tutte e 7 le tabelle create all'avvio di `pnpm dev`.
- Con mock attivo, via HTTP: `/api/proxy` senza firma → 403; firma alterata → 403;
  master → playlist variante → segmento MPEG-TS valido (200); Range → 206;
  sottotitoli → `text/vtt`. Tutte le URI delle playlist puntano a `/api/proxy`.
- **Non verificato:** riproduzione in un browser vero e scheda Network
  (in questa sessione non c'era un browser). Va controllato a mano.

### Dubbi e decisioni da prendere
1. **La CSP di produzione rompe l'app.** Con `pnpm start` l'header
   `script-src 'self'` blocca gli script inline che Next inserisce in ogni pagina
   (2 nella home, nessun nonce). Effetto atteso: in produzione la pagina non si
   idrata e il player non parte. In dev l'header non c'è, quindi funziona.
   Opzioni: (a) nonce per richiesta via `proxy.ts`, come da guida Next;
   (b) `'unsafe-inline'` in `script-src`. In entrambi i casi la SPEC §9 cambia.
2. Redirect: la SPEC dice `redirect: "follow"`. Ho usato `redirect: "manual"` con
   un ciclo di massimo 5 hop, perché serve l'URL finale per risolvere gli URI
   relativi delle playlist. Il comportamento è quello richiesto.
3. Il "302 re-firmato verso /api/proxy" della SPEC §7 non è implementato: nessun
   caso dello scaffold lo attiva e la SPEC non dice quando deve scattare.
4. JSON dei sottotitoli (SPEC §7): l'estrazione dell'URL spetta all'adapter, prima di proxare.
   Lo scaffold non ha adapter reali.
5. Percorsi: `server/http.ts` interpretato come `src/server/http.ts`, `instrumentation.ts` come
   `src/instrumentation.ts` (obbligatorio con la cartella `src`).
6. `progress` ha chiave primaria `(media_id, episode_number)`; la SPEC non la indica.
7. Next.js 16 riscrive `AGENTS.md` all'avvio di `next dev`: disattivato in
   `next.config.ts` (`agentRules`, `experimental.agentUpgrade/agentFeedback`).
8. Next invia telemetria anonima dal server. Si disattiva con `NEXT_TELEMETRY_DISABLED=1`;
   non l'ho cambiato.
9. Lo stream mock (`test-streams.mux.dev`) richiede internet lato server.
