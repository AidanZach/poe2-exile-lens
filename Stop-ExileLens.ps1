$ErrorActionPreference = 'Stop'
$infoPath = Join-Path $PSScriptRoot 'state\server.json'
$port = 4782
if (Test-Path -LiteralPath $infoPath) { $port = (Get-Content -LiteralPath $infoPath -Raw | ConvertFrom-Json).port }
if ($port -lt 1 -or $port -gt 65535) { throw 'Invalid service port.' }
$url = "http://127.0.0.1:$port"
try { $health = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 3 } catch { Write-Output 'Local service is not responding; no process was terminated.'; return }
if ($health.name -ne 'exile-lens' -or !$health.root -or [IO.Path]::GetFullPath($health.root).TrimEnd('\') -ne [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')) { throw 'This port belongs to another application or installation. No process was stopped.' }
$session = Invoke-RestMethod -Uri "$url/api/session" -TimeoutSec 3
Invoke-RestMethod -Uri "$url/api/shutdown" -Method Post -ContentType 'application/json' -Headers @{'X-Exile-Token'=$session.token} -Body '{}' -TimeoutSec 5 | Out-Null
Write-Output 'Shutdown requested. Exile Lens finishes active operations before the service exits. Click X or use tray Quit to close the overlay too.'
