# AniGate

App web locale: catalogo, watchlist, progresso, notifiche e player HLS
interno. Gira solo su `http://localhost:3000`. Le regole complete stanno in
[docs/SPEC.md](docs/SPEC.md).

## Avvio (un comando)

**Requisiti: solo git** (oppure scarica lo ZIP della repo da GitHub con
"Code → Download ZIP" ed estrailo). Node.js non serve: se manca, o se non è
della serie 24, lo script scarica la versione esatta di `.node-version` da
nodejs.org, la verifica con l'elenco ufficiale `SHASUMS256.txt` e la mette
in `.runtime/node/`, solo per questa app (niente permessi di amministratore,
PATH di sistema intatto). Se hai già Node 24 usa quello. Il resto lo fa lo
script: pnpm, dipendenze, `.env` con segreti casuali, DB, build e apertura
del browser. Il primo avvio richiede internet e qualche minuto.

| Sistema | Comando |
|---|---|
| Windows | doppio clic su `start.cmd` (oppure `.\start.ps1` da PowerShell) |
| macOS, Linux | `./start.sh` (dallo ZIP, se non è eseguibile: `sh start.sh`) |
| Con Node 24 e pnpm già installati | `pnpm bootstrap` |

Su macOS e Linux lo script usa `curl` (o `wget`), `shasum`/`sha256sum` e
`tar` con supporto xz, presenti di norma. Linux con musl (Alpine) e i sistemi
a 32 bit non hanno una build ufficiale di Node: lì va installato Node 24 a
mano.

Gli avvii successivi sono rapidi: Node non si riscarica, lo script
reinstalla solo se il lockfile cambia e rifà la build solo se cambiano i
sorgenti. Per togliere il Node portabile basta cancellare `.runtime/`. Un `.env` esistente non
viene mai modificato. `Ctrl+C` ferma il server.

Opzioni: `ANIGATE_NO_BROWSER=1` (non apre il browser), `PORT=3001` (altra
porta), `--no-start` dopo lo script (prepara senza avviare),
`ANIGATE_NODE_MIRROR=<url>` (scarica Node da un mirror di
`nodejs.org/dist`; il file viene comunque verificato con lo
`SHASUMS256.txt` del mirror).

## Accesso: account To:Tally

Si entra con email e password dell'account **To:Tally** (l'app mobile):
watchlist, episodi visti, posizioni, impostazioni, profilo e notifiche
stanno lì, quindi li ritrovi su ogni PC entrando con lo stesso account.
L'account si crea dall'app To:Tally (qui non c'è registrazione). Solo il
server di AniGate parla con To:Tally (in HTTPS); il browser parla solo con
localhost. Niente più sync tra PC, porte aperte o firewall da configurare.

Se To:Tally non risponde le pagine mostrano gli ultimi dati letti (con
l'avviso "To:Tally non raggiungibile, dati di HH:MM") e le modifiche partono
appena torna raggiungibile.

**Impostazioni → To:Tally → Controlla traduzione** mostra come ogni titolo
della watchlist corrisponde a stagioni ed episodi su To:Tally.

### Aggiornare dal nome di prima (task 010)

L'app ora si chiama AniGate. Basta aggiornare e riavviare come sempre
(`git pull`, poi `start.cmd`): DB, chiavi del `.env` e immagine profilo
passano al nome nuovo da soli, una volta. Si rientra una volta per browser
(il cookie di sessione ha cambiato nome).

## Sviluppo

```
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check:bundle
pnpm test:e2e
```

`pnpm test` esegue i soli test unit essenziali (retry/backoff, ensureEpisodes,
riscrittura m3u8, firma del proxy, cache con scadenza, abbinamento per data
AniList ↔ TMDB). `pnpm test:e2e` è un
solo smoke sulla build di produzione (porta 3100, provider mock, AniList
reale lato server: serve la rete; login sul finto To:Tally in memoria): home, ricerca, scheda, player che parte e
nessuna richiesta del browser fuori da localhost. Usa Edge
(`PW_CHANNEL=chrome` per Chrome).
