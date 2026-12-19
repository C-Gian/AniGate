# Task 016: episodi non usciti, riga sotto il player, visto automatico, Watching automatico, layout uguale al fisso

Si lavora direttamente su `main` (il collegamento To:Tally è unito e ufficiale).
Requisiti SPEC e AGENTS validi alla lettera; contratto in `docs/contratto_totally.md`.
Niente nuove dipendenze. Il browser parla solo con localhost.

## REGOLA 0: main
1. `git status`: modifiche non committate = di Gian, **fermati e chiedi** (tranne
   `task/current_task.md`, che è questo file: lascialo com'è).
2. `git switch main`, `git pull --ff-only`. Niente branch.
3. Un commit per punto, solo file tuoi (`git add <file>`, mai `git add .`/`-A`); SPEC
   (§10, §20) allineata in un commit a parte. Alla fine `git push`.

## REGOLA 1
**Non toccare** l'adapter mock, `/api/mock/*`, provider e `src/config/providers.ts`,
adapter, proxy, `.env`. Le correzioni vanno nel codice di AniGate che usa i dati, non nel
mock. Niente refactor fuori dai punti.

---

## 1. Mai mostrare episodi non ancora usciti
Esempio: "The Exiled Heavy Knight Knows How to Game the System", episodio 26 in uscita il
24/12: oggi compare già nella lista episodi.
- Per un anime in corso (`status = RELEASING`) con prossimo episodio noto (`nextEpisode`
  / `airingAt` di AniList): gli episodi usciti sono quelli con numero **minore** del
  prossimo episodio. Quelli da lì in su non si mostrano (lista episodi della pagina watch,
  scheda anime, conteggi, Continue watching, pulsante "Next" del punto 3).
- `NOT_YET_RELEASED`: nessun episodio guardabile.
- Applica il filtro dove AniGate costruisce la lista episodi (dopo `ensureEpisodes`), non
  nel mock né negli adapter.
- Un URL diretto a un episodio non uscito (`/watch/<id>/<n>`) mostra un avviso
  "L'episodio n esce il <data> alle <ora>" invece del player.

## 2. "Next episode" leggibile
Oggi sotto il player: `Next episode: 24/12/2026 - 16:26`, tutto con lo stesso stile.
Nuovo formato: **etichetta** con stile secondario (testo attenuato, più piccolo),
**valore** in evidenza (peso maggiore, colore pieno), per esempio:
`Prossimo episodio` · **Episodio 26 — 24/12/2026 16:26**
(EN: `Next episode` · **Episode 26 — 24/12/2026 16:26**). Numero dal `nextEpisode` di
AniList, data e ora locali del PC nel formato già usato dal sito. Se l'uscita è entro 24
ore puoi aggiungere "tra N ore" accanto, sempre con stile secondario.

## 3. Pulsanti Episodio precedente / successivo
Nella riga sotto il player (dove ci sono le opzioni Auto play, Auto next, Auto skip e
"Next episode"): due pulsanti **"‹ Precedente"** e **"Successivo ›"** che portano
all'episodio n−1 e n+1. Disattivati (non nascosti) quando non c'è un episodio prima o
quando il successivo non è ancora uscito (punto 1). Stile coerente con gli altri
controlli, target di almeno 40 px.

## 4. Episodio visto in automatico
Un episodio diventa visto (posizione con `watchedAtUtc` + `PUT episodes/watched` su
To:Tally, come oggi) quando succede **una** di queste cose:
- la posizione supera la soglia di visione (`WATCHED_FRACTION`, oggi 0.75: **non
  cambiarla**, la decide Gian e si cambia in quella costante);
- premi **"Successivo ›"** (punto 3) o parte l'episodio successivo con Auto next: l'episodio
  che stavi guardando viene segnato visto anche se non ha raggiunto la soglia.
"Precedente" e la scelta di un episodio dalla lista **non** segnano nulla. Un episodio già
visto non si riscrive. Il controllo "Visto / Non visto" resta per correggere a mano.

## 5. Watching in automatico quando inizi a guardare
Quando un episodio entra in Continue watching (soglia del task 015: 60 s di riproduzione
reale o posizione oltre i 3 minuti, oppure visto) e il titolo non è in **Watching**:
- non in lista, **Planned**, **On hold** o **Dropped** → diventa **Watching** (stessa
  scrittura del menu "Aggiungi alla lista": libreria To:Tally, o extra-watchlist per i
  titoli non collegati);
- **Completed** → non si tocca (è un rewatch: cambiare stato toglierebbe spunte su
  To:Tally).
Una volta sola per episodio/sessione, senza messaggi se va bene; aggiorna il menu della
lista nella pagina. Log di una riga come le altre scritture.

## 6. Layout uguale al fisso anche sul portatile
Gian vuole sul portatile **lo stesso identico layout** del PC fisso (2560x1440), non un
layout diverso: oggi sul portatile la pagina watch mette il player sopra e gli episodi
sotto.
- Pagina watch: la disposizione a colonne del fisso (player con la lista episodi a lato,
  e le altre colonne come sul fisso) resta tale **fino a 900 px di larghezza CSS**. Sotto
  i 900 px (telefono, tablet in verticale) si passa al layout impilato di oggi.
- Le colonne si restringono in proporzione (larghezze in `fr`/percentuali/`minmax`, testi
  e spaziature dai token del tema), senza overflow orizzontale e senza tagliare il
  player.
- Stessa regola per la scheda anime (3 colonne del task 012) e per gli altri layout a
  colonne del sito che oggi cambiano prima dei 900 px.
- Il punto di rottura sta in un punto solo (token/variabile di layout).
- Per controllare: screenshot temporanei con Playwright a 2560x1440, 1920x1080, 1366x768,
  1280x720 e 390x844 di pagina watch e scheda; non salvarli nel repo e non farne test.

## Test (al minimo)
Nessun test nuovo. Aggiorna solo quelli esistenti che si rompono. Alla fine una volta:
lint, typecheck, test, build, e2e smoke.

## Esito
Cosa hai fatto punto per punto, file toccati, dubbi, e i comandi PowerShell (uno per riga)
per provare: lista episodi di un anime in corso; riga sotto il player con Prossimo
episodio e Precedente/Successivo; "Successivo" che segna visto e la spunta nell'app; un
titolo Planned che diventa Watching dopo un minuto di visione; pagina watch sul
portatile con lo stesso layout del fisso.
