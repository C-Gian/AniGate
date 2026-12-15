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
Le interpretazioni non sono più qui: sono nella SPEC (§2, §4.1, §5, §6, §7,
§9.1, §11, §12, §15, §16). Questa sezione riporta solo fatti e verifiche.

### Fatto
- Tutti i 12 passi del task. Dettagli e scelte nella SPEC.
- Aggiunte rispetto al task, decise con l'umano: CSP con nonce per richiesta
  in `src/proxy.ts`, attiva in dev e prod (SPEC §9.1); formattazione della
  SPEC riparata in un commit separato, testo invariato.

### Verificato (risultati reali)
- `pnpm lint` ✔ · `pnpm typecheck` ✔ · `pnpm test` ✔ 34/34 ·
  `pnpm build` ✔ · `pnpm check:bundle` ✔.
- DB nuovo: le 7 tabelle vengono create all'avvio.
- Via HTTP, sia con `pnpm dev` sia con `pnpm start` (mock attivo):
  - tutti gli `<script>` di `/`, `/watch/1/1` e della pagina 404 hanno il
    nonce della CSP di quella risposta; il nonce cambia a ogni richiesta;
  - `/api/proxy` senza firma o con firma alterata → 403;
  - master → variante → segmento MPEG-TS valido (200), `Range` → 206,
    sottotitoli → `text/vtt`; nessun URI di playlist fuori da `/api/proxy`.
- **Non verificato:** la riproduzione in un browser vero, la console senza
  violazioni CSP e la scheda Network (in questa sessione non c'era un browser).

### Aperto
- SPEC §16: 302 re-firmato, `Referer`/`Origin` + DoH, telemetria Next.
- Squash-merge `task-001: scaffold` su main: in attesa di ok.
