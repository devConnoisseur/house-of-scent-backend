$ErrorActionPreference = 'Continue'

$installRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$serviceExe = Join-Path $installRoot 'service\HouseOfScentService.exe'

if (Test-Path -LiteralPath $serviceExe) {
    & $serviceExe stop | Out-Null
    & $serviceExe uninstall | Out-Null
}

$postgresService = Get-Service -Name 'HouseOfScentPostgres' -ErrorAction SilentlyContinue
if ($postgresService) {
    if ($postgresService.Status -ne 'Stopped') {
        Stop-Service -Name 'HouseOfScentPostgres' -Force -ErrorAction SilentlyContinue
        $postgresService.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    }
    Set-Service -Name 'HouseOfScentPostgres' -StartupType Manual -ErrorAction SilentlyContinue
}

Unregister-ScheduledTask -TaskName 'HouseOfScentDailyBackup' -Confirm:$false -ErrorAction SilentlyContinue

Get-NetFirewallRule -DisplayName 'House of Scent Local Network' -ErrorAction SilentlyContinue |
    Remove-NetFirewallRule -ErrorAction SilentlyContinue

# Deliberately preserve ProgramData\HouseOfScent, including the PostgreSQL
# cluster, business records, local configuration and logs. Reinstallation
# can reconnect to the same shop data.
