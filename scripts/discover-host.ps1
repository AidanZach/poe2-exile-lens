param([string]$OutputPath = (Join-Path $PSScriptRoot '..\HOST_MANIFEST.json'))
$ErrorActionPreference = 'Stop'
$issues = [System.Collections.Generic.List[string]]::new()
$libraries = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$candidates = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($key in @('HKCU:\Software\Valve\Steam','HKLM:\SOFTWARE\WOW6432Node\Valve\Steam','HKLM:\SOFTWARE\Valve\Steam')) {
    try {
        $item = Get-ItemProperty -LiteralPath $key -ErrorAction Stop
        foreach ($value in @($item.SteamPath,$item.InstallPath)) { if ($value) { [void]$libraries.Add([IO.Path]::GetFullPath($value.Replace('/','\'))) } }
    } catch { $issues.Add("Registry unavailable: $key") }
}
foreach ($root in @('C:\Program Files (x86)\Steam','C:\Program Files\Steam')) { if (Test-Path -LiteralPath $root) { [void]$libraries.Add($root) } }
foreach ($root in @($libraries)) {
    $vdf = Join-Path $root 'steamapps\libraryfolders.vdf'
    if (Test-Path -LiteralPath $vdf) {
        foreach ($m in [regex]::Matches((Get-Content -LiteralPath $vdf -Raw),'"path"\s+"([^"]+)"')) { [void]$libraries.Add($m.Groups[1].Value.Replace('\\','\')) }
    }
}
$manifests = @()
foreach ($root in $libraries) {
    [void]$candidates.Add((Join-Path $root 'steamapps\common\Path of Exile 2'))
    foreach ($file in @(Get-ChildItem -LiteralPath (Join-Path $root 'steamapps') -Filter 'appmanifest_*.acf*' -ErrorAction SilentlyContinue)) {
        $raw = Get-Content -LiteralPath $file.FullName -Raw
        if ($raw -match '"name"\s+"Path of Exile 2"' -or $file.Name -like 'appmanifest_2694490.acf*') {
            $fields = @{}
            if ($raw) { foreach ($m in [regex]::Matches($raw,'"(appid|name|installdir|buildid|StateFlags|SizeOnDisk|BytesToDownload|BytesDownloaded)"\s+"([^"]*)"')) { $fields[$m.Groups[1].Value] = $m.Groups[2].Value } }
            $manifests += @{path=$file.FullName; fields=$fields; temporary=($file.Extension -eq '.tmp'); bytes=$file.Length}
            if ($fields.installdir) { [void]$candidates.Add((Join-Path $root "steamapps\common\$($fields.installdir)")) }
        }
    }
}
foreach ($root in @('C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2','C:\Program Files\Grinding Gear Games\Path of Exile 2')) { [void]$candidates.Add($root) }
foreach ($key in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*')) {
    foreach ($item in @(Get-ItemProperty -Path $key -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Path of Exile 2' })) { if ($item.InstallLocation) { [void]$candidates.Add($item.InstallLocation) } }
}
$installs = @()
foreach ($root in $candidates) {
    if (!(Test-Path -LiteralPath $root -PathType Container)) { continue }
    $files = @(Get-ChildItem -LiteralPath $root -File -ErrorAction SilentlyContinue)
    $executables = @($files | Where-Object Extension -eq '.exe' | ForEach-Object { @{name=$_.Name; bytes=$_.Length; product_version=$_.VersionInfo.ProductVersion; file_version=$_.VersionInfo.FileVersion} })
    $archives = @($files | Where-Object { $_.Extension -in @('.ggpk','.bin','.bundle') } | ForEach-Object { @{name=$_.Name; bytes=$_.Length} })
    $bundleRoot = Join-Path $root 'Bundles2'
    $bundleCount = if (Test-Path -LiteralPath $bundleRoot) { @(Get-ChildItem -LiteralPath $bundleRoot -File -Recurse -ErrorAction SilentlyContinue).Count } else { 0 }
    $log = Join-Path $root 'logs\Client.txt'
    $installs += @{path=$root; status=$(if($executables.Count -gt 0){'executable_detected'}else{'residual_or_incomplete'}); executables=$executables; installed_version=$(if($executables.Count -gt 0){$executables[0].product_version}else{$null}); root_archives=$archives; bundles_directory= $(if (Test-Path -LiteralPath $bundleRoot) {$bundleRoot} else {$null}); bundle_file_count=$bundleCount; client_log= $(if (Test-Path -LiteralPath $log) {$log} else {$null}); client_log_modified_at=$(if(Test-Path -LiteralPath $log){(Get-Item -LiteralPath $log).LastWriteTimeUtc.ToString('o')}else{$null}); root_entries=@(Get-ChildItem -LiteralPath $root | Select-Object Name,Length,LastWriteTimeUtc)}
}
$documents = [Environment]::GetFolderPath('MyDocuments')
$configRoots = @((Join-Path $documents 'My Games\Path of Exile 2'),(Join-Path $env:USERPROFILE 'Documents\My Games\Path of Exile 2'),(Join-Path $env:USERPROFILE 'OneDrive\Documents\My Games\Path of Exile 2')) | Select-Object -Unique
$configs = @($configRoots | ForEach-Object { Get-ChildItem -LiteralPath $_ -Filter '*.ini' -ErrorAction SilentlyContinue } | ForEach-Object { $_.FullName })
$gpus = @(); $cpus = @(); $memory = $null
try { $gpus = @(Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,AdapterRAM) } catch { $issues.Add('GPU discovery unavailable: ' + $_.Exception.Message) }
try { $cpus = @(Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors) } catch { $issues.Add('CPU discovery unavailable: ' + $_.Exception.Message) }
try { $memory = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory } catch { $issues.Add('Memory discovery unavailable') }
$result = [ordered]@{schema_version=1; discovered_at=[DateTime]::UtcNow.ToString('o'); read_only=$true; steam_libraries=@($libraries); steam_manifests=$manifests; installations=$installs; config_files=$configs; hardware=@{gpus=$gpus;cpus=$cpus;physical_memory_bytes=$memory;adapter_ram_note='Win32_VideoController.AdapterRAM may truncate dedicated VRAM; do not use as a VRAM benchmark.'}; issues=@($issues)}
$result | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $OutputPath -Encoding utf8
Write-Output "Host manifest: $OutputPath"
[pscustomobject]$result | Select-Object discovered_at,installations,config_files,hardware,issues | ConvertTo-Json -Depth 6
