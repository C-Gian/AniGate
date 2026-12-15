# Avvio di AniStream su Windows (PowerShell): .\start.ps1  (start.cmd lo lancia)
# 1. Trova Node: quello di sistema se e' della serie giusta (.nvmrc), altrimenti
#    quello portabile in .runtime\node; se manca, scarica da nodejs.org la
#    versione esatta di .node-version, la verifica con SHASUMS256.txt e la
#    estrae in .runtime\node (niente permessi di amministratore, PATH di
#    sistema intatto: il PATH cambia solo per questo processo).
# 2. Delega il resto a scripts\bootstrap.mjs (pnpm, dipendenze, .env, DB,
#    build, avvio su http://localhost:3000 e apertura del browser).
# File solo ASCII: Windows PowerShell 5.1 legge gli script senza BOM come ANSI.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Output in UTF-8 anche quando e' rediretto su file (simboli e accenti di bootstrap).
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
Set-Location -LiteralPath $PSScriptRoot
$scriptArgs = $args

$Bullet = [char]0x00BB
$Check = [char]0x2713
$Wanted = (Get-Content -LiteralPath '.nvmrc' -Raw).Trim()
$Exact = (Get-Content -LiteralPath '.node-version' -Raw).Trim().TrimStart('v')
$RuntimeDir = Join-Path $PSScriptRoot '.runtime'
$NodeHome = Join-Path $RuntimeDir 'node'
$NodeExe = Join-Path $NodeHome 'node.exe'
$Mirror = 'https://nodejs.org/dist'
if ($env:ANISTREAM_NODE_MIRROR) { $Mirror = $env:ANISTREAM_NODE_MIRROR.TrimEnd('/') }
$MinFreeBytes = 300MB
$script:TempDir = $null

function Write-Step([string]$text) { Write-Host "$Bullet $text" }
function Write-Info([string]$text) { Write-Host "  $text" }

function Stop-Start([string]$title, [string[]]$lines) {
    if ($script:TempDir -and (Test-Path -LiteralPath $script:TempDir)) {
        Remove-Item -LiteralPath $script:TempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-Host ''
    Write-Host "X $title" -ForegroundColor Red
    foreach ($l in $lines) { Write-Host "  $l" }
    exit 1
}

function Get-NodeVersion([string]$exe) {
    try {
        $v = & $exe -v 2>$null
        if ($LASTEXITCODE -eq 0 -and $v) { return ([string]$v).Trim() }
    } catch { }
    return $null
}

function Test-SystemNode {
    $cmd = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -eq $cmd) {
        Write-Info "Node di sistema: non trovato."
        return $false
    }
    $v = Get-NodeVersion $cmd.Source
    if ($null -eq $v) {
        Write-Info "Node di sistema: $($cmd.Source) non risponde."
        return $false
    }
    $major = $v.TrimStart('v').Split('.')[0]
    if ($major -eq $Wanted) {
        Write-Info "Node di sistema $v (serie $Wanted richiesta) $Check"
        return $true
    }
    Write-Info "Node di sistema $($v): serve la serie $Wanted, uso quello portabile dell'app."
    return $false
}

function Test-DiskSpace {
    try {
        $root = [System.IO.Path]::GetPathRoot($PSScriptRoot)
        $drive = New-Object System.IO.DriveInfo($root)
        if ($drive.AvailableFreeSpace -lt $MinFreeBytes) {
            $free = [math]::Round($drive.AvailableFreeSpace / 1MB)
            Stop-Start "Spazio su disco insufficiente su $root ($free MB liberi)." @(
                "Per scaricare ed estrarre Node servono circa $([math]::Round($MinFreeBytes / 1MB)) MB liberi,",
                'piu'' lo spazio per le dipendenze e la build (circa 1 GB in tutto).',
                'Libera spazio e rilancia start.cmd.'
            )
        }
    } catch {
        # Unita' di rete o percorso non standard: il controllo si salta, gli
        # errori di scrittura vengono comunque riconosciuti piu' avanti.
    }
}

function Get-WindowsArch {
    $a = $env:PROCESSOR_ARCHITEW6432
    if (-not $a) { $a = $env:PROCESSOR_ARCHITECTURE }
    switch ($a) {
        'AMD64' { return 'x64' }
        'ARM64' { return 'arm64' }
        default {
            Stop-Start "Architettura non supportata: $a." @(
                "Node $Wanted esiste per Windows solo a 64 bit (x64 e arm64).",
                'Su questo PC AniStream non puo'' funzionare.'
            )
        }
    }
}

function Test-DiskFull($err) {
    $e = $err.Exception
    while ($e) {
        # 0x80070070 ERROR_DISK_FULL, 0x80070027 ERROR_HANDLE_DISK_FULL
        if ($e.HResult -eq -2147024784 -or $e.HResult -eq -2147024857) { return $true }
        $e = $e.InnerException
    }
    return $false
}

function Stop-DiskFull {
    Stop-Start 'Spazio su disco esaurito durante il download o l''estrazione di Node.' @(
        'Libera spazio (circa 1 GB) e rilancia start.cmd: i file a meta'' sono stati cancellati.'
    )
}

