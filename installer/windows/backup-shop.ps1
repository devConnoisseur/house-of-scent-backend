$ErrorActionPreference = "Stop"
$DataRoot = $PSScriptRoot
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupDir = Join-Path $DataRoot "backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$file = Join-Path $backupDir "house_of_scent_manual_$stamp.dump"
$compose = Join-Path $DataRoot "docker-compose.yml"
$envFile = Join-Path $DataRoot ".env"
$quote = [char]34
$arguments = "compose --project-name house-of-scent --project-directory $quote$DataRoot$quote --env-file $quote$envFile$quote -f $quote$compose$quote exec -T postgres pg_dump -Fc -U hos house_of_scent"
$process = New-Object System.Diagnostics.Process
$process.StartInfo.FileName = "docker"
$process.StartInfo.Arguments = $arguments
$process.StartInfo.WorkingDirectory = $DataRoot
$process.StartInfo.UseShellExecute = $false
$process.StartInfo.RedirectStandardOutput = $true
$process.StartInfo.RedirectStandardError = $true
if (-not $process.Start()) { throw "Could not start Docker for the backup." }
$stream = [System.IO.File]::Create($file)
try { $process.StandardOutput.BaseStream.CopyTo($stream) } finally { $stream.Dispose() }
$errorText = $process.StandardError.ReadToEnd()
$process.WaitForExit()
if ($process.ExitCode -ne 0) {
  Remove-Item $file -Force -ErrorAction SilentlyContinue
  throw "Backup failed: $errorText"
}
Write-Host "Backup created: $file"
