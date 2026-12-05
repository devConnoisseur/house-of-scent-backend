$ErrorActionPreference = "Stop"
$DataRoot = $PSScriptRoot
$Compose = Join-Path $DataRoot "docker-compose.yml"
$EnvFile = Join-Path $DataRoot ".env"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop is not installed. Install Docker Desktop with the WSL 2 backend, then run House of Scent again."
}
$desktop = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
if (Test-Path $desktop) { Start-Process $desktop -ErrorAction SilentlyContinue }
$engineReady = $false
for ($i = 0; $i -lt 60; $i++) {
  & docker info *> $null
  if ($LASTEXITCODE -eq 0) { $engineReady = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $engineReady) { throw "Docker Desktop is not ready. Open it and wait until the engine is running." }
& docker compose --project-name house-of-scent --project-directory $DataRoot --env-file $EnvFile -f $Compose up -d
if ($LASTEXITCODE -ne 0) { throw "House of Scent could not start. Open Docker Desktop and try again." }
$portLine = Select-String -Path $EnvFile -Pattern '^SHOP_PORT=(\d+)$' | Select-Object -First 1
$port = if ($portLine) { $portLine.Matches[0].Groups[1].Value } else { "3000" }
Start-Process ("http://localhost:{0}" -f $port)
