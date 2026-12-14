param(
    [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$GamePid,
    [Parameter(Mandatory=$true)][ValidateSet(15,30,60)][int]$Seconds,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$')][string]$CaptureId
)
$ErrorActionPreference = 'Stop'
$captureRoot = Join-Path (Split-Path -Parent $PSScriptRoot) 'state\captures'
$captureTool = 'C:\Program Files\NVIDIA Corporation\FrameViewSDK\bin\PresentMon_x64.exe'
$captureExpectedHash = '25FCC45DA599B13C434D022C57214972B9FD64608E4820C399F41D01FB1961BA'
$captureReceipt = $null
$captureProcess = $null
$captureResult = @{id=$CaptureId;status='failed';elevated=$false;error='Capture did not start'}
try {
    # Refuse redirected state directories before this elevated helper writes files.
    foreach ($captureDirectory in @((Split-Path -Parent $PSScriptRoot),(Split-Path -Parent $captureRoot),$captureRoot)) {
        $captureItem = Get-Item -LiteralPath $captureDirectory
        if (!$captureItem.PSIsContainer -or ($captureItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Capture directory must not be redirected' }
    }
    foreach ($captureSuffix in @('.csv','.stdout.log','.stderr.log','.worker.json')) {
        if (Test-Path -LiteralPath (Join-Path $captureRoot ($CaptureId + $captureSuffix))) { throw 'Capture output already exists' }
    }
    $captureReceipt = Join-Path $captureRoot ($CaptureId + '.worker.json')
    $capturePrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    $captureResult.elevated = $capturePrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (!$captureResult.elevated) { throw 'Windows trace access requires the approved elevated capture helper' }
    $captureGame = Get-Process -Id $GamePid
    if ($captureGame.ProcessName -notmatch '^PathOfExile(?:Steam)?(?:_x64)?$') { throw 'The selected process is no longer POE2' }
    if ((Get-FileHash -LiteralPath $captureTool -Algorithm SHA256).Hash -ne $captureExpectedHash) { throw 'PresentMon fingerprint changed' }
    $captureSignature = Get-AuthenticodeSignature -LiteralPath $captureTool
    if ($captureSignature.Status -ne 'Valid' -or $captureSignature.SignerCertificate.Subject -notmatch 'CN=NVIDIA Corporation(?:,|$)') { throw 'PresentMon NVIDIA signature is invalid' }
    $captureCsv = Join-Path $captureRoot ($CaptureId + '.csv')
    $captureArgs = @('--process_id',"$GamePid",'--timed',"$Seconds",'--terminate_after_timed','--terminate_on_proc_exit','--output_file',('"'+$captureCsv+'"'),'--session_name',('ExileLens-'+$CaptureId),'--no_console_stats','--no_track_input','--no_track_gpu','--v1_metrics')
    $captureProcess = Start-Process -FilePath $captureTool -ArgumentList $captureArgs -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $captureRoot ($CaptureId+'.stdout.log')) -RedirectStandardError (Join-Path $captureRoot ($CaptureId+'.stderr.log'))
    # Keep a process handle before waiting so Windows PowerShell retains ExitCode.
    $captureHandle = $captureProcess.Handle
    if (!$captureProcess.WaitForExit(($Seconds+20)*1000)) { $captureProcess.Kill(); throw 'Capture exceeded its fixed time limit' }
    $captureProcess.Refresh()
    $captureResult.exit_code = $captureProcess.ExitCode
    if ($captureProcess.ExitCode -ne 0) { throw ('PresentMon exited '+$captureProcess.ExitCode+'. See the capture diagnostic logs.') }
    if (!(Test-Path -LiteralPath $captureCsv)) { throw 'PresentMon returned without a frame CSV' }
    if ((Get-Item -LiteralPath $captureCsv).Length -gt 32MB) { throw 'Capture exceeds 32 MiB' }
    $captureResult.status='complete';$captureResult.error=$null
} catch { $captureResult.error=$_.Exception.Message }
finally {
    if ($captureProcess -and !$captureProcess.HasExited) { $captureProcess.Kill() }
    if ($captureReceipt) {
        $captureResult.finished_at=[DateTime]::UtcNow.ToString('o')
        $captureResult | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $captureReceipt -Encoding UTF8
    }
}
if ($captureResult.status -ne 'complete') { exit 1 }