function Save-Url([string]$url, [string]$dest, [string]$what) {
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $dest -TimeoutSec 900
    } catch {
        if (Test-DiskFull $_) { Stop-DiskFull }
        $status = $null
        if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
        if ($status) {
            Stop-Start "Download di $what non riuscito: il server ha risposto $status." @(
                "Indirizzo: $url",
                "Controlla che la versione in .node-version ($Exact) esista e riprova piu' tardi."
            )
        }
        Stop-Start "Download di $what non riuscito: nessuna connessione a $Mirror." @(
            "Dettaglio: $($_.Exception.Message)",
            'Serve internet solo la prima volta (per scaricare Node e le dipendenze).',
            'Controlla la connessione (o proxy/firewall aziendale) e rilancia start.cmd.'
        )
    }
}

function Install-PortableNode {
    $arch = Get-WindowsArch
    $file = "node-v$Exact-win-$arch.zip"
    $base = "$Mirror/v$Exact"
    Write-Step "Scarico Node $Exact portabile ($file)"
    Write-Info "da $base/ (circa 35 MB, una volta sola; nessun permesso di amministratore)"
    Test-DiskSpace

    New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
    $script:TempDir = Join-Path $RuntimeDir ("download-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Force -Path $script:TempDir | Out-Null

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch { }

    $sums = Join-Path $script:TempDir 'SHASUMS256.txt'
    $zip = Join-Path $script:TempDir $file
    Save-Url "$base/SHASUMS256.txt" $sums 'SHASUMS256.txt'
    Save-Url "$base/$file" $zip $file
    Write-Info "scaricato ($([math]::Round((Get-Item -LiteralPath $zip).Length / 1MB, 1)) MB) $Check"

    Write-Step 'Verifico il file con SHASUMS256.txt ufficiale (SHA-256)'
    $expected = $null
    foreach ($line in Get-Content -LiteralPath $sums) {
        $parts = $line.Trim() -split '\s+'
        if ($parts.Count -eq 2 -and $parts[1] -eq $file) { $expected = $parts[0].ToLowerInvariant() }
    }
    if (-not $expected) {
        Stop-Start "SHASUMS256.txt non contiene $file." @(
            'Non posso verificare il file scaricato, quindi non lo uso.',
            'Riprova piu'' tardi; se continua, installa Node a mano da https://nodejs.org/.'
        )
    }
    $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expected) {
        Stop-Start 'Controllo del file NON riuscito: il file scaricato non e'' quello ufficiale.' @(
            "Atteso:  $expected",
            "Trovato: $actual",
            'Il file e'' stato cancellato e non e'' stato usato. Causa probabile: download',
            'interrotto o modificato da un proxy. Rilancia start.cmd; se si ripete,',
            'installa Node a mano da https://nodejs.org/.'
        )
    }
    Write-Info "SHA-256 corrisponde $Check"

    Write-Step 'Estraggo Node in .runtime\node'
    $extract = Join-Path $script:TempDir 'x'
    try {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $extract)
    } catch {
        if (Test-DiskFull $_) { Stop-DiskFull }
        Stop-Start 'Estrazione di Node non riuscita.' @(
            "Dettaglio: $($_.Exception.Message)",
            'Controlla lo spazio su disco e che un antivirus non blocchi la cartella .runtime, poi rilancia.'
        )
    }
    $inner = Join-Path $extract "node-v$Exact-win-$arch"
    if (-not (Test-Path -LiteralPath (Join-Path $inner 'node.exe'))) {
        Stop-Start 'Archivio di Node inatteso: node.exe non trovato.' @('Rilancia start.cmd; se si ripete, installa Node a mano da https://nodejs.org/.')
    }
    if (Test-Path -LiteralPath $NodeHome) { Remove-Item -LiteralPath $NodeHome -Recurse -Force }
    Move-Item -LiteralPath $inner -Destination $NodeHome
    Remove-Item -LiteralPath $script:TempDir -Recurse -Force -ErrorAction SilentlyContinue
    $script:TempDir = $null

    $v = Get-NodeVersion $NodeExe
    if ($v -ne "v$Exact") {
        Stop-Start "Il Node estratto non parte (risposta: $v)." @('Cancella la cartella .runtime e rilancia start.cmd.')
    }
    Write-Info "Node $v pronto in .runtime\node $Check"
}

Write-Step "Cerco Node $Wanted"
if (-not (Test-SystemNode)) {
    if ((Test-Path -LiteralPath $NodeExe) -and ((Get-NodeVersion $NodeExe) -eq "v$Exact")) {
        Write-Info "Node portabile v$Exact gia' presente in .runtime\node $Check"
    } else {
        if (Test-Path -LiteralPath $NodeHome) {
            Write-Info "Node in .runtime\node non e' la versione $($Exact): lo sostituisco."
        }
        Install-PortableNode
    }
    # PATH valido solo per questo processo e per i suoi figli (pnpm, next).
    $env:Path = "$NodeHome;$env:Path"
}

& node scripts/bootstrap.mjs @scriptArgs
exit $LASTEXITCODE
