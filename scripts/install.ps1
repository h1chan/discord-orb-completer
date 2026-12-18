$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

function Test-Node22([string]$Path) {
    if (-not (Test-Path $Path)) { return $false }
    try {
        $major = & $Path -p "process.versions.node.split('.')[0]" 2>$null
        return ($LASTEXITCODE -eq 0 -and [int]$major -ge 22)
    } catch {
        return $false
    }
}

$nodeExe = $null
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd -and (Test-Node22 $nodeCmd.Source)) {
    $nodeExe = $nodeCmd.Source
}

if (-not $nodeExe) {
    $localAppData = $env:LOCALAPPDATA
    if (-not $localAppData) { $localAppData = [Environment]::GetFolderPath("LocalApplicationData") }
    $cacheDir = Join-Path $localAppData "discord-orb-completer\tools\node"
    $portableNode = Join-Path $cacheDir "node.exe"
    if (-not (Test-Node22 $portableNode)) {
        Write-Host "[orb-completer] Node.js 22+ not found, downloading portable Node.js..."
        $index = Invoke-RestMethod -Uri "https://nodejs.org/dist/index.json"
        $nodeVer = ($index | Where-Object { $_.lts } | Select-Object -First 1).version
        if (-not $nodeVer) { throw "Could not determine the Node.js LTS version" }

        $archRaw = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
        $arch = switch ($archRaw.ToUpperInvariant()) {
            "AMD64" { "x64" }
            "ARM64" { "arm64" }
            default { throw "Unsupported architecture: $archRaw" }
        }

        $zip = Join-Path $env:TEMP "node-$nodeVer-win-$arch.zip"
        $extract = Join-Path $env:TEMP "node-$nodeVer-win-$arch"
        Invoke-WebRequest -Uri "https://nodejs.org/dist/$nodeVer/node-$nodeVer-win-$arch.zip" -OutFile $zip
        if (Test-Path $extract) { Remove-Item -Recurse -Force $extract }
        Expand-Archive -LiteralPath $zip -DestinationPath $extract -Force
        $inner = Get-ChildItem -Path $extract -Directory | Select-Object -First 1
        if (-not $inner) { throw "Node.js archive is empty" }
        if (Test-Path $cacheDir) { Remove-Item -Recurse -Force $cacheDir }
        New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
        Copy-Item -Path (Join-Path $inner.FullName "*") -Destination $cacheDir -Recurse -Force
        Remove-Item -Recurse -Force $extract, $zip -ErrorAction SilentlyContinue
    }
    $nodeExe = $portableNode
    $env:Path = "$cacheDir;$env:Path"
}

try {
    & $nodeExe (Join-Path $ScriptDir "setup.mjs") @args
    $exitCode = $LASTEXITCODE
} catch {
    Write-Host "[orb-completer] Error: $($_.Exception.Message)"
    exit 1
}
exit $exitCode
