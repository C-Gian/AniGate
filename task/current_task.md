# Task 006: tutti gli elementi delle pagine (struttura, non estetica)

## Contesto
Dopo questo task l'estetica verrà disegnata con Claude Design e poi implementata.
Qui serve che OGNI elemento esista, funzioni con dati reali e sia nella
POSIZIONE giusta. Stile volutamente neutro (shadcn di base): niente colori,
forme o grafica copiati dalle reference.

Le reference sono in docs/reference/ (01..08). Da lì si copiano SOLO
contenuto e disposizione, MAI l'estetica. Le parti community delle reference
(amici, commenti, forum, Discord, chat, voti, condivisione social, "Community"
in navbar, achievements) NON vanno fatte.

Componenti piccoli e separati (un componente per blocco), con dati da
funzioni server: il restyling deve toccare solo l'aspetto.

## 1. Liste watchlist (cambio strutturale)
Le liste diventano esattamente 4: Watching, Completed, Dropped, Planned.
- Migrazione dei dati esistenti: "in visione" -> Watching, "completato" -> Completed,
  "abbandonato" -> Dropped, "da vedere" -> Planned, "in pausa" -> Watching.
  La migrazione deve funzionare anche con la sync tra dispositivi.
- Ogni lista ha un'opzione "Ricevi notifiche per gli elementi di questa lista"
  (on/off per utente, sincronizzata). Default: on per Watching e Planned,
  off per Completed e Dropped. Le notifiche nuovi episodi rispettano l'opzione.

## 2. Profilo (ref 01, 02, 03) - pagina /profile
- Intestazione: avatar, nick, data di iscrizione, pulsante "Modifica profilo".
- Contatori: Watching, Completed, Planned, Dropped, episodi visti.
- Barra di distribuzione della watchlist per lista, con legenda.
- Watchlist (ref 02): tab per le 4 liste, ricerca nel titolo, ordinamento
  (data aggiunta, titolo, punteggio, anno) asc/desc; tabella con #, copertina,
  titolo, punteggio AniList, tipo, episodi, anno; nella tab, l'opzione notifiche
  della lista.
- Activity calendar (ref 03): griglia stile GitHub delle ultime 60 settimane
  (7 righe = giorni), intensità per numero di episodi visti quel giorno,
  tooltip con data e conteggio, totale sopra ("N episodi nelle ultime 60 settimane").
  Dati dagli eventi di visione (un episodio conta come visto oltre il 80%).
- Modifica profilo: cambio nick, cambio password (chiede la password attuale;
  la nuova sostituisce la vecchia anche sugli altri dispositivi via sync),
  immagine profilo.
- Immagine profilo: salvata SOLO nel browser (IndexedDB), mai sul server,
  mai nel DB, mai nella sync. Se l'utente cancella dati del browser, torna
  l'iniziale del nick. Ridimensionata lato client (es. 256x256), formati
  png/jpg/webp, limite di dimensione. Va bene che su un altro dispositivo non compaia.

## 3. Home (ref 04 + 05), dall'alto in basso
1. Hero carousel: anime in trending con episodi in uscita; per ciascuno
   banner, titolo, tipo, anno, punteggio, n. episodi, sinossi breve, pulsanti
   Play / Info / Aggiungi alla lista, e box "Inizia/Riprendi episodio N".
   Scorrimento automatico + frecce + indicatori.
2. Continua a guardare: SUBITO sotto il carousel, almeno 2 righe, con barra
   di progresso e numero episodio.
3. Trending now: riga orizzontale scorrevole, "Vedi tutti".
4. Discover (sinistra, griglia) con tab Season / Popular / Top rated, "Vedi tutti";
   Top anime (destra, classifica 1-10) con tab Oggi / Settimana / Sempre.
   Se AniList non ha i dati per Oggi/Settimana, usa la miglior approssimazione
   (es. trending) e scrivilo nell'Esito.
5. Schedule (ref 05): tab per i 7 giorni a partire da oggi, lista con orario
   locale, copertina, titolo, episodio, stato "Uscito" o countdown "tra 1h 12m".
6. Coming soon: riga orizzontale con badge "Presto".
7. Footer con link: Questa stagione, In arrivo, Film, Serie TV, Schedule.
Ogni card: copertina, punteggio, n. episodi, titolo, link alla scheda.
Ogni "Vedi tutti" porta alla ricerca con i filtri già impostati.

