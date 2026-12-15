# Avvio di AniStream su Windows (PowerShell): .\start.ps1
# Controlla Node, poi delega tutto a scripts\bootstrap.mjs (pnpm, dipendenze,
# .env, DB, build, avvio su http://localhost:3000 e apertura del browser).
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$wanted = (Get-Content -LiteralPath '.nvmrc' -Raw).Trim()
$node = Get-Command node -ErrorAction SilentlyContinue
if ($null -eq $node) {
    Write-Host ''
    Write-Host "Node.js non e' installato (serve Node $wanted)." -ForegroundColor Red
    Write-Host "Installalo da https://nodejs.org/ (versione $wanted LTS, installer per Windows)"
    Write-Host "oppure con nvm-windows: nvm install $wanted ; nvm use $wanted"
    Write-Host 'Poi chiudi e riapri il terminale e rilancia start.ps1 (o start.cmd).'
    exit 1
}

$major = (& node -p "process.versions.node.split('.')[0]").Trim()
if ($major -ne $wanted) {
    $found = (& node -v).Trim()
    Write-Host ''
    Write-Host "Versione di Node non adatta: trovata $found, serve Node $wanted." -ForegroundColor Red
    Write-Host "Con nvm-windows: nvm install $wanted ; nvm use $wanted"
    Write-Host "Oppure installa Node $wanted LTS da https://nodejs.org/ e riapri il terminale."
    exit 1
}

& node scripts/bootstrap.mjs @args
exit $LASTEXITCODE
