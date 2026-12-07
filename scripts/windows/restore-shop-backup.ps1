#Requires -RunAsAdministrator
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateScript({ Test-Path -LiteralPath $_ -PathType Leaf })]
    [string]$BackupFile
)

$ErrorActionPreference = 'Stop'
$dataRoot = Join-Path $env:ProgramData 'HouseOfScent'
$configPath = Join-Path $dataRoot 'app.env'
$backupRoot = Join-Path $dataRoot 'backups'
$installRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$pgRoot = Join-Path $dataRoot 'PostgreSQL\server\bin'
$pgDump = Join-Path $pgRoot 'pg_dump.exe'
$pgRestore = Join-Path $pgRoot 'pg_restore.exe'
$pgIsReady = Join-Path $pgRoot 'pg_isready.exe'
$serviceExe = Join-Path $installRoot 'service\HouseOfScentService.exe'
$node = Join-Path $installRoot 'runtime\node.exe'
$prismaCli = Join-Path $installRoot 'node_modules\prisma\build\index.js'
$postgresServiceName = 'HouseOfScentPostgres'
$appServiceName = 'HouseOfScentApp'
$staging = Join-Path $env:TEMP ('HouseOfScentRestore-' + [guid]::NewGuid().ToString('N'))
$safetyDump = $null
$appWasRunning = $false
$restoreSafeToStart = $true
$env:PGPASSWORD = $null

function Get-ConfigValue {
    param([string]$Name)
    foreach ($line in [System.IO.File]::ReadAllLines($configPath)) {
        if ($line -match ('^' + [regex]::Escape($Name) + '=(.*)$')) { return $Matches[1] }
    }
    return $null
}
function Import-AppEnvironment {
    foreach ($line in [System.IO.File]::ReadAllLines($configPath)) {
        if ($line -match '^\s*#' -or $line -notmatch '^([A-Z0-9_]+)=(.*)$') { continue }
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
    }
    $env:HOS_CONFIG_PATH = $configPath
}
function Invoke-RestoreArchive {
    param([string]$ArchivePath)
    & $pgRestore --clean --if-exists --single-transaction --exit-on-error --no-owner --no-privileges --host=127.0.0.1 --port=$dbPort --username=hos --dbname=house_of_scent $ArchivePath
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL could not restore the database archive.' }
}
function Start-AppServiceAndWait {
    if (-not (Test-Path -LiteralPath $serviceExe)) { throw 'The House of Scent Windows service wrapper is missing.' }
    & $serviceExe start | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'The House of Scent application service could not be started.' }
    $ready = $false
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$appPort/api/v1/health/ready" -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) { $ready = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $ready) { throw 'The restored application did not become healthy. Check ProgramData\HouseOfScent\logs.' }
}

