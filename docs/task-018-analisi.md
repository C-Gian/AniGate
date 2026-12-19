# Task 018 · Prestazioni, stabilità e accessibilità

Misure del 19 dicembre 2026 su Windows, Node 24.14.1 e Edge. Rapporto e correzioni della revisione restano locali. I commit su main riguardano solo le anteprime.

## Risultati principali

- Il costo maggiore prima del primo fotogramma a cache vuota è la risposta del provider. Sul titolo provato servono circa 5 secondi per la prima risoluzione e circa 1 ms per quelle successive. Il cambio al timeout della SPEC limita il caso di mancata risposta. Non accelera una risposta valida da 5 secondi.
- Il numero di episodi era richiesto di nuovo ad AniList, fuori dalla coda, dopo aver già letto il dettaglio. Ora si usa il dato locale. La prima preparazione dei 28 episodi reali scende da 124 a 6 ms.
- La pagina completa della home può richiedere decine di secondi a cache vuota anche con un TTFB breve. Il tempo dipende dalle finestre dello schedule, dalle immagini, dall'avvio della cache e dalla coda condivisa di AniList. Gli aggiornamenti del catalogo sono più economici, ma il TTFB della home mock calda è aumentato. L'HTML della home include anche i nuovi controlli sulle card.
- Il salto sullo stream reale è peggiorato nella seconda serie. Il provider ha restituito playlist e segmenti diversi nelle misure dirette. La variabilità del server e i pochi campioni impediscono di attribuire il cambiamento a una singola modifica del player.

## Metodo

Confronto tra la build di produzione già presente prima delle modifiche e quella generata dallo smoke, entrambe avviate con Next su localhost. DB di misura distinti e account To:Tally fittizio come nello smoke. AniList e AniZip reali. Un solo provider configurato. Titolo Frieren, ID AniList 154587, episodio 1. Nessuna modifica all'account personale. Nessun test nuovo.

Per le pagine ho misurato dal processo Node il tempo fino agli header HTTP e quello fino al termine del corpo HTML. Ordine di apertura dopo il login in Edge — home, ricerca Frieren, dettaglio, watch. La home era già stata avviata dal login. La prima lettura di ogni URL può quindi trovare dati già in cache. Il valore caldo è la mediana delle tre letture successive. Le richieste ai servizi sono conteggiate tramite gli eventi Undici durante ciascuna risposta, incluse eventuali sovrapposizioni con il warm-up e i retry. Sono esclusi immagini, DNS e chiamate HLS del browser. I dati della colonna To:Tally descrivono il servizio di prova su localhost.

### Pagine

Tempi in ms. Le coppie indicano prima → dopo. La colonna chiamate riporta in ordine AniList / provider / To:Tally / AniZip per la prima lettura.

| Modalità e pagina | TTFB prima lettura | TTFB caldo | Fine HTML prima lettura | Chiamate |
|---|---:|---:|---:|---|
| Mock home | 142 → 150 | 100 → 129 | 7.913 → 45.329 | 4/0/0/0 → 6/0/0/0 |
| Mock ricerca | 27 → 37 | 32 → 30 | 5.989 → 3.714 | 3/0/0/0 → 2/0/0/0 |
| Mock dettaglio | 23 → 15 | 33 → 25 | 6.195 → 6.226 | 3/0/8/1 → 3/0/5/1 |
| Mock watch | 81 → 84 | 24 → 24 | 88 → 89 | 0/0/0/0 → 0/0/0/0 |
| Reale home | 168 → 141 | 150 → 88 | 39.951 → 24.301 | 6/0/0/0 → 6/0/0/0 |
| Reale ricerca | 21 → 23 | 25 → 27 | 5.764 → 6.030 | 5/0/0/0 → 3/0/0/0 |
| Reale dettaglio | 17 → 18 | 38 → 22 | 6.220 → 6.173 | 4/0/5/1 → 3/0/5/1 |
| Reale watch | 56 → 44 | 23 → 24 | 6.032 → 6.218 | 0/2/0/0 → 0/1/0/0 |

