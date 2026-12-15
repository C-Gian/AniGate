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
(da compilare: cosa è fatto, cosa è verificato, dubbi aperti)
