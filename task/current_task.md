# Task 002: AniList, cache e tutte le pagine (UI grezza)

## Decisione dal task 001 (CSP)
Usa la strada (a): CSP con nonce generato a ogni richiesta (middleware/proxy di Next,
come da guida ufficiale Next). Aggiorna di conseguenza la SPEC §9. Verifica che con
`pnpm build` + `pnpm start` l'app sia interattiva e il player parta.

## Punti aperti SPEC §16 (decisi)
- Telemetria di Next: disattivata sempre (NEXT_TELEMETRY_DISABLED=1 negli script
  e in .env.example), coerente col requisito di non tracciabilità.
- Redirect: li segue solo il server, dentro /api/proxy (massimo 5 passaggi, come già fatto).
  Il browser non vede mai un redirect verso un host esterno: riceve
  solo la risposta finale da localhost.
Aggiorna la SPEC §16 con queste due decisioni.

## Obiettivo
Rendere l'app completa a livello di funzioni e pagine, con una UI volutamente
semplice e senza stile. L'estetica verrà rifatta in un task dedicato:
conta solo che ogni funzione esista e funzioni.

## Regole UI per questo task
- Componenti semplici e ben separati (un componente per sezione/card/lista),
  così che il restyling cambi solo l'aspetto e non la logica.
- Niente animazioni o design curato. Usa shadcn/ui di base dove serve.
- Ogni dato arriva da funzioni server/route già pronte, mai dentro la UI.

## Passi
1. Client AniList lato server (GraphQL, risposte validate con Zod, token solo
   server, User-Agent dalla config). Query: ricerca, dettaglio, trending,
   popolari, stagione corrente, prossimi episodi in uscita.
2. Cache su disco/DB secondo la SPEC (TTL per tipo di dato) per tutte
   le chiamate AniList ed episodi. Salvataggio dei media nella tabella `media`.
3. Pagine e funzioni:
   - Home: Continua a guardare, Trending, Stagionali, Più popolari, In uscita.
   - Ricerca con filtri (genere, anno, stagione, formato, stato) e risultati.
   - Scheda anime: dati, generi, studio, relazioni/consigliati,
     pulsante watchlist, lista episodi (via ensureEpisodes).
   - Player: collegato al flusso reale (adapter -> proxy -> hls.js),
     qualità, ripresa, episodio successivo, salvataggio progresso.
   - Watchlist con stati (in visione, da vedere, completato, in pausa, abbandonato).
   - Cronologia di visione.
   - Notifiche in-app per nuovi episodi degli anime in watchlist.
   - Pagina impostazioni minima (svuota cache, stato provider).
4. Stati di caricamento, errore e "non disponibile" in ogni pagina.
5. Smoke test Playwright (con provider mock) su Home, Ricerca, Scheda e Player.
6. Test per client AniList, cache e logiche di watchlist/progresso/notifiche.

## Vincoli (dalla SPEC, non cambiarli)
- Il browser chiama solo localhost; copertine via next/image.
- Niente funzioni community (commenti, voti, forum).
- Provider letti solo da src/config/providers.ts.

## Criteri di accettazione
- Ogni pagina sopra è raggiungibile dalla navigazione e mostra dati reali.
- lint, typecheck, test, build e check:bundle passano.
- Con `pnpm start` (produzione) l'app è interattiva: la CSP non blocca nulla.
- Nella scheda Network tutte le richieste vanno a localhost.

## Comandi di verifica
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check:bundle
pnpm start

## Esito

### Fatto
- CSP con nonce (dal task 001) verificata in produzione dagli smoke: ogni
  test fallisce se la console mostra una violazione CSP.
- Telemetria Next disattivata negli script e in `.env.example`. Redirect
  solo lato server. SPEC §7, §9 e §16 aggiornate.
- Client AniList server-side (`src/server/anilist/`): GraphQL, Zod, token
  solo server, UA da `.env`. Query: ricerca, dettaglio, trending, popolari,
  stagione corrente, in uscita, generi, uscite recenti (notifiche).
- Cache `kv_cache`: TTL per tipo, vuoto/errore 10 min, chiave = hash di
  query + variabili, upsert in `media`. Coda seriale **adattiva** al rate
  limit (decisione presa durante il task: AniList dichiarava 30/min, non 90).
- Pagine: home (5 sezioni), ricerca con filtri e paginazione, scheda,
  player (qualità, ripresa, successivo, progresso, prefetch), watchlist a
  5 stati, cronologia, notifiche, impostazioni (stato provider, health
  check, svuota cache). Stati di caricamento, errore e non disponibile.
- Job: controllo uscite orario con ntfy opzionale fire-and-forget; health
  check giornaliero sull'`ep_id` più recente (unknown se manca).
- Mock video locale (Big Buck Bunny CC-BY, `fixtures/hls/`): niente rete.
- Fixture AniList registrate con `pnpm fixtures:record` e committate.
- SPEC aggiornata: §4.1, §5, §6, §7, §8 (+ §8.1, §8.2), §9, §10, §11, §12,
  §13, §15, §16.

### Verificato
Vedi i risultati riportati nella PR (lint, typecheck, test, build,
check:bundle, test:e2e). Gli smoke girano su `pnpm build` + `pnpm start`
e controllano anche: nessuna richiesta del browser fuori da localhost,
nessuna violazione CSP. La registrazione delle fixture ha eseguito gli
stessi smoke contro AniList reale: 5/5 passati.

### Dubbi aperti
- Manca il workflow di CI (SPEC §13/§16): da creare in un task dedicato.
- `Referer`/`Origin` e DoH restano rimandati (SPEC §16).
- Le copertine reali le scarica il server di Next tramite `next/image`:
  quella richiesta non passa da `http.ts` (UA e timeout sono quelli di
  Next, 7 s).