Con cache calda sono state osservate zero richieste ai quattro servizi, salvo il primo dei tre campioni caldi di home reale prima e home mock dopo (14 letture To:Tally), e ricerca reale dopo (5 letture To:Tally). La durata della sequenza può superare i TTL di 30 s. I tempi fino all'ultimo byte includono le sezioni in streaming.

### Riproduzione

Edge, finestra 1280 × 720, video silenziato. Mediana di tre aperture con resolve già caldo dopo la misura HTTP. Dal clic su Guarda alla callback del primo fotogramma con requestVideoFrameCallback. Per il salto ho spostato la posizione di 10 s sul mock e 95 s sul reale, aspettando il primo fotogramma alla posizione di arrivo. I campioni includono la ripresa della posizione precedente. I tempi di resolve ed ensureEpisodes provengono da una misura separata con DB isolato, dettaglio già caricato, prima chiamata e mediana delle quattro successive.

| Operazione in ms | Mock prima → dopo | Reale prima → dopo |
|---|---:|---:|
| Clic → primo fotogramma | 887 → 553 | 1.030 → 954 |
| Salto → fotogramma | 18 → 36 | 200 → 1.136 |
| Resolve freddo | 2,84 → 3,46 | 5.084,57 → 5.324,14 |
| Resolve caldo | 0,77 → 0,80 | 1,14 → 1,07 |
| ensureEpisodes freddo | 7,47 → 4,42 | 124,26 → 6,22 |
| ensureEpisodes caldo | 0,75 → 0,70 | 0,76 → 0,93 |

I tre salti reali hanno richiesto 1.433 / 200 / 179 ms prima e 2.225 / 1.136 / 240 ms dopo. Il primo fotogramma a resolve freddo richiede anche il tempo della richiesta al provider. Le durate isolate non vanno sommate come se fossero una misura unica.

**Rete lenta e interruzione.** Quarta apertura con DevTools, latenza 120 ms, download 2 Mbit/s, upload 1 Mbit/s. Mock, primo fotogramma 882 → 936 ms e salto 18 → 28 ms. Reale, primo fotogramma 1.638 → 1.618 ms e salto 1.613 → 1.674 ms. Dopo il salto ho disconnesso il browser per 3 s e ripristinato la rete. A 4,5 s dal ripristino il video avanzava in tutti e quattro i casi, con readyState 4. Sul reale è comparso bufferStalledError non fatale in entrambe le sessioni. Il mock può restare nel buffer per tutta la prova. Questo scenario non dimostra il recupero da una disconnessione lunga.

**Provider muto.** Un endpoint locale accettava la connessione senza inviare header. Il vero adapter generico ha restituito timeout in 45.763 → 24.452 ms, tre tentativi incluso il primo, jitter compreso.

### Proxy

Richieste GET dirette dal server e attraverso la route firmata, stessa variante per ogni coppia. Mediane dei tre trasferimenti dopo uno di riscaldamento per percorso. Tempi completi in ms, inclusi riscrittura e trasferimento. La banda è calcolata sui byte del segmento ricevuto divisi per la durata totale.

| Risorsa | Diretta | Proxy | Differenza | Mbit/s diretti / proxy |
|---|---:|---:|---:|---:|
| Mock playlist variante prima | 2,92 | 8,70 | +5,78 | — |
| Mock playlist variante dopo | 3,37 | 7,15 | +3,78 | — |
| Mock segmento prima | 5,35 | 7,41 | +2,06 | 407 / 294 |
| Mock segmento dopo | 5,10 | 6,39 | +1,29 | 427 / 341 |
| Reale playlist variante prima | 370,04 | 426,85 | +56,81 | — |
| Reale playlist variante dopo | 223,69 | 219,25 | −4,44 | — |
| Reale segmento prima | 151,05 | 187,09 | +36,04 | 141 / 114 |
| Reale segmento dopo | 142,03 | 100,32 | −41,71 | 46 / 65 |

Il segmento mock misura 272.412 byte. Quello reale è cambiato da 2.658.144 a 809.528 byte, la playlist da 70.709 a 84.186 byte. I tempi negativi per differenza riflettono variazioni di rete tra richieste successive. Solo sul mock i byte restano confrontabili tra le due serie.