try {
    $backupExtension = [System.IO.Path]::GetExtension($BackupFile).ToLowerInvariant()
    if ($backupExtension -notin @('.zip', '.dump')) {
        throw 'Choose a portable backup ZIP or a local PostgreSQL .dump snapshot.'
    }
    if (-not (Test-Path -LiteralPath $configPath)) {
        throw 'Install House of Scent on this PC first. The local application configuration was not found.'
    }
    foreach ($required in @($pgDump, $pgRestore, $pgIsReady, $node, $prismaCli, $serviceExe)) {
        if (-not (Test-Path -LiteralPath $required)) { throw "Required House of Scent file is missing: $required" }
    }

    New-Item -ItemType Directory -Force -Path $staging, $backupRoot | Out-Null
    $manifest = $null
    if ($backupExtension -eq '.zip') {
        Expand-Archive -LiteralPath (Resolve-Path -LiteralPath $BackupFile).Path -DestinationPath $staging -Force
        $manifestPath = Join-Path $staging 'manifest.json'
        $dumpFile = Join-Path $staging 'database.dump'
        if (-not (Test-Path -LiteralPath $manifestPath) -or -not (Test-Path -LiteralPath $dumpFile)) {
            throw 'This ZIP does not contain a valid House of Scent database backup.'
        }
        $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
        if ($manifest.product -ne 'HOUSE_OF_SCENT' -or $manifest.formatVersion -ne 1 -or $manifest.databaseFile -ne 'database.dump') {
            throw 'The backup format or product identifier is not supported.'
        }
    } else {
        $dumpFile = (Resolve-Path -LiteralPath $BackupFile).Path
    }
    $actualHash = (Get-FileHash -LiteralPath $dumpFile -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($manifest -and $actualHash -ne ([string]$manifest.sha256).ToLowerInvariant()) {
        throw 'The backup checksum does not match. The archive may be damaged; no shop data was changed.'
    }
    & $pgRestore --list $dumpFile | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'The database archive is not readable. No shop data was changed.' }
    $backupCreatedAt = if ($manifest) { $manifest.createdAtUtc } else { (Get-Item -LiteralPath $dumpFile).LastWriteTimeUtc.ToString('o') }
    $backupAppVersion = if ($manifest) { $manifest.applicationVersion } else { 'Local daily database snapshot' }

    $databaseUrl = Get-ConfigValue -Name 'DATABASE_URL'
    if ($databaseUrl -notmatch '^postgresql://hos:([^@]+)@127\.0\.0\.1:(\d+)/house_of_scent\?schema=public$') {
        throw 'The local database connection settings are invalid.'
    }
    $dbPassword = $Matches[1]
    $dbPort = [int]$Matches[2]
    $appPort = [int](Get-ConfigValue -Name 'PORT')
    if ($appPort -lt 1 -or $appPort -gt 65535) { throw 'The local application port is invalid.' }

    $confirmation = Read-Host 'This replaces ALL current shop records with the backup. Type RESTORE to continue'
    if ($confirmation -cne 'RESTORE') {
        Write-Output 'Restore cancelled. Existing shop data was not changed.'
        exit 0
    }

    $postgresService = Get-Service -Name $postgresServiceName -ErrorAction SilentlyContinue
    if (-not $postgresService) { throw 'The local PostgreSQL service is not installed.' }
    if ($postgresService.Status -ne 'Running') { Start-Service -Name $postgresServiceName }
    $databaseReady = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        & $pgIsReady -h 127.0.0.1 -p $dbPort -U hos -d house_of_scent | Out-Null
        if ($LASTEXITCODE -eq 0) { $databaseReady = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $databaseReady) { throw 'The local PostgreSQL database did not become ready.' }

    $appService = Get-Service -Name $appServiceName -ErrorAction SilentlyContinue
    if ($appService -and $appService.Status -ne 'Stopped') {
        $appWasRunning = $true
        & $serviceExe stop | Out-Null
        $appService = Get-Service -Name $appServiceName
        $appService.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    }

    $env:PGPASSWORD = $dbPassword
    $safetyDump = Join-Path $backupRoot ('before_restore_' + (Get-Date -Format 'yyyyMMdd_HHmmss') + '.dump')
    & $pgDump --no-owner --no-privileges --format=custom --host=127.0.0.1 --port=$dbPort --username=hos --dbname=house_of_scent --file=$safetyDump
    if ($LASTEXITCODE -ne 0) { throw 'Could not create a safety snapshot of the current database. Restore was not started.' }

    try {
        Write-Output 'Restoring the selected shop backup...'
        Invoke-RestoreArchive -ArchivePath $dumpFile
        Import-AppEnvironment
        Write-Output 'Applying any application migrations required by this installed version...'
        & $node $prismaCli migrate deploy
        if ($LASTEXITCODE -ne 0) { throw 'Database migrations failed after restoring the backup.' }
    } catch {
        $restoreFailure = $_
        Write-Warning 'Restore did not complete. Attempting to return the database to its pre-restore state...'
        try {
            Invoke-RestoreArchive -ArchivePath $safetyDump
            Import-AppEnvironment
            & $node $prismaCli migrate deploy
            if ($LASTEXITCODE -ne 0) { throw 'The previous database migration state could not be re-applied.' }
        } catch {
            $restoreSafeToStart = $false
            throw ('Restore failed: ' + $restoreFailure.Exception.Message + ' Automatic rollback also failed: ' + $_.Exception.Message + '. Keep the safety backup at ' + $safetyDump + ' and contact support.')
        }
        if ($appWasRunning) {
            Start-AppServiceAndWait
            $appWasRunning = $false
        }
        throw ('Restore failed and the previous database was put back. Reason: ' + $restoreFailure.Exception.Message)
    }

    Start-AppServiceAndWait
    $appWasRunning = $false
    Write-Output ''
    Write-Output 'HOUSE OF SCENT DATA RESTORED SUCCESSFULLY'
    Write-Output ('Backup date (UTC): ' + $backupCreatedAt)
    Write-Output ('Backup application version: ' + $backupAppVersion)
    Write-Output 'Existing customer, product, stock, order, staff, branding and offline license records were restored.'
    Write-Output ('A safety snapshot of the database before restore is retained at: ' + $safetyDump)
} catch {
    Write-Error $_
    exit 1
} finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    if ($appWasRunning -and $restoreSafeToStart) {
        try { Start-AppServiceAndWait } catch { Write-Warning ('Could not restart the application service after the restore attempt: ' + $_.Exception.Message) }
    }
    Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
}
