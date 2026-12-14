param([switch]$MetadataOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$research = Join-Path $root 'research'
New-Item -ItemType Directory -Path $research -Force | Out-Null
$env:GIT_LFS_SKIP_SMUDGE = '1'
$env:GIT_TERMINAL_PROMPT = '0'
$repos = @('kengzzzz/tiny-poe2smoother','PanCrucian/PoeSmoother','shuzukuto/PoeSmoother','trappuss/POE2AssetBrowser','juddisjudd/ggpk-explorer','viktorfaubl/poe2-config-doctor','Lailloken/Exile-UI','maluramichael/poe2overlay','P4wnyhof/p4wny-poe2-companion','kidans/PoE2-Reliquary','MoonFlowen/PoE2Smoother','poelite/POELite-App')
$results = @()
foreach ($repo in $repos) {
    $entry = [ordered]@{repository=$repo;url="https://github.com/$repo";checked_at=[DateTime]::UtcNow.ToString('o');status='pending'}
    try {
        $meta = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo" -Headers @{'User-Agent'='ExileLens-Research'}
        $entry.default_branch=$meta.default_branch; $entry.fork=$meta.fork; $entry.parent=$meta.parent.full_name; $entry.license=$meta.license.spdx_id; $entry.size_kb=$meta.size; $entry.archived=$meta.archived
        if (!$MetadataOnly) {
            $dest = Join-Path $research ($repo.Replace('/','--'))
            if (!(Test-Path -LiteralPath (Join-Path $dest '.git'))) {
                & git -c core.hooksPath=NUL clone --depth=1 --filter=blob:none --no-checkout "https://github.com/$repo.git" $dest
                if ($LASTEXITCODE -ne 0) { throw "Clone failed: $LASTEXITCODE" }
                @('/*','!*.exe','!*.dll','!*.zip','!*.7z','!*.rar','!*.png','!*.jpg','!*.jpeg','!*.webp','!*.gif','!*.mp4','!*.ico','!*.pdf','!*.pak','!*.bin','!*.bundle','!*.ggpk') | & git -C $dest -c core.hooksPath=NUL sparse-checkout set --no-cone --stdin
                & git -C $dest -c core.hooksPath=NUL -c submodule.recurse=false checkout
                if ($LASTEXITCODE -ne 0) { throw "Checkout failed: $LASTEXITCODE" }
            }
            $entry.local_path=$dest
            $entry.commit=(& git -C $dest rev-parse HEAD).Trim()
            $entry.files=@(& git -C $dest ls-tree -r --name-only HEAD)
            $entry.license_files=@($entry.files | Where-Object { $_ -match '(^|/)(LICENSE|COPYING|NOTICE)' })
            $entry.dependency_manifests=@($entry.files | Where-Object { $_ -match '(Cargo\.(toml|lock)|package(-lock)?\.json|\.csproj|requirements.*\.txt|pyproject\.toml|packages\.config)$' })
            $entry.source_file_count=@($entry.files | Where-Object { $_ -match '\.(rs|js|ts|tsx|cs|py|ahk|cpp|h)$' }).Count
            $entry.status='source-indexed'
        } else { $entry.status='metadata-only' }
    } catch { $entry.status='unavailable'; $entry.error=$_.Exception.Message }
    $results += $entry
    Write-Output "$repo : $($entry.status)"
    @{schema_version=1;generated_at=[DateTime]::UtcNow.ToString('o');repositories=$results} | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $root 'REPOSITORY_INDEX.json') -Encoding utf8
}