## Correzioni locali

- **Episodi e catalogo.** Una richiesta in corso per titolo, inserimenti SQL a blocchi in transazione, niente rilettura iniziale di tutte le righe se il TTL è scaduto. Il flag unavailable durava un'ora e ora dura 24 ore come in SPEC §3. La scrittura di 94 schede già note, mediana di sei prove, passa da 30,0 a 3,3 ms nel profilo mock e da 18,6 a 3,9 ms nel reale. WAL era già attivo e il vincolo media/numero/provider copre la ricerca puntuale dell'episodio. La scansione per prefisso su kv_cache ora usa l'indice esistente della chiave primaria, verificato con EXPLAIN QUERY PLAN. La pulizia oraria resta invariata.
- **Sorgenti.** Timeout da 15 a 8 secondi per tentativo. Rimangono priorità, esclusione dei provider disabilitati e fallback in sequenza della SPEC. Un solo prefetch all'80%, con errore gestito. Il provider vincente viene aggiornato solo se cambia. Le firme locali non scadono. Non è stato verificato un TTL remoto garantito per tutti i server. Restano cache di un'ora, invalidazione e refresh su 403/410.
- **Proxy.** Il codice esistente legge un blocco alla volta su richiesta del consumatore, propaga l'annullamento, usa dispatcher condivisi e inoltra Range, Content-Range e Accept-Ranges. Le playlist vengono lette interamente per riscriverne righe e URI. Restano no-store. Segmenti con cache privata di un'ora e timeout header di 30 s. Ho richiesto identity ed evitato di inoltrare lunghezze compresse dopo decompressione. SRT e VTT riconoscibili dall'estensione usano i timeout per testo.
- **Player.** La risoluzione parte insieme a posizione e opening. Modalità a bassa latenza disabilitata per il VOD. Restano ABR automatico salvo preferenza, buffer avanti 60 s con massimo 180 s e indietro 90 s, retry interni e recupero del task 017. Gli intervalli del buffer si aggiornano agli eventi media e HLS. Il tick aggiorna il tempo senza riscrivere volume e velocità. Ho ridotto i salvataggi identici alla pausa, fine e uscita mantenendo il ritmo di 5 secondi.
- **Pagine e letture.** Profilo e notifiche dell'header arrivano in streaming. Le letture To:Tally simultanee con stesso utente e chiave condividono la promessa. L'invalidazione dopo una scrittura impedisce a una vecchia lettura di ripopolare la cache. La traduzione e la lettura extra-watchlist partono insieme. Le ultime risposte dello schedule futuro e degli episodi recenti ora hanno chiavi distinte, così un cambio di finestra non sostituisce le uscite future con quelle passate.

## Rifiniture e verifiche

- Il primo Tab rende visibile il link per saltare al contenuto. Invio porta il focus a main-content. Il margine di scorrimento limita le sovrapposizioni con l'header fisso.
- La ricerca mantiene visibile l'opzione attiva anche con poco spazio e collega gli attributi ARIA agli elementi presenti. Le scorciatoie globali rispettano menu e dialoghi. Il carousel resta fermo finché ha il focus, anche se il puntatore esce.
- In Edge ho verificato l'anteprima sulla ricerca, la scrittura Planned e la rimozione con conferma sul backend finto, il ritorno del focus con Esc e la riapertura con tastiera e touch usando una sola richiesta di anteprima. Nessuno scorrimento orizzontale della pagina di ricerca a 390, 1280, 1366, 1920 e 2560 px.
- Typecheck e 25 test unitari passati. Build di produzione eseguita dallo smoke, smoke superato e controllo bundle su 33 file senza domini vietati. Dopo la prima segnalazione del lint sul contesto React ho corretto il componente e ripetuto ESLint sul file interessato.

**Difformità preesistente mantenuta su indicazione di Gian.** In src/server/http.ts il resolver DoH può essere attivo quando configurato e buildHeaders invia Referer e Origin. La SPEC §§7, 9 e 16 ne rimanda l'attivazione. Queste impostazioni sono rimaste invariate.
