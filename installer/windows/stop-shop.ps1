$ErrorActionPreference = "Stop"
$DataRoot = $PSScriptRoot
& docker compose --project-name house-of-scent --project-directory $DataRoot --env-file (Join-Path $DataRoot ".env") -f (Join-Path $DataRoot "docker-compose.yml") stop
if ($LASTEXITCODE -ne 0) { throw "House of Scent could not be stopped cleanly." }
Write-Host "House of Scent is stopped. Your database and backups have been preserved."
