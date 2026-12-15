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