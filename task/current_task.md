# Task 007: nuova grafica (export di Claude Design)

## Contesto
In `docs/design/` (fuori da git) c'è l'export di Claude Design con la nuova
grafica di AniStream: token (colori, font, spazi, raggi, ombre), componenti
con README e anteprime, schermate. Va implementata in tutta l'app.

È un progetto di test per una promozione: SPEC e AGENTS valgono alla lettera.

## Cosa fare
- Prima di tutto: `docs/design/` nel `.gitignore` (commit
  `task-007: ignora docs/design`).
- Cambiare SOLO l'aspetto: layout, stili, componenti visivi, animazioni. Non
  toccare logica, API, DB, sync, proxy, player (comportamento), account,
  test di comportamento.
- Stack esistente (Tailwind + shadcn). Il design diventa token e componenti
  riutilizzabili; niente HTML/CSS copiato dall'export.
- CSP con nonce rispettata: niente script/stili inline non consentiti,
  niente font, immagini o CDN esterni (font e asset in locale).
- Quello che il design mostra e l'app non ha (o le funzioni community) non
  si inventa: va elencato nell'Esito.
- Ambiguità o conflitti con la SPEC: fermarsi e chiedere.
- Su `main`, commit piccoli `task-007: …`, poi push.
- Verifica: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
  `pnpm check:bundle`, e2e Playwright, con i risultati veri.

## Decisioni (2026-12-16, chieste prima di iniziare)
1. **Font**: Plus Jakarta Sans e JetBrains Mono (OFL 1.1) in locale, con
   la licenza, caricati da `'self'`; SPEC §15 aggiornata (prima: font di
   sistema).
2. **Estetica e animazioni**: si applica il design system con le sue
   animazioni (hover/press/menu/schede 150–200 ms, slide del carousel
   400 ms, sheen degli skeleton 1,4 s, sollevamento delle card), tutte
   spente con `prefers-reduced-motion`; SPEC §10 aggiornata (prima: shadcn
   neutro, nessuna animazione oltre il necessario).
3. **Pagina /watch**: layout del design: player ed episodi affiancati in
   alto, scheda del titolo a tutta larghezza sotto, poi "Stagioni e
   correlati" e consigliati. SPEC §10/§12 e l'asserzione e2e sulle tre
   colonne aggiornate di conseguenza.
4. **Header**: come nel design, niente link nella barra: Profilo, Modifica
   profilo, Watchlist, Cronologia, Impostazioni ed Esci stanno nel menu
   dell'avatar. SPEC §10 e gli e2e che usavano i link della barra e il
   pulsante "Esci" aggiornati di conseguenza.

## Esito (2026-12-16)

Fatto: nuova grafica su tutte le pagine, solo aspetto. Logica, API, DB,
sync, proxy, comportamento del player e account invariati; nessuna
dipendenza nuova.

- **Design system**: token (colori, superfici, testo, stati, rank, heat,
  raggi, ombre, scala tipografica, spazi) in `src/app/globals.css`; font
  locali in `src/app/fonts/` con `LICENSES.txt`; marchio in
  `public/logo.svg`; `cn` configurato con la scala del design in
  `src/lib/utils.ts`; componenti shadcn restilizzati (pulsanti, badge,
  schede, campi, select nativo, switch, tabelle, card, menu, popover,
  tooltip, skeleton); stati vuoto/errore/caricamento e skeleton per tipo di
  blocco.
- **Header/footer**: barra flottante di vetro con logo, ricerca globale
  (`/`), campanella e menu dell'avatar; footer a scheda.
- **Home**: carousel a tutta larghezza sotto l'header (crossfade 400 ms,
  autoplay fermo su hover/focus e con reduced motion), continua a guardare
  16:9 con barra di avanzamento, poster con punteggio ed episodi, tag HOT /
  IN ARRIVO, classifica con numeri di rango, schedule a giorni, skeleton
  per sezione.
- **Ricerca**: filtri in scheda, chip dei generi, A–Z, griglia a 7 colonne,
  paginazione a pillole.
