# Task 009: 17 ritocchi (velocità, skeleton, inglese, profilo, scheda, home)

Requisiti SPEC e AGENTS validi alla lettera. Non toccare proxy, account e sync,
salvo dove un punto lo chiede esplicitamente. Niente nuove dipendenze senza chiedere.
Il browser parla solo con localhost (anche immagini).

Questo task è lungo: fai TUTTI i punti nella stessa sessione, nell'ordine,
senza fermarti tra un punto e l'altro. Le scelte ambigue sono già decise qui sotto;
se trovi altro di ambiguo, scegli la lettura più ragionevole, vai avanti e
scrivila nei "dubbi" dell'Esito. Fermati a chiedere solo se un punto è
impossibile senza violare la SPEC.

---

## A. Velocità e caricamento

### 1. Apertura di un titolo lenta
Aprire un titolo (pagina scheda/watch) è molto lento. Prima misura, poi correggi.
- Misura in produzione (`pnpm build` + start, come start.cmd) e in `pnpm dev` il tempo
  per aprire un titolo: a cache fredda e a cache calda. Indica quanto è colpa del dev
  (compilazione on-demand) e quanto è codice nostro.
- Sospetti da verificare: la catena prequel/sequel di "Stagioni e correlati"
  fatta con N richieste AniList in serie (la coda adattiva le distanzia di ~2 s),
  ensureEpisodes / adapter che blocca il render, query non in cache o non
  stale-while-revalidate, waterfall di await nel server component.
- Correzioni attese: la pagina mostra subito header, card info e player (dati
  base del titolo, una sola query AniList); stagioni/correlati ed episodi arrivano
  in streaming con Suspense e non bloccano il resto. La catena delle stagioni va
  in cache (lunga, è un dato che cambia di rado) e va risolta con il minor numero
  di richieste possibile (es. relazioni con più livelli nella stessa query).
- Obiettivo in produzione: titolo con cache calda < 300 ms; a cache fredda, contenuto
  principale visibile senza aspettare la catena delle stagioni.

### 2. Skeleton al posto di "Caricamento…"
Oggi durante il caricamento si vedono header, footer e la scritta "Caricamento…"
in alto a sinistra. Va tolto ovunque.
- Ogni pagina (home, ricerca, scheda/watch, profilo, notifiche, impostazioni,
  schedule e liste) ha un `loading.tsx` / fallback Suspense con skeleton che
  riproduce la forma reale della pagina (carousel, righe di card, card info,
  player, lista episodi, tabella…), con animazione shimmer/pulse leggera.
- Lo stesso per le sezioni che arrivano in streaming (es. stagioni, schedule).
- Nessuna scritta "Caricamento…"/"Loading…" a vista da nessuna parte.

---

## B. Lingua

### 3. Sito in inglese, con scelta IT/EN
- Lingua di default: **inglese**. Tutti i testi dell'interfaccia in inglese
  (nav, pulsanti, stati, errori, toast, date, empty state, liste, notifiche).
- In Impostazioni: selettore lingua **English / Italiano**. Impostazione utente
  salvata e sincronizzata come le altre impostazioni utente.
- Senza nuove dipendenze: dizionari `en` / `it` in un file per lingua e un helper
  `t()` usabile sia lato server sia lato client. Nessun testo scritto a mano
  nei componenti: tutti passano dal dizionario.
- Date e numeri formattati secondo la lingua scelta.
- I dati di AniList (titoli, sinossi, generi) restano come arrivano.
- Aggiorna gli e2e che cercano testi in italiano.

---

## C. Profilo e impostazioni

### 4. Profilo e Modifica profilo diventano una pagina sola
- La pagina /profile resta l'unica: la pagina "Modifica profilo" sparisce
  (la vecchia rotta fa redirect a /profile) e il pulsante "Modifica profilo" non c'è più.
- **Nick**: accanto al nick un'icona matita; cliccandola il nick diventa un campo
  modificabile nello stesso punto, con conferma (Invio o ✓) e annulla (Esc o ✕).
  Stesse validazioni di oggi.
