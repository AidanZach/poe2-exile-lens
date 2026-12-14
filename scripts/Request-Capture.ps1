param(
    [Parameter(Mandatory=$true)][ValidateRange(1,2147483647)][int]$GamePid,
    [Parameter(Mandatory=$true)][ValidateSet(15,30,60)][int]$Seconds,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$')][string]$CaptureId
)
$ErrorActionPreference='Stop'
$captureWorker=Join-Path $PSScriptRoot 'Capture-Frames.ps1'
try {
    $captureArguments=@('-NoProfile','-NonInteractive','-File',('"'+$captureWorker+'"'),'-GamePid',"$GamePid",'-Seconds',"$Seconds",'-CaptureId',$CaptureId)
    # Called only after an explicit elevated-capture request. UAC is handled by the user.
    $captureWindowsPowerShell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $captureElevated=Start-Process -FilePath $captureWindowsPowerShell -ArgumentList $captureArguments -Verb RunAs -WindowStyle Hidden -PassThru
    $captureElevated.WaitForExit()
    exit $captureElevated.ExitCode
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