- **Watch**: player ed episodi affiancati (alti uguali), scheda a tutta
  larghezza sotto, poi "Stagioni e correlati" (fila scorrevole) e
  consigliati; controlli sopra il video su scrim; barra Auto play / next /
  skip e sorgenti a pillole; pannello episodi con legenda.
- **Profilo e modifica profilo, watchlist, cronologia, notifiche,
  impostazioni (indice delle sezioni), accesso/registrazione/associazione
  (scheda di vetro centrata)**: riallineati al design.

### E2E cambiati (decisioni 3 e 4)
- `task006`: l'asserzione sulle tre colonne ora controlla player a sinistra
  degli episodi e scheda sotto il player.
- `smoke`, `sync`, `task006`: Profilo, Watchlist, Cronologia, Impostazioni
  ed Esci si aprono dal menu dell'avatar (helper `userMenu` in
  `e2e/fixtures.ts`); la pagina di ricerca si apre con Invio nella ricerca
  dell'header; da sloggati si controlla che il menu dell'avatar non ci sia.

### Nel design ma non nell'app (non implementato)
- Conteggi Sub/Dub, CC/microfono e visualizzazioni sulle card.
- Miniature degli episodi (still) e loro avanzamento: nessuna fonte locale;
  al loro posto la copertina ritagliata.
- "Continua a guardare": rimozione con × e toast "Annulla".
- Player: overlay info in pausa, "Informazioni", "Blocca controlli",
  select Server/Audio con pallino di stato, "Salta outro", segni
  intro/outro sulla barra, pulsanti rapidi CC/velocità, scomparsa dei
  controlli dopo 3 s, card "Auto next" con conto alla rovescia, tasti C/I;
  salvataggio ogni 10 s e "visto" al 90% (la SPEC dice 5 s / 80%).
- Episodi: scroll automatico al corrente; scheda: espansione "Altro".
- Notifiche: schede Tutte/Non lette, raggruppamento per giorno, tipi
  (prima visione, sync completata, sorgente giù).
- Impostazioni: default di velocità/sottotitoli/audio, dimensione della
  cache, dialog di conferma, drop zone dell'import, browser/OS/luogo dei
  dispositivi, codice di associazione a 6 cifre (l'app usa `ABCD-EF23`),
  stato sorgente "Lenta".
- Accesso: muro di poster (sostituito da gradienti CSS), "Nome utente o
  email", mostra password, "Ricordami", barra di robustezza della password,
  nome visualizzato in registrazione.
- Modifica profilo: "PNG o JPG fino a 2 MB" (l'app accetta PNG/JPG/WebP fino
  a 5 MB), Annulla/Salva disattivati finché non cambia nulla.
- Ricerca: debounce 300 ms, filtri in bottom sheet su mobile, "Filtri · N".
- Profilo: rotta `/u/[username]`, colonna e ordinamento "Avanzamento".
- Carousel: titoli come logo, frecce ← → da tastiera, swipe.
- Schedule: fuso Europe/Rome (l'app usa l'ora locale), "Apri il
  calendario" / "Vedi tutto".
- Footer: riga legale. Header mobile: icona di ricerca con sheet.
- Componenti che richiederebbero dipendenze nuove: Sonner (toast), Embla,
  TanStack Table, InputOTP, Command.
- "Riprova" negli errori di sezione (servirebbe logica nuova), placeholder
  sfocati dal colore dominante.
- Nessuna funzione community (commenti, amici, condivisione) era da fare:
  non ce n'è traccia nell'app.

### Verifica (risultati veri, 2026-12-16)
- `pnpm lint`: OK.
- `pnpm typecheck`: OK.
- `pnpm test`: 19 file, 167 test passati.
- `pnpm build`: OK.
- `pnpm check:bundle`: OK (29 file client, nessun dominio vietato).
- `pnpm test:e2e`: 12 passati. Al primo giro 3 fallivano: il menu
  dell'avatar si chiudeva quando il menu "Aggiungi alla lista", chiudendosi,
  restituiva il focus al suo pulsante (corretto in `UserMenu`), e la data
  di iscrizione era finita nella stessa riga del nome utente (rimessa in un
  elemento a parte); il terzo era un effetto a catena del primo.
