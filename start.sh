#!/usr/bin/env sh
# Avvio di AniStream su macOS e Linux: ./start.sh
# Controlla Node, poi delega tutto a scripts/bootstrap.mjs (pnpm, dipendenze,
# .env, DB, build, avvio su http://localhost:3000 e apertura del browser).
set -eu
cd "$(dirname "$0")"

WANTED="$(tr -d ' \r\n' < .nvmrc)"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "Node.js non e' installato (serve Node $WANTED)."
  echo "Installalo da https://nodejs.org/ (versione $WANTED LTS) oppure con nvm:"
  echo "  nvm install $WANTED && nvm use $WANTED"
  echo "Poi rilancia ./start.sh"
  exit 1
fi

MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$MAJOR" != "$WANTED" ]; then
  echo ""
  echo "Versione di Node non adatta: trovata $(node -v), serve Node $WANTED."
  echo "Con nvm: nvm install $WANTED && nvm use $WANTED   (oppure: nvm use, legge .nvmrc)"
  echo "Con fnm: fnm install && fnm use"
  echo "Oppure installa Node $WANTED LTS da https://nodejs.org/ e riapri il terminale."
  exit 1
fi

exec node scripts/bootstrap.mjs "$@"
