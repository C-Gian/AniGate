# Task 011: 12 ritocchi (scheda, home, impostazioni, player, font)

Requisiti SPEC e AGENTS validi alla lettera. Niente nuove dipendenze senza chiedere.
Il browser parla solo con localhost.

## REGOLA PRINCIPALE: tocca solo quello che serve a questi 12 punti
Gian sta lavorando al mock in parallelo. Quindi:
- **Non toccare** l'adapter mock, le rotte `/api/mock/*`, il registro e la config dei
  provider (`src/config/providers.ts`), gli adapter, il proxy, la sync, gli account,
  il `.env` / `.env.example`, a meno che un punto qui sotto lo chieda in modo esplicito
  (nessuno lo chiede).
- Niente refactor, rinomine, riformattazioni o "già che ci sono" fuori dai punti.
- Prima di iniziare lancia `git status`. Se ci sono modifiche non committate, sono di
  Gian: **non modificarle, non fare stash, non committarle, non scartarle**.
  Se per un punto devi cambiare un file che ha già modifiche non committate, fermati
  e chiedi prima di toccarlo.
- Alla fine committa solo i file che hai cambiato tu, uno per uno (`git add <file>`),
  mai `git add .` o `-A`.

## Test (decisione di Gian: al minimo)
Nessun test nuovo. Durante il lavoro solo lint e typecheck. Alla fine, una volta:
lint, typecheck, test, build. Se un test esistente si rompe per colpa di questi punti,
aggiornalo.

---

## Scheda (detail)

### 1. Niente "(Source: …)" nella sinossi
Togli dalla sinossi le righe/frasi di fonte come "(Source: Crunchyroll)",
"[Written by MAL Rewrite]" e simili, ovunque mostriamo la sinossi
(scheda, carousel, card). Fallo in un solo punto (la funzione che normalizza la
sinossi di AniList), non componente per componente.

### 2. Generi sotto il titolo
Le chip dei generi vanno tra titolo e sinossi (sotto il titolo), non più in fondo alla card.

### 3. Riga sopra il titolo
- Elimina "Watching episode N".
- Tieni formato e stato, ma con etichette leggibili invece dei valori grezzi di AniList:
  formato TV -> "TV Series", TV_SHORT -> "TV Short", MOVIE -> "Movie",
  SPECIAL -> "Special", OVA -> "OVA", ONA -> "ONA (web)", MUSIC -> "Music video";
  stato RELEASING -> "Airing", FINISHED -> "Finished",
  NOT_YET_RELEASED -> "Upcoming", CANCELLED -> "Cancelled", HIATUS -> "On hiatus".
  Etichette nei dizionari en/it. Usa la stessa mappa ovunque compaiono formato e stato
  (card, carousel, ricerca, ranking).

### 5. Info sotto la copertina senza riquadri
Le info sotto la copertina (Release, Episodes, Score, Favorites, Studio, Duration)
non devono più essere rettangoli in griglia. Fai una lista pulita: una riga per voce,
etichetta piccola e attenuata a sinistra, valore a destra, allineati, con
separatori sottili o solo spaziatura. Scegli tu la resa più elegante, coerente col
resto del sito.

---

## Home

### 6. BUG carousel: immagini tagliate a metà o sfocate
Oggi alcune slide mostrano il banner solo nella metà alta e sotto una macchia sfocata;
altre mostrano tutto sfocato con la copertina a destra.
- Ogni slide deve riempire **tutta** l'area dell'hero con l'immagine
  (`object-fit: cover`, posizione centrata), con le sfumature scure per il testo
  come oggi. Mai metà immagine e metà sfondo.
- Usa nel carousel solo titoli che hanno un `bannerImage` abbastanza grande
  (almeno ~1500 px di larghezza). Quelli senza banner adatto vengono esclusi dal
  carousel (ce ne sono altri tra i trending) invece di mostrare la versione sfocata.
- Rivedi l'altezza dell'hero perché il banner (molto largo e basso) non venga
  ingrandito troppo: proporzione intorno a 3:1, con un'altezza massima ragionevole.
  Il risultato deve essere nitido su uno schermo 1440p.

### 7. Top anime: ordine dei tab
Ordine dei tab: **All time, Week, Today**. Selezionato di default: **Week**.

### 8. Togli la pagina History
Elimina la pagina della cronologia e i suoi link (menu, header, profilo…).
La vecchia rotta fa redirect alla home. **Non cancellare i dati** di visione:
servono a Continue watching, ai progressi e all'activity calendar.

### 9. Activity calendar a minuti
La heatmap del profilo conta i **minuti guardati** per giorno, non gli episodi.
- Il player accumula il tempo di riproduzione reale (solo mentre il video va,
  esclusi pausa e salti con la barra) e lo salva per giorno, nello stesso punto dove
  oggi si salvano progresso ed eventi di visione, con la stessa sync.
- Dati vecchi: per i giorni già registrati stima i minuti come
  episodi visti x durata dell'episodio (AniList `duration`, 24 min se manca).
- Tooltip: data e "N min" (o "X h Y min" sopra l'ora). Totale sopra la griglia in ore.
- Intensità dei colori a soglie di minuti (es. 0, 1-30, 31-60, 61-120, >120).

---

## Impostazioni

### 10. Togli "Signed in as"
Elimina la riga "Account / Signed in as …" in cima alle impostazioni.

### 11. Tutte le opzioni del player anche nelle impostazioni
Nelle impostazioni, sezione Player, ci devono essere **tutte** le opzioni presenti
nella riga sotto il player: autoplay, auto next, **auto skip** (intro/outro),
sottotitoli all'avvio, e se il player ha anche qualità e velocità predefinite,
anche quelle. È la stessa impostazione utente: cambiarla in un posto la cambia
nell'altro (e resta sincronizzata come oggi).

---

## Player

### 12. Togli i pulsanti Intro e Outro
Elimina dai controlli del player i due pulsanti che portano a intro e outro
(e le eventuali scorciatoie da tastiera collegate). Non toccare i dati di
intro/outro né l'auto skip, che continua a funzionare.

---

## Font

### 4. Un solo font per tutta l'app, deciso in un punto
- Font: **Manrope** (pesi 400, 500, 600, 700, 800), self-hosted con `next/font`
  (scaricato al build, servito da localhost, niente richieste a Google dal browser).
- Definito **una volta sola** nel layout root come variabile CSS (`--font-sans`) e
  usato dal tema (Tailwind `fontFamily.sans` / `body`). Cambiare font in futuro deve
  voler dire cambiare una riga.
- Togli ogni `font-family` o font importato scritto a mano altrove, così tutto
  eredita dal punto unico. Numeri del ranking e titoli grandi compresi.

---

## Esito
Breve: fatto / non fatto per ogni punto, file toccati, eventuali file di Gian che hai
trovato modificati e non hai toccato, comandi PowerShell uno per riga per provare.
