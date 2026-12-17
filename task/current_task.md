# Task 010: rename in AniGate, nuova icona e loader animato

Requisiti SPEC e AGENTS validi alla lettera. Niente nuove dipendenze senza chiedere.
Il browser parla solo con localhost. Questo task va eseguito DOPO il task 009.
Le scelte ambigue sono decise qui sotto; il resto scegli la lettura più
ragionevole e annotala nell'Esito.

## File forniti da Gian
- `docs/brand/app-icon.png`: icona dell'app, 1024x1024, PNG con angoli trasparenti
  (quadrato arrotondato scuro, pianeta arancione con anello, torii, nuvole).
- `docs/brand/loader.svg`: lo stesso logo animato (SVG con animazioni SMIL, senza
  script né risorse esterne, ~7 KB). È la sorgente del loader.

Se uno dei due file manca, fermati e dillo.

---

## 1. Rename completo: AniStream -> AniGate
Il nome dell'app diventa **AniGate** ovunque, non solo nel titolo.
- Cerca in tutto il repo (codice, test, e2e, config, script, `.cmd`/`.ps1`,
  package.json, README, SPEC, AGENTS, docs, commenti, metadata Next, manifest,
  dizionari en/it, testi delle notifiche, User-Agent verso AniList, nomi dei
  collegamenti creati dal setup) tutte le forme: `AniStream`, `Anistream`,
  `anistream`, `ani-stream`, `ani_stream`, `ANISTREAM`, `Ani Stream`.
  Sostituiscile con la forma corrispondente di AniGate
  (`AniGate`, `anigate`, `ani-gate`, `ANIGATE`…).
- Alla fine `grep -ri "ani.\?stream"` sul repo (escluse node_modules, .next,
  lockfile generati e la cartella `.git`) deve restituire solo le righe di
  migrazione del punto 2, e nient'altro. Riporta l'output nell'Esito.
- NON rinominare tu il repository GitHub né la cartella `C:\Projects\AniStream`:
  se servono, lo fa Gian a mano. Elenca nell'Esito cosa andrebbe aggiornato
  se lo fa (es. remote git).

## 2. Nessun dato perso con il rename (importante)
Il rename non deve far perdere niente a chi ha già usato l'app sul fisso e sul portatile.
- Se il nome è usato in percorsi o chiavi di dati (file SQLite, cartella dati,
  cookie di sessione, chiavi localStorage, nome del database IndexedDB
  dell'immagine profilo, nomi/identificativi della sync LAN), fai una
  **migrazione automatica una tantum**: al primo avvio, se esiste il dato col
  vecchio nome e non quello nuovo, spostalo/copialo sul nuovo nome.
  L'immagine profilo in IndexedDB va copiata nel nuovo database del browser.
- Sync LAN: i due PC devono continuare a vedersi. Se l'identificativo del
  servizio cambia, finché c'è la migrazione accetta anche quello vecchio,
  così un PC aggiornato e uno non ancora aggiornato si sincronizzano lo stesso.
- Sessione: se il nome del cookie cambia, va bene dover rifare il login una volta,
  ma scrivilo nell'Esito.
- Aggiungi test per le migrazioni (file/DB e chiavi).

## 3. Icona dell'app
Da `docs/brand/app-icon.png` genera, con lo script `pnpm icons` (se il task 009
l'ha già creato usa quello, altrimenti crealo con `sharp`, già presente con Next):
- `favicon.ico` (16, 32, 48), `icon.png` (512x512), `apple-icon.png` (180x180)
  nella cartella `app` secondo le convenzioni dei file metadata di Next;
- se c'è un manifest, le icone 192 e 512.
Togli le vecchie icone.

## 4. Logo nell'header
Il logo nell'header diventa la nuova icona (versione piccola, nitida, da `app-icon.png`
o da una versione statica del loader SVG) + scritta **AniGate**, mantenendo
lo stile della scritta attuale ("Ani" bianco + "Gate" arancione).
Stesso posto, stesso link alla home.

## 5. Loader animato
Il loader ufficiale è `docs/brand/loader.svg` (copialo in `public/brand/loader.svg`
o importalo come componente, come è più pulito con la CSP; deve funzionare con la
CSP con nonce in produzione).
- Componente unico `<AppLoader size=… />` usato ovunque serve un'attesa
  **senza layout da mostrare**:
  - primo avvio a freddo / warm-up della home, prima che ci siano dati da mettere
    negli skeleton (loader centrato con "AniGate" sotto, niente pagina bianca);
  - buffering e caricamento della sorgente nel **player** (al centro del video,
    al posto dello spinner attuale);
  - pulsanti o azioni lunghe dove oggi c'è uno spinner generico (versione piccola).
- Gli **skeleton del task 009 restano** per il contenuto delle pagine: il loader
  non li sostituisce.
- Con `prefers-reduced-motion` il loader è fermo (logo statico con una leggera
  pulsazione di opacità al massimo).
- Accessibilità: `role="status"` e testo nascosto "Loading…" / "Caricamento…" dal dizionario.

## Verifica
pnpm lint, typecheck, test, build, check:bundle, test:e2e.
Controlla in produzione (`pnpm build` + start) che loader e icone si vedano
(nessun blocco della CSP) e che dopo l'aggiornamento il vecchio account, la
watchlist, la cronologia e l'immagine profilo ci siano ancora.

## Esito
(da compilare: fatto / non fatto per ogni punto, output del grep finale,
migrazioni fatte e come verificarle, cosa deve fare Gian a mano per repo e cartella,
comandi PowerShell uno per riga, compresi quelli per aggiornare anche il portatile.)
