param([switch]$Launch)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
foreach ($tool in @('node','cargo')) { if (!(Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is missing. The Windows release ZIP runs without build tools; see README.md." } }
Push-Location $projectRoot
try {
    & node -e "require('node:sqlite')"
    if ($LASTEXITCODE -ne 0) { throw 'Install Node.js 22.13 or newer.' }
    & cargo fetch --locked
    if ($LASTEXITCODE -ne 0) { throw 'Core dependency download failed.' }
    & cargo fetch --manifest-path native/Cargo.toml --locked
    if ($LASTEXITCODE -ne 0) { throw 'Overlay dependency download failed.' }
    & cargo build --locked --offline
    if ($LASTEXITCODE -ne 0) { throw 'Core build failed. Check the MSVC C++ build tools and Windows SDK.' }
    & cargo build --manifest-path native/Cargo.toml --locked --offline
    if ($LASTEXITCODE -ne 0) { throw 'Overlay build failed. Rust 1.93+, MSVC C++ build tools and the Windows SDK are required.' }
    & (Join-Path $PSScriptRoot 'discover-host.ps1') | Out-Null
    & node scripts/doctor.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Readiness check failed.' }
    if ($Launch) { & (Join-Path $projectRoot 'Start-Overlay.ps1') }
} finally { Pop-Location }
