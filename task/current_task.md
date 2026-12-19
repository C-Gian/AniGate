# Task 019: icone di stato sulle card, player (±10 s, spazio, Prev/Next nel player) e blocco della riproduzione

Si lavora direttamente su `main`. Requisiti SPEC e AGENTS validi alla lettera; contratto
To:Tally in `docs/contratto_totally.md`. Niente nuove dipendenze senza chiedere. Il
browser parla solo con localhost. Fai i punti nell'ordine; **il punto 5 è il più
importante di tutto il task**: non chiuderlo con una correzione "a tentativi".

## 1. Icona di stato al posto del "+" (ovunque)
Oggi l'angolo in alto a destra delle card mostra sempre "+" (anche quando il titolo è in
lista cambia solo il colore del pallino). Deve funzionare come in To:Tally, dove ogni stato
ha la sua icona (`library_status_selector.dart`):

| Stato | Icona To:Tally | Equivalente lucide |
|---|---|---|
| Non in lista | — | `Plus` |
| Planned | `schedule_outlined` | `Clock` |
| Watching | `play_arrow_outlined` | `Play` |
| Completed | `check` | `Check` |
| On hold | `pause` | `Pause` |
| Dropped | `close` | `X` |

- **Una sola mappa** stato → icona (insieme a etichette e colori già esistenti, es. in
  `src/lib/watchlist-states.ts`), usata da **tutti** i punti dove oggi c'è il meccanismo
  "+": card con anteprima (`PreviewCard`), riquadri di **stagioni e correlati**
  (`RelatedMedia`), righe/griglie della home, ricerca, schedule, top anime, menu
  "Aggiungi alla lista" (`AddToListMenu`, comprese le varianti `hero`/compatte che oggi
  mostrano `Check`), i 5 pulsanti di stato del pannello di anteprima, pagina dettaglio e
  pagina watch. Colori di stato: quelli che AniGate usa già (`stateColors`).
- "+" **solo** se il titolo non è in nessuna lista (né libreria To:Tally né
  extra-watchlist). Se è in lista l'icona di stato è **sempre visibile** (non solo al
  passaggio del mouse) e il suo `title`/`aria-label` dice lo stato.
- Dopo una scrittura (pannello, menu, dettaglio, Watching automatico del task 016, visto
  al 75% che porta a Completed) l'icona si aggiorna **subito** in tutte le card della
  pagina con quel titolo, senza ricaricare.

### Dato: lo stato deve essere noto **prima** del passaggio del mouse
Oggi la card conosce lo stato solo dopo aver aperto l'anteprima (lo store viene riempito
da `store.load(id)`), per questo è sempre "+". Serve uno stato per molte card insieme,
**senza** tornare agli errori del task 014 (mai calcolare tutto per voce, mai bloccare la
pagina):
- un **indice degli stati** per utente lato server: `anilistId → stato`, costruito da
  extra-watchlist + voci anime della libreria To:Tally (lette a pagine con il cursore,
  `pageSize=50`, solo i campi che servono) unite alle traduzioni **già in cache**
  (`cachedReverse(externalId)` e le traduzioni dirette anilistId → externalId). In
  cache con aggiornamento in background (stale-while-revalidate, TTL breve, es. 5 min);
  dopo una scrittura si aggiorna **solo quella voce** nell'indice, senza rileggere tutto;
- le traduzioni inverse che mancano si accodano sulla coda "lazy" esistente (bassa
  priorità), mai nel percorso della pagina;
- una sola server action/rotta locale che riceve gli `anilistId` visibili (in blocchi) e
  restituisce gli stati **dalla sola cache/indice**, zero chiamate esterne nel percorso
  caldo; dove le card sono renderizzate lato server si può passare lo stato già nel
  render. Il risultato riempie lo **stesso store** delle anteprime, così card, pannello,
  menu e dettaglio non sono mai in disaccordo;
- se lo stato di un titolo non è ancora noto (traduzione inversa non ancora fatta) si
  mostra "+"; quando l'anteprima o il dettaglio lo leggono con `getTitleState`,
  l'indice e tutte le card si correggono.
- Misura e riporta nell'Esito: chiamate To:Tally all'apertura della home a cache fredda e
  calda, e tempo della server action degli stati.

## 2. Salti di nuovo a ±10 secondi, affidabili anche se premuti di fila
- `SEEK_STEP = 10` (pulsanti con "10", frecce sinistra/destra, j/l); stessa costante
  ovunque, testi IT/EN aggiornati.
