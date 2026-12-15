#!/usr/bin/env sh
# Avvio di AniStream su macOS e Linux: ./start.sh   (oppure: sh start.sh)
# 1. Trova Node: quello di sistema se e' della serie giusta (.nvmrc), altrimenti
#    quello portabile in .runtime/node; se manca, scarica da nodejs.org la
#    versione esatta di .node-version, la verifica con SHASUMS256.txt e la
#    estrae in .runtime/node (niente sudo, PATH di sistema intatto: il PATH
#    cambia solo per questo processo).
# 2. Delega il resto a scripts/bootstrap.mjs (pnpm, dipendenze, .env, DB,
#    build, avvio su http://localhost:3000 e apertura del browser).
set -eu
cd "$(dirname "$0")"
ROOT="$(pwd)"

# Git Bash / MSYS / Cygwin su Windows: serve lo zip di Windows, ci pensa start.ps1.
case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*)
    exec powershell.exe -NoProfile -ExecutionPolicy Bypass -File start.ps1 "$@"
    ;;
esac

WANTED="$(tr -d ' \r\n' < .nvmrc)"
EXACT="$(tr -d ' \r\n' < .node-version)"
EXACT="${EXACT#v}"
RUNTIME_DIR="$ROOT/.runtime"
NODE_HOME="$RUNTIME_DIR/node"
NODE_BIN="$NODE_HOME/bin/node"
MIRROR="${ANISTREAM_NODE_MIRROR:-https://nodejs.org/dist}"
MIRROR="${MIRROR%/}"
MIN_FREE_KB=307200
TMP_DIR=""

step() { printf '» %s\n' "$1"; }
info() { printf '  %s\n' "$1"; }
cleanup() { if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then rm -rf "$TMP_DIR"; fi; }
die() {
  cleanup
  printf '\n✖ %s\n' "$1" >&2
  shift
  for line in "$@"; do printf '  %s\n' "$line" >&2; done
  exit 1
}
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

node_version() { "$1" -v 2>/dev/null || true; }

system_node_ok() {
  if ! command -v node >/dev/null 2>&1; then
    info "Node di sistema: non trovato."
    return 1
  fi
  v="$(node_version node)"
  major="$(printf '%s' "$v" | sed 's/^v//' | cut -d. -f1)"
  if [ "$major" = "$WANTED" ]; then
    info "Node di sistema $v (serie $WANTED richiesta) ✓"
    return 0
  fi
  info "Node di sistema ${v:-?}: serve la serie $WANTED, uso quello portabile dell'app."
  return 1
}

detect_platform() {
  case "$(uname -s)" in
    Darwin) OS=darwin ;;
    Linux) OS=linux ;;
    *) die "Sistema non supportato: $(uname -s)." \
      "Il download automatico di Node c'e' per Windows, macOS e Linux." \
      "Installa Node $WANTED a mano da https://nodejs.org/ e rilancia ./start.sh" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) ARCH=x64 ;;
    arm64 | aarch64) ARCH=arm64 ;;
    *) die "Architettura non supportata: $(uname -m)." \
      "Node $WANTED ufficiale esiste solo per x64 e arm64 (64 bit)." \
      "Installa Node $WANTED a mano (es. dal gestore pacchetti) e rilancia ./start.sh" ;;
  esac
  # Terminale sotto Rosetta su un Mac Apple Silicon: meglio il Node nativo.
  if [ "$OS" = darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then
    ARCH=arm64
  fi
  if [ "$OS" = linux ]; then
    if [ -f /etc/alpine-release ] || (ldd --version 2>&1 | grep -qi musl); then
      die "Linux con musl (es. Alpine): nodejs.org non ha una build ufficiale." \
        "Installa Node $WANTED con il gestore pacchetti (es. apk add nodejs-current npm)" \
        "e rilancia ./start.sh"
    fi
  fi
}

check_tools() {
  if command -v curl >/dev/null 2>&1; then
    DOWNLOADER=curl
  elif command -v wget >/dev/null 2>&1; then
    DOWNLOADER=wget
  else
    die "Per scaricare Node serve curl oppure wget, e non ci sono." \
      "Installane uno (es. sudo apt install curl) oppure installa Node $WANTED da https://nodejs.org/"
  fi
  if command -v sha256sum >/dev/null 2>&1; then
    HASHER="sha256sum"
  elif command -v shasum >/dev/null 2>&1; then
    HASHER="shasum -a 256"
  else
    die "Per verificare il file di Node serve sha256sum oppure shasum, e non ci sono." \
      "Installa coreutils (Linux) oppure installa Node $WANTED da https://nodejs.org/"
  fi
  if ! command -v tar >/dev/null 2>&1; then
    die "Per estrarre Node serve tar, e non c'e'." "Installalo (es. sudo apt install tar xz-utils) e rilancia ./start.sh"
  fi
}

check_disk() {
  free_kb="$(df -Pk "$ROOT" 2>/dev/null | awk 'NR==2 {print $4}')" || free_kb=""
  case "$free_kb" in
    '' | *[!0-9]*) return 0 ;;
  esac
  if [ "$free_kb" -lt "$MIN_FREE_KB" ]; then
    die "Spazio su disco insufficiente ($((free_kb / 1024)) MB liberi)." \
      "Per scaricare ed estrarre Node servono circa $((MIN_FREE_KB / 1024)) MB liberi," \
      "piu' lo spazio per le dipendenze e la build (circa 1 GB in tutto)." \
      "Libera spazio e rilancia ./start.sh"
  fi
}