- **Immagine profilo**: cliccando l'avatar (con icona matita in sovrapposizione
  al passaggio del mouse) si sceglie la nuova immagine, lì sul posto. Opzione per
  rimuoverla. Restano tutte le regole attuali: solo nel browser (IndexedDB),
  mai su server, DB o sync; ridimensionamento lato client; formati e limite di peso.
- **Password**: il cambio password si sposta in **Impostazioni**, con la stessa
  logica di oggi (password attuale richiesta, propagazione via sync).

---

## D. Home

### 5. Immagini del carousel sgranate
Le immagini del carousel sono di pessima qualità (molto sgranate). Va bene non 4K,
ma devono essere nitide.
- Verifica quale campo AniList usiamo e a che dimensione lo serviamo
  (probabilmente un campo piccolo, oppure `bannerImage` ingrandito,
  oppure `sizes`/`quality` di next/image sbagliati).
- Usa l'immagine migliore disponibile: `bannerImage` alla sua risoluzione piena
  se adatta al formato dell'hero, altrimenti `coverImage.extraLarge`
  (con un taglio sensato). next/image con `sizes="100vw"` e qualità adeguata
  (es. 85), `priority` sul primo slide. Mai ingrandire un'immagine oltre la sua
  risoluzione nativa più del necessario.
- Controlla anche le altre immagini grandi (card info della scheda, ranking) e
  correggi se hanno lo stesso problema.

