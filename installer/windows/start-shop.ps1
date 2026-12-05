$ErrorActionPreference = "Stop"
$DataRoot = $PSScriptRoot
$Compose = Join-Path $DataRoot "docker-compose.yml"
$EnvFile = Join-Path $DataRoot ".env"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop is not installed. Install Docker Desktop with the WSL 2 backend, then run House of Scent again."
}
& docker compose --project-name house-of-scent --project-directory $DataRoot --env-file $EnvFile -f $Compose up -d
if ($LASTEXITCODE -ne 0) { throw "House of Scent could not start. Open Docker Desktop and try again." }
Start-Process "http://localhost:3000"
