$ErrorActionPreference = 'Stop'
$infoPath = Join-Path $PSScriptRoot 'state\server.json'
if (!(Test-Path -LiteralPath $infoPath)) { Write-Output 'No launcher process recorded.'; return }
$info = Get-Content -LiteralPath $infoPath -Raw | ConvertFrom-Json
$process = Get-CimInstance Win32_Process -Filter "ProcessId=$($info.pid)"
if ($process -and $process.Name -eq 'node.exe' -and $process.CommandLine -match 'app/cli\.mjs.*serve.*--port' -and $process.CreationDate.ToUniversalTime() -gt ([DateTime]$info.started_at).ToUniversalTime().AddSeconds(-10)) {
    Stop-Process -Id $info.pid
    Write-Output 'Stopped Exile Lens.'
} else { Write-Output 'Recorded process is no longer running or does not match Exile Lens.' }
