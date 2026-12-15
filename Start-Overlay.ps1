param([switch]$Build)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (![Environment]::Is64BitOperatingSystem) { throw 'Exile Lens requires Windows x64.' }
$webViewPresent = $false
foreach ($key in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}','HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')) {
    $version = (Get-ItemProperty -LiteralPath $key -Name pv -ErrorAction SilentlyContinue).pv
    if ($version -and $version -ne '0.0.0.0') { $webViewPresent = $true }
}
if (!$webViewPresent) { throw 'Microsoft Edge WebView2 Runtime is missing. Install it from https://developer.microsoft.com/microsoft-edge/webview2/ then launch again.' }
$candidates = @('bin\exile-lens-overlay.exe','native\target\release\exile-lens-overlay.exe','native\target\debug\exile-lens-overlay.exe') | ForEach-Object { Join-Path $root $_ }
$binary = $candidates[0]
if (!(Test-Path -LiteralPath $binary)) {
    $binary = @($candidates | Where-Object { Test-Path -LiteralPath $_ } | Sort-Object { (Get-Item -LiteralPath $_).LastWriteTimeUtc } -Descending | Select-Object -First 1)[0]
}
if (!$binary -or $Build) { $binary = Join-Path $root 'native\target\debug\exile-lens-overlay.exe' }
$existing = Get-Process -Name 'exile-lens-overlay*' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path -in $candidates }
if ($existing) {
    if ($Build) { throw 'Quit Exile Lens from its tray menu before rebuilding the running overlay.' }
    & (Join-Path $root 'Start-ExileLens.ps1') -NoBrowser
    $request = Join-Path $root 'state\overlay-show.request'
    $temporaryRequest = Join-Path $root ("state\overlay-show-" + [Guid]::NewGuid().ToString('N') + '.tmp')
    [IO.File]::WriteAllText($temporaryRequest, "show`n", [Text.UTF8Encoding]::new($false))
    Move-Item -LiteralPath $temporaryRequest -Destination $request -Force
    for ($attempt = 0; $attempt -lt 15; $attempt++) {
        if (!(Test-Path -LiteralPath $request)) { Write-Output 'Existing overlay shown. No second instance was started.'; return }
        Start-Sleep -Milliseconds 200
    }
    throw 'The running overlay did not answer the reopen request. Quit the old overlay from its tray menu, then launch this updated copy.'
}
if ($Build -or !(Test-Path -LiteralPath $binary)) {
    Push-Location $root
    try { & cargo build --manifest-path native/Cargo.toml --locked --offline; if ($LASTEXITCODE -ne 0) { throw 'Overlay build failed' } } finally { Pop-Location }
}
& (Join-Path $root 'Start-ExileLens.ps1') -NoBrowser
$process = Start-Process -FilePath $binary -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'logs\overlay.stdout.log') -RedirectStandardError (Join-Path $root 'logs\overlay.stderr.log')
Start-Sleep -Milliseconds 700
if ($process.HasExited) { throw 'Overlay exited. See logs/overlay.stderr.log' }
Write-Output "Exile Lens overlay started (PID $($process.Id)). Ctrl+Shift+Space: show/hide. Ctrl+Shift+X: mouse pass-through."