- Bug: con i salti ripetuti a volte il video "resta sul posto" invece di tornare indietro.
  Trova la causa vera (indizi da verificare: `seekBy` parte da `video.currentTime`
  mentre un salto precedente è ancora in corso; la timeline `<input type=range>` che,
  col focus, riceve anche lei le frecce o riscrive `currentTime` con un valore vecchio al
  re-render; il salto automatico dell'opening; il recupero HLS che rimette una posizione
  vecchia; re-render pesanti a ogni `timeupdate`). Correzione attesa: un **obiettivo di
  salto in sospeso** (ref) che si accumula a ogni pressione (`target = (inSospeso ??
  currentTime) ± 10`) e si azzera al `seeked`; un solo punto del codice che scrive
  `currentTime` per i salti; la timeline mostra subito l'obiettivo. Dieci pressioni
  rapide di "−10" devono portare esattamente 100 s indietro (verificalo nel browser, mock
  e servizio reale se configurato).
- Niente ritardi o blocchi sui tasti: ogni pressione conta.

## 3. Barra spaziatrice: SEMPRE play/pausa
Oggi, se il focus è su un pulsante del player (es. dopo aver cliccato "schermo intero"),
lo spazio attiva quel pulsante invece di play/pausa: il gestore in `Player.tsx` esce
apposta con `if (e.key === " " && e.target instanceof HTMLButtonElement) return;`.
- Sulla pagina watch lo spazio fa **sempre e solo** play/pausa, con o senza schermo intero,
  qualunque elemento del player abbia il focus. Uniche eccezioni: si sta scrivendo in un
  campo di testo, oppure è aperto un menu/dialog del player (lì lo spazio sceglie la voce,
  come oggi).
- Attenzione: i pulsanti si attivano con lo spazio al **keyup**, quindi va bloccato sia il
  `keydown` (fase di capture) sia il `keyup` dello spazio; e un solo toggle per pressione
  (niente doppio play/pausa, niente ripetizione tenendo premuto).
- Dopo un clic **col mouse** su un pulsante del player il focus non deve restare lì in modo
  che lo spazio lo riattivi (il focus visibile da tastiera, quello del task 017, resta).
- Stessa regola per `k`; le altre scorciatoie restano come sono.

## 4. Precedente/Successivo di nuovo **dentro** il player, senza perdere lo schermo intero
Gian ci ha ripensato rispetto al task 016/017: Precedente e Successivo tornano **nei
controlli del player** (accanto a play/volume, a sinistra; icone `SkipBack`/`SkipForward`
con tooltip "Ep. N"), visibili anche a schermo intero; disattivati se non c'è un episodio
precedente/successivo (o se il successivo non è ancora uscito, task 016). Nella barra
sotto il player restano Auto play, Auto next, Auto skip e "Prossimo episodio"; da lì
Precedente/Successivo si tolgono.

Comportamento richiesto, per una visione "senza interruzioni":
- a schermo intero, Successivo (pulsante, Auto next a fine episodio, o lo stesso flusso
  con il pulsante del task 016) passa all'episodio dopo **restando a schermo intero**:
  niente uscita e rientro, niente pagina che si ricarica da capo;
- valgono le regole già esistenti: salvataggio/flush della posizione, episodio marcato
  visto premendo Successivo (task 016), Watching automatico, notifiche;
- l'URL diventa `/watch/<id>/<n+1>`, la lista episodi, la riga "Stai guardando
  l'episodio N", i server e le info si aggiornano; Indietro del browser torna
  all'episodio prima.

Vincolo tecnico da rispettare: oggi `router.push(nextHref)` smonta l'elemento a schermo
intero, e `PlayerArea` esce perfino dallo schermo intero di proposito. Il browser non
permette di rientrare in schermo intero senza un gesto dell'utente, quindi "riprovare
`requestFullscreen()` dopo la navigazione" **non** è una soluzione accettabile.
L'elemento che va a schermo intero deve **sopravvivere** al cambio episodio: per
esempio contenitore del player in un `layout.tsx` di `/watch/[anilistId]` (che Next non
rismonta cambiando solo `[episode]`) oppure cambio episodio sul client nello stesso
`Player` (nuova sorgente via server action + aggiornamento dell'URL). Scegli e spiega
nell'Esito; Codex verifica nel browser: schermo intero → Successivo → episodio nuovo che
parte a schermo intero, e lo stesso con Auto next a fine episodio.

## Test (al minimo)

## Esito
Cosa hai fatto punto per punto, file toccati, dubbi;