## 4. Ricerca (ref 06) - /search
- Barra di ricerca globale nell'header (tasto "/" per metterla a fuoco).
- Filtri: testo, formato, anno, stagione, stato, tag, studio, ordinamento,
  pulsante "Pulisci"; generi come chip multipli; filtro per lettera A-Z e "#".
  (Lingua sub/audio: aggiungi solo se i dati lo permettono, altrimenti no.)
- Titolo "Risultati per X" con numero totale.
- Griglia di card (copertina, punteggio, titolo, tipo, anno).
- Paginazione vera (numeri di pagina + precedente/successiva), stato nei
  parametri URL così la pagina è condivisibile e il tasto indietro funziona.

## 5. Scheda / player (ref 07, 08) - una sola pagina a 3 colonne
- Breadcrumb: Home > Titolo > Episodio N.
- Sinistra: copertina, badge formato e stato, titolo, episodio corrente,
  sinossi, data di uscita, episodi totali, punteggio, preferiti, studio,
  generi, "Aggiungi alla lista" con menu delle 4 liste.
- Centro: player. Controlli: play/pausa, volume, tempo, avanti/indietro 10 s,
  salta 85 s (opening), screenshot, impostazioni (qualità, velocità,
  sottotitoli), picture-in-picture, schermo intero. Scorciatoie da tastiera.
  Sotto: toggle Auto play, Auto next, Auto skip (salvati come impostazioni
  utente sincronizzate), selettore sorgente/server ("Episodio non funziona?
  Prova un'altra sorgente").
- Destra: lista episodi con numero, titolo e miniatura dove disponibili,
  episodio corrente evidenziato, visti segnati. Se gli episodi sono più di
  una soglia (es. 100): griglia compatta di numeri (ref 08) divisa in blocchi
  (1-100, 101-200...) con selettore del blocco e ricerca per numero.
  Sotto la soglia: lista normale. Interruttore lista/griglia sempre presente.
- Sotto le 3 colonne: "Stagioni e correlati": card di tutte le stagioni,
  film, special e OVA collegati (relazioni AniList, seguendo la catena
  prequel/sequel), ordinate cronologicamente, con la card del titolo
  attuale evidenziata.

## 6. Notifiche
Icona campanella nell'header con contatore non lette, pannello a tendina,
pagina /notifications con "segna tutte come lette". Rispettano l'opzione
notifiche di ogni lista (punto 1).

## Criteri di accettazione
- Ogni elemento sopra esiste, funziona con dati reali ed è nella posizione indicata.
- Nessun elemento community.
- L'immagine profilo non arriva mai al server (verificalo con un test).
- Il browser chiama solo localhost (anche i banner del carousel passano da next/image).
- lint, typecheck, test, build, check:bundle e test:e2e passano; aggiungi
  e2e per profilo, home, ricerca con paginazione e scheda con molti episodi.

## Esito

### Decisioni prese prima di iniziare (domande all'umano, 2026-12-15)
- Nick = nome visualizzato (`user_settings`, sincronizzato); il nome utente del login non cambia. In header e profilo: nick e @nome utente; l'avatar senza immagine usa l'iniziale del nick.
- Episodi visti e activity: nuove colonne `progress.duration_seconds` e `progress.watched_at` (prima volta oltre l'80%), sincronizzate e compatibili con i dispositivi vecchi. Un rewatch conta una volta. Il progresso vecchio, senza durata, non compare.
- Pagina unica `/watch/<id>/<ep>`; `/anime/<id>` rimanda all'episodio da riprendere (o al primo). I "consigliati" della SPEC restano sotto "Stagioni e correlati".
- Mock: tanti episodi quanti ne ha l'anime su AniList (3 se il dato manca). L'e2e "molti episodi" usa One Piece.
- Totale della ricerca "aperto"; lettera A-Z/# solo sul catalogo locale; studio esclusivo (dettagli sotto).
- `docs/reference/` fuori da git.

### Fatto
- **Liste**: 4 liste Watching / Completed / Dropped / Planned. Migrazione 0002: "in pausa" → Watching (le altre tenevano già il codice). Lo stesso vale per i dati che arrivano da sync, backup o dispositivi non aggiornati. Opzione "Ricevi notifiche per gli elementi di questa lista" per ogni lista, sincronizzata (attiva per Watching e Planned, spenta per Completed e Dropped); il job delle uscite la rispetta.
- **Profilo** `/profile`:
  - intestazione: avatar, nick e @nome utente, data di iscrizione, "Modifica profilo";
  - 5 contatori; barra di distribuzione con legenda;
  - watchlist a 4 schede con ricerca, ordinamento crescente/decrescente, tabella (#, copertina, titolo, punteggio AniList, tipo, episodi, anno) e l'opzione notifiche della lista in ogni scheda;
  - activity calendar delle ultime 60 settimane (7 righe, intensità, tooltip, totale sopra).
- **Modifica profilo** `/profile/edit`:
  - nick;
  - password: serve quella attuale; il nuovo hash arriva agli altri dispositivi con la sync;
  - immagine solo in IndexedDB: PNG/JPG/WebP fino a 5 MB, ridimensionata a 256×256 nel browser e mostrata come `data:` URL; "Rimuovi immagine" torna all'iniziale.
- **Header e footer**:
  - header: link (aggiunto "Profilo"), ricerca globale col tasto "/", campanella con contatore e pannello (ultime 8, "Segna tutte come lette", "Vedi tutte"), avatar e nick;
  - footer: Questa stagione, In arrivo, Film, Serie TV, Schedule.
- **Home**, nell'ordine:
  1. hero carousel: banner via next/image, dati, Play/Info/Aggiungi alla lista, "Inizia/Riprendi episodio N", scorrimento ogni 7 s che si ferma col puntatore sopra, frecce, indicatori;
  2. Continua a guardare: 12 titoli su griglia da 6, con barra di avanzamento ed episodio;
  3. Trending now;
  4. Discover a sinistra con schede e "Vedi tutti" della scheda attiva; Top anime a destra;
  5. Schedule;
  6. Coming soon con badge "Presto".

  Le card mostrano copertina, punteggio, n. episodi, titolo, tipo/anno e portano alla scheda.
- **Ricerca**:
  - filtri: testo, formato, anno, stagione, stato, tag, studio, ordinamento, "Pulisci"; generi a chip multipli; A-Z e "#";
  - "Risultati per X" col totale, griglia di card;
  - paginazione con numeri e precedente/successiva, tutto nei parametri URL.
- **Scheda/player** `/watch/<id>/<ep>`:
  - breadcrumb Home › Titolo › Episodio N;
  - sinistra: scheda col menu delle 4 liste;
  - centro: player con controlli propri (play/pausa, volume, tempo, ±10 s, salta 85 s, screenshot, impostazioni qualità/velocità/sottotitoli, PiP, schermo intero) e scorciatoie da tastiera (spazio/k, ←/→, ↑/↓, m, s, p, f); sotto, i toggle Auto play / Auto next / Auto skip (preferenze sincronizzate) e il selettore di sorgente (`?source=`: la sorgente scelta si prova per prima);
  - destra: lista episodi; oltre 100 episodi griglia a blocchi da 100 con selettore; ricerca per numero e toggle lista/griglia sempre presenti; corrente evidenziato, visti segnati;
  - sotto le 3 colonne: "Stagioni e correlati" in ordine cronologico con l'attuale evidenziato, poi i consigliati.
- **Notifiche**: campanella e pagina `/notifications` con "Segna tutte come lette"; rispettano l'opzione di ogni lista.
- SPEC aggiornata (§4.1, §5, §8, §10, §11, §12, §16). Fixture AniList registrate di nuovo (le query sono cambiate). Nessuna dipendenza nuova: i componenti shadcn aggiunti (tabs, menu, popover, tooltip, switch) usano il pacchetto `radix-ui` già presente.

### Approssimazioni per dati che AniList non ha
- **Top anime**: AniList non ha classifiche per periodo.
  - Oggi = trend giornaliero (`mediaTrends`) del giorno più recente disponibile nelle ultime 48 h;
  - Settimana = somma dei trend degli ultimi 7 giorni (le 100 righe più alte);
  - Sempre = i più popolari di sempre.
- **Hero**: "trending con episodi in uscita" = anime RELEASING ordinati per trending (8).
- **Totale della ricerca**: `pageInfo.total` di AniList è finto (sempre 5000). Si mostra "oltre N titoli" e i numeri di pagina fino alla successiva nota; il totale esatto compare all'ultima pagina.
- **Studio**: AniList non filtra i media per studio. Con uno studio si usa l'elenco dei suoi anime (ordinamento e pagine), gli altri filtri non valgono e la pagina lo dice.
- **Lettera A-Z/#**: AniList non filtra per iniziale. Si cerca solo nel catalogo locale (gli anime già visti dall'app, tabella `media`), insieme a testo, formato, stato, anno e stagione; generi, tag e studio non valgono e la pagina lo dice.
- **Lingua sub/audio**: AniList non ha il dato, quindi il filtro non c'è.
- **Titoli e miniature degli episodi**: i titoli vengono da `streamingEpisodes`, solo dove AniList li ha; altrimenti "Episodio N". Niente miniature: sono su host esterni non ammessi (SPEC §9).
- **Auto skip**: AniList non ha i tempi dell'opening. Si impara dal primo "Salta 85 s" premuto a mano su quell'anime (secondo salvato e sincronizzato); dopo, con Auto skip attivo, gli altri episodi saltano da soli gli 85 s da quel punto.
- **Episodi totali di una serie in corso** senza totale: "N+ (in corso)", con N = prossimo episodio − 1. Lo stesso numero lo usa il mock.
- **Stagioni e correlati**: si segue la catena prequel/sequel per al massimo 20 passi (un dettaglio AniList per stagione, in cache 24 h); si aggiungono film, special, OVA e gli altri anime collegati a una delle stagioni.
- **Activity e "episodi visti"**: contano solo gli episodi guardati dopo questo task, perché il progresso vecchio non ha la durata.

### Verificato (2026-12-15, Windows 10 x64, Node 24.14.1)
- `pnpm lint` ok; `pnpm typecheck` ok; `pnpm test` 19 file, 167 test ok (prima del task: 15 file, 137 test); `pnpm build` ok; `pnpm check:bundle` ok; `pnpm test:e2e` 12/12 ok.
- Nuovi unit test:
  - migrazione 0002;
  - 4 liste e "in pausa" da sync, backup e dispositivo vecchio;
  - notifiche per lista; visto all'80% e activity;
  - dati AniList della home, ricerca (totale aperto, studio, catalogo locale), "Stagioni e correlati";
  - cambio password, nick, Auto skip, sorgente scelta;
  - mock con N episodi; paginazione, countdown, link "Vedi tutti".
- Nuovi e2e (`e2e/task006.spec.ts`):
  - home: sezioni, posizioni e ordine misurati sulla pagina, "Vedi tutti", footer, nessun elemento community;
  - ricerca: tasto "/", filtri, chip, studio, lettera, paginazione nell'URL anche dopo un ricaricamento;
  - scheda One Piece: 3 colonne, oltre 1000 episodi a blocchi, ricerca del n. 1050, correlati;
  - profilo, campanella;
  - **immagine profilo**: raccolte tutte le richieste non-GET durante il caricamento, il salvataggio e i ricaricamenti; nessuna contiene i byte dell'immagine (né `data:image`, PNG, WebP o il nome del file) e nessuna è grande quanto l'immagine.
- Aggiornati `smoke.spec.ts` e `sync.spec.ts` sulla nuova UI. La sync ora verifica anche che nick e nuova password valgano sull'altro dispositivo: la vecchia password viene rifiutata, la nuova accettata.
- Ogni e2e controlla che il browser chiami solo localhost e che non ci siano violazioni CSP.
- **Dati reali**: le fixture sono state registrate eseguendo gli e2e contro AniList reale. Lì sono passati: gli smoke, ricerca e paginazione, scheda con molti episodi, campanella, e la home fino all'ultimo controllo (footer → Film). Quel controllo ha trovato un difetto vero, poi corretto: il form di ricerca non si aggiornava cambiando filtri da un link.

### Non verificato / dubbi aperti
- **Funzioni del player non provate da un e2e**: screenshot, PiP, schermo intero, scorciatoie, velocità e sottotitoli. L'e2e controlla solo che i pulsanti ci siano. Anche il comportamento di Auto play / Auto skip a video avviato non è in un e2e: è testato solo il salvataggio delle preferenze e del punto dell'opening.
- **Selettore di sorgente**: provato solo col mock, che ha una sola sorgente. Con i provider veri (basi vuote in `providers.ts`) non è provato.
- **"Continua a guardare" su almeno due righe**: dipende dal numero di titoli iniziati (griglia da 6, fino a 12). Nessun e2e con 7 o più titoli.
- **Età delle fixture**: le fixture AniList sono una foto del 2026-12-15. Dopo 7 giorni lo schedule in e2e mostra giorni vuoti: il test lo accetta e lo annota; `pnpm fixtures:record` le rinnova.
- **Durata delle registrazioni**: con tutte le sezioni nuove la registrazione delle fixture è lenta (circa 20 minuti a 30 richieste/min). In `playwright.config.ts` i timeout sono più lunghi solo in registrazione.
- **Login dopo un errore**: dopo un tentativo sbagliato il form si svuota (reset dei form di React 19). Comportamento già esistente, non toccato.
- **Modifica che non è mia**: nel working tree c'era già `data/.gitkeep` cancellato. Non l'ho toccato né incluso nei commit.