### 11. Pulsante Info nel carousel
Cliccando **Info** si va alla pagina del titolo con la card delle informazioni
in vista (scroll automatico fino alla card) e il **player NON parte**
(niente autoplay, nemmeno se l'autoplay utente è attivo). Usa un parametro o
un'ancora nell'URL (es. `#info`) per distinguerlo da Play.
**Play** invece si comporta come oggi.

### 12. Etichetta "Inizia/Riprendi episodio N" nel carousel
Eliminala del tutto (accanto al tasto +). Non sostituirla con altro.

### 13. IMPORTANTE: rimuovere elementi da "Continue watching"
- Al passaggio del mouse su una miniatura di Continue watching compare una
  **X in alto a destra**; cliccandola l'elemento sparisce **solo** da Continue
  watching. Watchlist, cronologia, progresso ed episodi visti restano intatti.
- Salva la rimozione come dato utente sincronizzato tra dispositivi
  (es. tabella/flag "nascosto da continue watching" con timestamp, seguendo
  le regole di sync esistenti).
- Se poi l'utente guarda di nuovo un episodio di quel titolo, il titolo
  ricompare in Continue watching.
- Su dispositivi touch la X è sempre visibile (non esiste hover).
- Aggiungi test (unit sulla logica, e2e sulla X).

### 15. Card: icona del numero episodi
Sulle card (e nel ranking) togli l'icona elenco puntato accanto a "26 ep.":
resta solo la scritta.

### 16. Top anime (ranking)
- Il titolo "Top anime" oggi sembra staccato dalla classifica: stessa grandezza
  dei tab sotto, nessuna gerarchia. Rendilo un vero titolo di sezione (come gli
  altri titoli di sezione della home, più grande dei tab) e fai capire che titolo,
  tab (Today / Week / All time) e lista sono un unico blocco.
- Le righe della classifica devono essere **più basse** (circa 2/3 dell'altezza
  attuale): poster più piccolo, meno padding, titolo su una riga con ellissi.
- Lo sfondo di ogni riga (l'immagine sfocata) è troppo sfocato: riduci la sfocatura
  in modo che l'immagine si riconosca leggermente, mantenendo il testo leggibile
  (overlay scuro adeguato).

### 17. Schedule: prima i titoli che contano
- Per ogni giorno mostra solo i **primi 10** titoli ordinati per **popolarità**
  AniList (desc), poi un pulsante **"Load more"** che carica gli altri
  (a blocchi di 10, o tutti: scegli e scrivilo).
- L'ordine visibile è per popolarità; l'orario resta mostrato su ogni riga come oggi.
- Per efficienza, il primo caricamento chiede/rende solo quello che serve.

---

## E. Scheda / pagina watch

### 6. Breadcrumb
Elimina "Home > Titolo > Episodio N".

### 7. Card info: stagioni e correlati dentro la card
Oggi "Stagioni e correlati" è una sezione separata sotto la card e sembra
una cosa a parte. Nuova disposizione della card info:
- **Colonna sinistra**: copertina e, **sotto la copertina**, i riquadri info
  che oggi stanno a destra (Release, Episodes, Score, Favorites, Studio,
  Duration), impilati/in griglia stretta nella larghezza della copertina.
- **A destra**, dove oggi ci sono quei riquadri (sotto titolo e sinossi):
  **stagioni e correlati** come riquadri semplici affiancati, uno per titolo:
  "Season 1", "Season 2", "Movie", "OVA", "Special"… (etichetta breve + anno),
  in ordine cronologico, cliccabili, con la **stagione corrente evidenziata**.
  Se sono tanti vanno a capo o scorrono orizzontalmente.
- Generi restano nella card.
- La vecchia sezione "Stagioni e correlati" sotto la card viene eliminata.
  Se non ci sono altre stagioni/correlati, i riquadri non compaiono
  (nessun empty state "Nessuna altra stagione…").
- I riquadri arrivano in streaming (punto 1) con il loro skeleton.

### 8. Riga watchlist + prossimo episodio nella card
- Elimina del tutto, dalla card info, la riga con il menu della watchlist e
  "Prossimo episodio: …". Il menu della watchlist resta solo nella riga sotto
  il player (con autoplay ecc.).
- Su quella riga sotto il player aggiungi il prossimo episodio, nel formato:
  `Next episode: {dd/MM/yyyy} - {HH:mm}` (ora locale, 24 h; in italiano
  "Prossimo episodio: …" con lo stesso formato). Se non c'è un prossimo episodio,
  non mostrare nulla.

---

## F. Layout generale

### 9. Footer
Elimina il footer del sito. Le pagine che linkava restano raggiungibili dai
"See all" della home e dalla ricerca.

### 10. Barra di ricerca che non si svuota
Dopo una ricerca (es. "naruto") la barra in alto resta con "naruto" anche
tornando alla home.
- Sulla pagina /search la barra mostra il testo della ricerca corrente (dall'URL).
- Uscendo da /search (home, scheda, qualsiasi altra pagina) la barra si svuota
  e il menu dei risultati istantanei si chiude.
- Anche aprendo un risultato dal menu istantaneo la barra si svuota.

### 14. Icona dell'app
Il file sorgente lo mette Gian in `docs/brand/app-icon.png`
(PNG quadrato, almeno 512x512, ideale 1024x1024, sfondo trasparente).
- Se il file esiste: genera da quello `favicon.ico` (16, 32, 48 px),
  `icon.png` (512x512) e `apple-icon.png` (180x180) nella cartella `app`
  secondo le convenzioni dei file metadata di Next, togliendo le vecchie icone.
  Per generarle usa uno script con `sharp` (già presente con Next) o altro
  strumento senza nuove dipendenze; aggiungi lo script come `pnpm icons` così
  Gian può rigenerarle cambiando solo il PNG.
- Se il file non esiste ancora: prepara lo script e la convenzione, lascia le
  icone attuali e scrivilo nell'Esito.
- Il logo nell'header NON cambia.

---

## Verifica
pnpm lint, typecheck, test, build, check:bundle, test:e2e.
Aggiorna gli e2e toccati (testi in inglese, profilo, scheda, carousel, schedule)
e aggiungi e2e per: X di Continue watching, Info senza autoplay, barra di ricerca
che si svuota, cambio lingua, Load more dello schedule.

## Esito
(da compilare punto per punto 1-17: fatto / non fatto e perché.
Tabella tempi di apertura titolo prima/dopo, in produzione e in dev.
Dubbi e scelte fatte. Comandi PowerShell per provare, uno per riga.)
