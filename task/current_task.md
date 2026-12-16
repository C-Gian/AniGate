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
