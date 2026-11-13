param([switch]$KeepApi)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$statePath = Join-Path $projectRoot '.cache\local-preview\processes.json'

if (-not (Test-Path -LiteralPath $statePath)) {
    Write-Output 'No background preview state found.'
    return
}

$state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
$roles = if ($KeepApi) { @('tunnel') } else { @('tunnel', 'worker', 'bot', 'api') }

foreach ($role in $roles) {
    $entry = $state.$role
    if ($null -eq $entry) { continue }
    if ([int]$entry.id -le 0) { throw "Invalid saved process ID for $role." }
    $previewProcess = Get-Process -Id ([int]$entry.id) -ErrorAction SilentlyContinue
    if ($null -eq $previewProcess) {
        Write-Output "$role is already stopped."
        continue
    }

    # Refuse to stop a different process if Windows has reused the saved PID.
    $savedStartTime = ([datetimeoffset]$entry.startedAtUtc).UtcDateTime
    if ($previewProcess.StartTime.ToUniversalTime().Ticks -ne $savedStartTime.Ticks -or
        -not [string]::Equals($previewProcess.Path, [string]$entry.executable, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Process identity changed for $role. Nothing was stopped for this entry."
    }

    Stop-Process -InputObject $previewProcess
    Write-Output "Stopped $role (PID $($entry.id))."
}
