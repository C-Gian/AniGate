# AniStream

App web locale: catalogo, watchlist, progresso, notifiche e player HLS
interno. Gira solo su `http://localhost:3000`. Le regole complete stanno in
[docs/SPEC.md](docs/SPEC.md).

## Avvio (un comando)

Serve solo **Node.js 24** (https://nodejs.org/). Il resto lo fa lo script:
pnpm, dipendenze, `.env` con segreti casuali, DB, build e apertura del
browser.

| Sistema | Comando |
|---|---|
| Windows | doppio clic su `start.cmd` (oppure `.\start.ps1` da PowerShell) |
| macOS, Linux | `./start.sh` |
| Con pnpm già installato | `pnpm bootstrap` |

Gli avvii successivi sono rapidi: lo script reinstalla solo se il lockfile
cambia e rifà la build solo se cambiano i sorgenti. Un `.env` esistente non
viene mai modificato. `Ctrl+C` ferma il server.

Opzioni: `ANISTREAM_NO_BROWSER=1` (non apre il browser), `PORT=3001` (altra
porta), `node scripts/bootstrap.mjs --no-start` (prepara senza avviare).

Al primo accesso crea un account (Registrati). Gli account sono locali e
privati.

## Più PC in casa: account e sync

Con lo stesso account ritrovi watchlist, "continua a guardare", progresso,
cronologia, notifiche e preferenze su tutti i PC della stessa rete.

1. Sul PC dove hai l'account: **Impostazioni → Sincronizzazione → Mostra
   codice di associazione**.
2. Sul nuovo PC: avvia AniStream, nella pagina di accesso scegli **Associa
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

- **Windows**: la prima volta che AniStream si avvia, Windows Defender
  Firewall chiede se consentire a "Node.js JavaScript Runtime" di comunicare.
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

## Sviluppo

```
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check:bundle
pnpm test:e2e
```

`pnpm test:e2e` avvia due istanze (3100 e 3101) per provare la sync; usa
Edge (`PW_CHANNEL=chrome` per Chrome).
