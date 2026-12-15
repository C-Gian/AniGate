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
(da compilare, includendo le approssimazioni fatte per mancanza di dati AniList)
