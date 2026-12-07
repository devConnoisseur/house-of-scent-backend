#Requires -RunAsAdministrator
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$DestinationPath,
    [string]$SourceBackupFile
)

$ErrorActionPreference = 'Stop'
$dataRoot = Join-Path $env:ProgramData 'HouseOfScent'
$backupRoot = Join-Path $dataRoot 'backups'
$installRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backupScript = Join-Path $PSScriptRoot 'backup-house-of-scent.ps1'
$powerShellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$staging = Join-Path $env:TEMP ('HouseOfScentExport-' + [guid]::NewGuid().ToString('N'))
$temporaryZip = Join-Path $env:TEMP ('HouseOfScent-Backup-' + [guid]::NewGuid().ToString('N') + '.zip')

try {
    if (-not (Test-Path -LiteralPath $DestinationPath)) {
        New-Item -ItemType Directory -Force -Path $DestinationPath | Out-Null
    }
    $destination = (Resolve-Path -LiteralPath $DestinationPath).Path
    if (-not (Test-Path -LiteralPath $backupScript)) { throw 'The House of Scent backup script was not found.' }

    if ($SourceBackupFile) {
        if ([System.IO.Path]::GetExtension($SourceBackupFile).ToLowerInvariant() -ne '.dump' -or
            -not (Test-Path -LiteralPath $SourceBackupFile -PathType Leaf)) {
            throw 'SourceBackupFile must point to an existing House of Scent .dump backup.'
        }
        $latestBackup = Get-Item -LiteralPath $SourceBackupFile
        $pgRestore = Join-Path $env:ProgramData 'HouseOfScent\PostgreSQL\server\bin\pg_restore.exe'
        & $pgRestore --list $latestBackup.FullName | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'The selected historical backup failed its archive integrity check.' }
        Write-Output ('Exporting selected historical backup: ' + $latestBackup.Name)
    } else {
        Write-Output 'Creating and verifying a fresh local database backup...'
        & $powerShellExe -NoProfile -ExecutionPolicy Bypass -File $backupScript
        if ($LASTEXITCODE -ne 0) { throw 'The local database backup failed. Check ProgramData\HouseOfScent\logs\backup.log.' }

        $latestBackup = Get-ChildItem -LiteralPath $backupRoot -File -Filter 'house_of_scent_*.dump' |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
        if (-not $latestBackup) { throw 'No verified local database backup was found.' }
    }

    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    $databaseFile = Join-Path $staging 'database.dump'
    Copy-Item -LiteralPath $latestBackup.FullName -Destination $databaseFile -Force
    $hash = (Get-FileHash -LiteralPath $databaseFile -Algorithm SHA256).Hash.ToLowerInvariant()
    $versionFile = Join-Path $installRoot 'BUILD-VERSION.txt'
    $appVersion = if (Test-Path -LiteralPath $versionFile) {
        (Get-Content -LiteralPath $versionFile -Raw).Trim()
    } else { 'unknown' }

    $manifest = [ordered]@{
        product = 'HOUSE_OF_SCENT'
        formatVersion = 1
        createdAtUtc = $latestBackup.LastWriteTimeUtc.ToString('o')
        applicationVersion = $appVersion
        databaseFile = 'database.dump'
        sha256 = $hash
    }
    $manifest | ConvertTo-Json -Depth 4 |
        Set-Content -LiteralPath (Join-Path $staging 'manifest.json') -Encoding UTF8
    @'
HOUSE OF SCENT PORTABLE BACKUP

This archive contains the shop database only. It does not contain passwords,
database connection secrets or vendor signing keys.

Keep this file on an encrypted USB drive or other access-controlled storage.
It contains business records and customer names/phone numbers.

To restore:
1. Install House of Scent on the replacement Windows PC.
2. Open PowerShell as Administrator.
3. Run restore-shop-backup.ps1 and pass this ZIP file as -BackupFile.
4. Sign in with the owner/staff accounts contained in this backup.

Restoring replaces the target shop database with this backup. Changes made
after the backup time will not be present.
'@ | Set-Content -LiteralPath (Join-Path $staging 'RESTORE-INSTRUCTIONS.txt') -Encoding UTF8

    Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $temporaryZip -CompressionLevel Optimal -Force
    $fileName = 'HouseOfScent-Backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.zip'
    $finalPath = Join-Path $destination $fileName
    Copy-Item -LiteralPath $temporaryZip -Destination $finalPath -Force
    Write-Output ''
    Write-Output 'PORTABLE BACKUP CREATED'
    Write-Output $finalPath
    Write-Output ('SHA-256: ' + (Get-FileHash -LiteralPath $finalPath -Algorithm SHA256).Hash.ToLowerInvariant())
    Write-Output 'Copy this ZIP to a second safe location. Do not leave the only copy beside the shop PC.'
} catch {
    Write-Error $_
    exit 1
} finally {
    Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $temporaryZip -Force -ErrorAction SilentlyContinue
}
