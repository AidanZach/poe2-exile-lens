param([int]$Port=4782,[switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$binary = Join-Path $root 'bin\exile-lens-core.exe'
if (!(Test-Path -LiteralPath $binary)) { $binary = Join-Path $root 'target\debug\exile-lens-core.exe' }
if (!(Test-Path -LiteralPath $binary)) { $binary = Join-Path $root 'target\release\exile-lens-core.exe' }
if (!(Test-Path -LiteralPath $binary)) {
    Push-Location $root
    try { & cargo build --locked --offline; if ($LASTEXITCODE -ne 0) { throw 'Rust build failed' } } finally { Pop-Location }
}
New-Item -ItemType Directory -Path (Join-Path $root 'state') -Force | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $root 'HOST_MANIFEST.json'))) {
    & (Join-Path $root 'scripts\discover-host.ps1') | Out-Null
}
$url = "http://127.0.0.1:$Port"
$health = $null
try { $health = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 2 } catch {}
if ($health -and $health.name -ne 'exile-lens') { throw "Port $Port is in use by another application" }
if ($health -and $health.root -and [IO.Path]::GetFullPath($health.root).TrimEnd('\') -ne [IO.Path]::GetFullPath($root).TrimEnd('\')) { throw 'Another Exile Lens folder is already serving this port. Stop that copy before launching this one.' }
if ($health -and $health.version -ne (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version) { throw 'An older Exile Lens service is still running. Close that version before launching the updated files. Do not stop it during an active patch operation.' }
if (!$health) {
    New-Item -ItemType Directory -Path (Join-Path $root 'logs') -Force | Out-Null
    $node = Join-Path $root 'runtime\node.exe'
    if (!(Test-Path -LiteralPath $node)) { $node = (Get-Command node -ErrorAction Stop).Source }
    & $node -e "const [major,minor]=process.versions.node.split('.').map(Number); if(major<22||(major===22&&minor<13))process.exit(1); require('node:sqlite');" 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'Node.js 22.13 or newer with node:sqlite is required. Use the complete Windows ZIP.' }
    $process = Start-Process -FilePath $node -ArgumentList @('app/cli.mjs','serve','--port',"$Port") -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'logs\server.stdout.log') -RedirectStandardError (Join-Path $root 'logs\server.stderr.log')
    for ($attempt=0; $attempt -lt 25; $attempt++) {
        Start-Sleep -Milliseconds 200
        try { $health = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 1; break } catch {}
        if ($process.HasExited) { throw 'Server exited. See logs/server.stderr.log' }
    }
    if (!$health) { throw 'Server did not become ready. See logs/server.stderr.log' }
    @{pid=$process.Id;port=$Port;started_at=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'state\server.json') -Encoding utf8
}
if (!$NoBrowser) { Start-Process $url }
Write-Output "Exile Lens is running at $url"
