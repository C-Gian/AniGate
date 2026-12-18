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

Al primo accesso crea un account (Registrati). Gli account sono locali e
privati.

## Più PC in casa: account e sync

Con lo stesso account ritrovi watchlist, "continua a guardare", progresso,
cronologia, notifiche e preferenze su tutti i PC della stessa rete.

1. Sul PC dove hai l'account: **Impostazioni → Sincronizzazione → Mostra
   codice di associazione**.
2. Sul nuovo PC: avvia AniGate, nella pagina di accesso scegli **Associa
   questo dispositivo** (oppure Impostazioni, se hai già un account), scegli
   il PC trovato in rete o scrivi il suo IP (es. `192.168.1.20`), inserisci
   il codice.
3. Entra con lo stesso account. Da lì la sync è automatica (all'avvio, al
   login, ogni 30 s e subito dopo ogni modifica). Offline funziona tutto:
   le modifiche partono quando l'altro PC torna raggiungibile.

Solo il **servizio di sync** parla con la rete locale: porta `3210`
(`SYNC_PORT`), solo le API di sync, solo indirizzi privati, richieste
firmate e cifrate. L'app web resta su localhost.

### Firewall

- **Windows**: la prima volta che AniGate si avvia, Windows Defender
  Firewall chiede se consentire a "Node.js JavaScript Runtime" di comunicare
  (con il Node portabile il programma è `.runtime\node\node.exe`).
  Spunta **Reti private** (non serve "Reti pubbliche") e conferma. Windows
  può chiedere la password di un amministratore. Se hai chiuso la finestra
  senza consentire: Pannello di controllo → Windows Defender Firewall →
  Consenti app → Node.js → Privata. La rete di casa deve essere impostata
  come **privata** in Windows (Impostazioni → Rete e Internet → proprietà
  della connessione → Rete privata).
- **macOS**: alla prima apertura della porta macOS chiede se consentire a
  `node` di accettare connessioni in entrata: scegli Consenti.
- **Linux**: se usi un firewall (ufw, firewalld), apri la porta 3210/tcp
  solo per la rete locale, es. `sudo ufw allow from 192.168.0.0/16 to any port 3210 proto tcp`.
- La scoperta automatica usa mDNS (UDP 5353). Se non trova l'altro PC,
  scrivi l'IP a mano: funziona lo stesso.

Senza il permesso del firewall l'app funziona normalmente, ma gli altri PC
non riescono a raggiungere questo.

### Backup

Impostazioni → Backup → **Esporta JSON** / **Importa**. Il file contiene i
dati dell'account (niente password né chiavi di sync).

### Aggiornare dal nome di prima (task 010)

L'app ora si chiama AniGate. Basta aggiornare e riavviare come sempre
(`git pull`, poi `start.cmd`): DB, chiavi del `.env` e immagine profilo
passano al nome nuovo da soli, una volta. Si rientra una volta per browser
(il cookie di sessione ha cambiato nome). Un PC già aggiornato e uno non
ancora aggiornato continuano a sincronizzarsi; i backup esportati prima si
importano ancora.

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
riscrittura m3u8, firma del proxy, cache con scadenza). `pnpm test:e2e` è un
solo smoke sulla build di produzione (porta 3100, provider mock, AniList
reale lato server: serve la rete): home, ricerca, scheda, player che parte e
nessuna richiesta del browser fuori da localhost. Usa Edge
(`PW_CHANNEL=chrome` per Chrome).