download() {
  url="$1"
  dest="$2"
  what="$3"
  if [ "$DOWNLOADER" = curl ]; then
    if curl -fsSL --connect-timeout 20 --max-time 900 --retry 2 -o "$dest" "$url" 2>"$TMP_DIR/err.txt"; then return 0; fi
  else
    if wget -q -T 20 -t 3 -O "$dest" "$url" 2>"$TMP_DIR/err.txt"; then return 0; fi
  fi
  detail="$(tr '\n' ' ' < "$TMP_DIR/err.txt")"
  if ! check_disk_quiet; then
    die "Spazio su disco esaurito durante il download di $what." "Libera spazio (circa 1 GB) e rilancia ./start.sh"
  fi
  die "Download di $what non riuscito." \
    "Indirizzo: $url" \
    "Dettaglio: ${detail:-nessuna risposta}" \
    "Serve internet solo la prima volta (per scaricare Node e le dipendenze)." \
    "Controlla la connessione (o proxy/firewall) e rilancia ./start.sh"
}

check_disk_quiet() {
  free_kb="$(df -Pk "$ROOT" 2>/dev/null | awk 'NR==2 {print $4}')" || return 0
  case "$free_kb" in '' | *[!0-9]*) return 0 ;; esac
  [ "$free_kb" -ge 10240 ]
}

install_portable_node() {
  detect_platform
  check_tools
  file="node-v$EXACT-$OS-$ARCH.tar.xz"
  base="$MIRROR/v$EXACT"
  step "Scarico Node $EXACT portabile ($file)"
  info "da $base/ (circa 30 MB, una volta sola; nessun permesso di amministratore)"
  check_disk

  mkdir -p "$RUNTIME_DIR"
  TMP_DIR="$RUNTIME_DIR/download-$$"
  rm -rf "$TMP_DIR"
  mkdir -p "$TMP_DIR"
  download "$base/SHASUMS256.txt" "$TMP_DIR/SHASUMS256.txt" SHASUMS256.txt
  download "$base/$file" "$TMP_DIR/$file" "$file"
  info "scaricato ✓"

  step "Verifico il file con SHASUMS256.txt ufficiale (SHA-256)"
  expected="$(awk -v f="$file" '$2 == f {print tolower($1)}' "$TMP_DIR/SHASUMS256.txt" | head -n 1)"
  if [ -z "$expected" ]; then
    die "SHASUMS256.txt non contiene $file." \
      "Non posso verificare il file scaricato, quindi non lo uso." \
      "Riprova piu' tardi; se continua, installa Node a mano da https://nodejs.org/"
  fi
  actual="$($HASHER "$TMP_DIR/$file" | awk '{print tolower($1)}')"
  if [ "$actual" != "$expected" ]; then
    die "Controllo del file NON riuscito: il file scaricato non e' quello ufficiale." \
      "Atteso:  $expected" \
      "Trovato: $actual" \
      "Il file e' stato cancellato e non e' stato usato. Causa probabile: download" \
      "interrotto o modificato da un proxy. Rilancia ./start.sh; se si ripete," \
      "installa Node a mano da https://nodejs.org/"
  fi
  info "SHA-256 corrisponde ✓"

  step "Estraggo Node in .runtime/node"
  mkdir -p "$TMP_DIR/x"
  if ! tar -xJf "$TMP_DIR/$file" -C "$TMP_DIR/x" 2>"$TMP_DIR/err.txt"; then
    detail="$(tr '\n' ' ' < "$TMP_DIR/err.txt")"
    if ! check_disk_quiet; then
      die "Spazio su disco esaurito durante l'estrazione di Node." "Libera spazio (circa 1 GB) e rilancia ./start.sh"
    fi
    die "Estrazione di Node non riuscita." \
      "Dettaglio: $detail" \
      "Se manca il supporto xz installalo (es. sudo apt install xz-utils), poi rilancia ./start.sh"
  fi
  inner="$TMP_DIR/x/node-v$EXACT-$OS-$ARCH"
  if [ ! -f "$inner/bin/node" ]; then
    die "Archivio di Node inatteso: bin/node non trovato." "Rilancia ./start.sh; se si ripete, installa Node a mano da https://nodejs.org/"
  fi
  rm -rf "$NODE_HOME"
  mv "$inner" "$NODE_HOME"
  cleanup
  TMP_DIR=""

  v="$(node_version "$NODE_BIN")"
  if [ "$v" != "v$EXACT" ]; then
    die "Il Node estratto non parte (risposta: ${v:-nessuna})." "Cancella la cartella .runtime e rilancia ./start.sh"
  fi
  info "Node $v pronto in .runtime/node ✓"
}

step "Cerco Node $WANTED"
if ! system_node_ok; then
  if [ -f "$NODE_BIN" ] && [ "$(node_version "$NODE_BIN")" = "v$EXACT" ]; then
    info "Node portabile v$EXACT gia' presente in .runtime/node ✓"
  else
    if [ -d "$NODE_HOME" ]; then
      info "Node in .runtime/node non e' la versione $EXACT: lo sostituisco."
    fi
    install_portable_node
  fi
  # PATH valido solo per questo processo e per i suoi figli (pnpm, next).
  PATH="$NODE_HOME/bin:$PATH"
  export PATH
fi

trap - EXIT INT TERM
exec node scripts/bootstrap.mjs "$@"
