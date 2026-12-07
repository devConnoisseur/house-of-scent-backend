$ErrorActionPreference = 'Stop'
$configPath = Join-Path $env:ProgramData 'HouseOfScent\app.env'
$dataRoot = Join-Path $env:ProgramData 'HouseOfScent'
$backupRoot = Join-Path $dataRoot 'backups'
$logPath = Join-Path $dataRoot 'logs\backup.log'
$pgBin = Join-Path $dataRoot 'PostgreSQL\server\bin'

function Write-BackupLog {
    param([string]$Message)
    $line = '[' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '] ' + $Message
    Add-Content -LiteralPath $logPath -Value $line -Encoding UTF8
    Write-Output $line
}

try {
    if (-not (Test-Path -LiteralPath $configPath)) { throw 'Local application configuration was not found.' }
    $databaseUrl = $null
    foreach ($line in [System.IO.File]::ReadAllLines($configPath)) {
        if ($line -match '^DATABASE_URL=(.*)$') { $databaseUrl = $Matches[1]; break }
    }
    if ($databaseUrl -notmatch '^postgresql://hos:([^@]+)@127\.0\.0\.1:(\d+)/house_of_scent\?schema=public$') {
        throw 'Local database connection configuration is invalid.'
    }
    $dbPassword = $Matches[1]
    $dbPort = [int]$Matches[2]
    $pgDump = Join-Path $pgBin 'pg_dump.exe'
    $pgRestore = Join-Path $pgBin 'pg_restore.exe'
    if (-not (Test-Path -LiteralPath $pgDump) -or -not (Test-Path -LiteralPath $pgRestore)) {
        throw 'PostgreSQL backup utilities were not found.'
    }

    New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
    & icacls.exe $backupRoot /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /T /C | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not secure the local backup directory permissions.' }
    $backupFile = Join-Path $backupRoot ('house_of_scent_' + (Get-Date -Format 'yyyyMMdd_HHmmss') + '.dump')
    $env:PGPASSWORD = $dbPassword
    & $pgDump --no-owner --no-privileges --format=custom --host=127.0.0.1 --port=$dbPort --username=hos --dbname=house_of_scent --file=$backupFile
    if ($LASTEXITCODE -ne 0) {
        Remove-Item -LiteralPath $backupFile -Force -ErrorAction SilentlyContinue
        throw 'pg_dump failed. No incomplete backup was retained.'
    }
    if ((Get-Item -LiteralPath $backupFile).Length -le 0) {
        Remove-Item -LiteralPath $backupFile -Force -ErrorAction SilentlyContinue
        throw 'The database backup is empty.'
    }
    & $pgRestore --list $backupFile | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Remove-Item -LiteralPath $backupFile -Force -ErrorAction SilentlyContinue
        throw 'The database backup failed its archive integrity check.'
    }

    Get-ChildItem -LiteralPath $backupRoot -File -Filter 'house_of_scent_*.dump' |
        Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } |
        Remove-Item -Force

    Write-BackupLog "Backup completed and verified: $([System.IO.Path]::GetFileName($backupFile))"
    Write-Output "BACKUP_FILE=$backupFile"
} catch {
    Write-BackupLog ('BACKUP FAILED: ' + $_.Exception.Message)
    exit 1
} finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}
