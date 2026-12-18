# Task 012: layout a zoom 100%, responsive, scheda a 3 colonne, server

Da eseguire DOPO il task 011 (font Poppins già impostato lì, in un punto solo).
Requisiti SPEC e AGENTS validi alla lettera. Niente nuove dipendenze senza chiedere.
Il browser parla solo con localhost.

## REGOLA PRINCIPALE: tocca solo quello che serve a questi 6 punti
Gian sta lavorando al mock in parallelo. Quindi:
- **Non toccare** l'adapter mock, le rotte `/api/mock/*`, il registro e la config dei
  provider, gli adapter, il proxy, la sync, gli account, il `.env` / `.env.example`.
- Niente refactor, rinomine o riformattazioni fuori dai punti.
- Prima di iniziare lancia `git status`. Le modifiche non committate sono di Gian:
  **non modificarle, non fare stash, non committarle, non scartarle**. Se un file che
  ti serve ha già modifiche non committate, fermati e chiedi.
- Committa solo i file che hai cambiato tu, uno per uno (`git add <file>`).

## Test (al minimo)
Nessun test nuovo. Durante il lavoro solo lint e typecheck. Alla fine, una volta:
lint, typecheck, test, build. Per controllare il layout puoi fare screenshot
temporanei con Playwright alle 4 misure del punto 4 (home, scheda, ricerca, profilo,
impostazioni): non salvarli nel repo e non trasformarli in test.

---

## 4. (IMPORTANTE) Grafica a zoom 100% e sito responsive
Finora Gian ha guardato il sito con lo zoom del browser al 150%: tutte le indicazioni
precedenti erano pensate così. Ora usa il 100%.

### 4a. Larghezze
- Nessun contenitore a larghezza massima centrato con grandi margini: le pagine usano
  tutta la larghezza dello schermo.
- **Carousel della home: a tutta larghezza**, bordo a bordo, nessuno spazio ai lati.
- Tutto il resto (header, Continue watching, righe, griglie, scheda, ricerca, profilo,
  impostazioni) ha un margine laterale piccolo e uguale ovunque: **circa 48 px su
  desktop**, 24 px su tablet/portatile piccolo, 16 px su telefono.
  Definiscilo **in un punto solo** (variabile CSS / classe di layout comune) e
  usalo ovunque, così si cambia in una riga.
- Rivedi le dimensioni pensate per il 150%: testi, titoli, card, hero, player e
  spaziature devono avere proporzioni giuste al 100%, senza che sembri tutto minuscolo.
  Scala tipografica e spaziature anch'esse definite in un punto (token del tema).

### 4b. Responsive
Dispositivi di Gian: PC fisso con monitor grande (2560x1440), portatile piccolo,
a volte telefono. Deve funzionare bene a:
- **2560x1440** (fisso): più card per riga, niente spazi vuoti enormi;
- **1920x1080** e **1366x768** (portatili);
- **390x844** (telefono).
Regole:
- Righe orizzontali e griglie: il numero di card si adatta alla larghezza.
- Header su telefono: logo + icona ricerca (apre la barra a tutta larghezza) +
  campanella + avatar; niente sovrapposizioni.
- Carousel su telefono: testo sotto o sopra un'immagine più bassa, pulsanti a portata
  di pollice, frecce nascoste (si scorre col dito).
- Pagina watch/scheda su telefono e portatile piccolo: player in alto a tutta
  larghezza, poi info, poi lista episodi; niente 3 colonne strette.
- Tabelle (watchlist del profilo) su telefono: diventano lista/card o scorrono in
  orizzontale dentro il loro contenitore; la pagina non scorre mai in orizzontale.
- Target tattili di almeno 40 px su telefono.
- Nessun overflow orizzontale della pagina a nessuna delle 4 misure.

---

## Scheda (detail)

### 1. Card info a tre colonne
Oggi a destra della card resta un enorme spazio vuoto. Nuova disposizione:
- **Sinistra**: solo la copertina.
- **Centro**: titolo, generi, sinossi, e sotto i riquadri Seasons & related.
- **Destra**: un pannello a sé con formato (TV Series…), stato (Airing…) e tutte le
  info che ora stanno sotto la copertina (Release, Episodes, Score, Favorites,
  Studio, Duration). Fallo come una card curata, coerente col design system:
  per esempio formato e stato come badge in alto, poi la lista etichetta/valore,
  punteggio messo in risalto. Scegli tu la resa più bella.
- Le tre colonne occupano bene la larghezza, senza vuoti enormi. Su schermi stretti
  vanno una sotto l'altra (copertina+titolo, pannello info, sinossi, stagioni).

### 2. Riquadri Seasons & related
Più distanziati dalla sinossi (stacco netto, circa 24-32 px) e con più padding interno.

### 3. Recommended
Nella scheda mostra al massimo **7** titoli consigliati.

---

## Player

### 5. Selettore dei server: solo estetica
Il selettore delle sorgenti/server oggi è un div orizzontale enorme con bordi
arrotondati e con elementi che escono fuori. Riprogettalo da zero in modo
professionale: compatto, elementi che non escono mai dal contenitore, stato attivo
chiaro, stato "non disponibile/errore" se esiste già, leggibile anche su telefono
(vanno a capo o diventano un menu a tendina sotto una certa larghezza).
**ATTENZIONE: solo design (markup e stile).** Non toccare la logica: stessa lista di
sorgenti, stessi dati, stessi handler, stesso ordine e stesso comportamento al click,
nessuna modifica a hook, stato, chiamate o adapter. Se per l'estetica ti sembra
necessario cambiare la logica, fermati e chiedi.

---

## Header

### 6. Logo e nome allineati
Nella top bar l'icona del logo e la scritta "AniGate" non sono allineate
verticalmente. Allineale al centro (anche rispetto a barra di ricerca e avatar),
a tutte le misure del punto 4.

---

## Esito
Breve: fatto / non fatto per ogni punto, file toccati, eventuali file di Gian trovati
modificati e non toccati, comandi PowerShell uno per riga per provare.
