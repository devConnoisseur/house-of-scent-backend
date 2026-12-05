$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms

$DataRoot = $PSScriptRoot
$Compose = Join-Path $DataRoot "docker-compose.yml"
$EnvFile = Join-Path $DataRoot ".env"
$ImageArchive = Join-Path $DataRoot "payload\hos-offline-images.tar.gz"

function New-Secret {
  $bytes = New-Object byte[] 48
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}
function To-DotEnvValue([string]$Value) {
  return ConvertTo-Json -InputObject $Value -Compress
}
function Invoke-Compose([string[]]$ComposeArgs) {
  & docker compose --project-name house-of-scent --project-directory $DataRoot --env-file $EnvFile -f $Compose @ComposeArgs
  if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed: $($ComposeArgs -join ' ')" }
}

Write-Host ""
Write-Host "HOUSE OF SCENT — WINDOWS SETUP" -ForegroundColor Green
Write-Host "The shop app and database run locally. Internet is not needed after installation."
Write-Host ""

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  [System.Windows.Forms.MessageBox]::Show("Docker Desktop is required on the shop computer. Install Docker Desktop with the WSL 2 backend, restart Windows if requested, then run this setup again.", "Docker Desktop required", "OK", "Warning") | Out-Null
  Start-Process "https://www.docker.com/products/docker-desktop/"
  exit 1
}
$desktop = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
if (Test-Path $desktop) { Start-Process $desktop -ErrorAction SilentlyContinue }
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
  & docker info *> $null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $ready) {
  throw "Docker Desktop did not become ready. Open Docker Desktop, wait until it says Engine running, then run setup again."
}
if (-not (Test-Path $ImageArchive)) { throw "Offline application image archive is missing: $ImageArchive" }

$needsBootstrap = $false
$ownerCreated = $false
$port = 3000

if (Test-Path $EnvFile) {
  # Reinstall/upgrade: preserve the original database and JWT secrets. Never rotate
  # these automatically, or an existing PostgreSQL data volume would become inaccessible.
  $existingEnv = [System.IO.File]::ReadAllText($EnvFile)
  if ($existingEnv -notmatch '(?m)^POSTGRES_PASSWORD=.+$' -or $existingEnv -notmatch '(?m)^JWT_SECRET=.+$') {
    throw "Existing .env is incomplete. Do not overwrite it; restore the original configuration or contact support."
  }
  $portMatch = [regex]::Match($existingEnv, '(?m)^SHOP_PORT=([0-9]+)$')
  if ($portMatch.Success) { $port = [int]$portMatch.Groups[1].Value }
  if ($port -lt 1024 -or $port -gt 65535) { throw "The existing SHOP_PORT value is invalid. Restore the original .env or contact support." }
  $needsBootstrap = $existingEnv -match '(?m)^BOOTSTRAP_OWNER_PASSWORD=.+$'
  Write-Host "Existing local configuration found. Preserving database credentials and shop settings."
} else {
  & docker volume inspect "house-of-scent_hos_postgres_data" *> $null
  if ($LASTEXITCODE -eq 0) {
    throw "An existing House of Scent database volume was found but its .env file is missing. Restore the original .env before reinstalling; do not create new database credentials."
  }
  Write-Host "First installation: create the shop owner account."
  $ownerName = Read-Host "Shop owner full name"
  $ownerEmail = (Read-Host "Shop owner email").Trim().ToLowerInvariant()
  $ownerPasswordSecure = Read-Host "Choose an owner password (at least 12 characters)" -AsSecureString
  $ownerPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($ownerPasswordSecure)
  try { $ownerPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ownerPasswordPtr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ownerPasswordPtr) }
  if ([string]::IsNullOrWhiteSpace($ownerName) -or $ownerEmail -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$' -or $ownerPassword.Length -lt 12) {
    throw "Enter a shop owner name, a valid email address and a password of at least 12 characters."
  }
  $portText = Read-Host "Shop web port [3000]"
  if ([string]::IsNullOrWhiteSpace($portText)) { $portText = "3000" }
  if (-not [int]::TryParse($portText, [ref]$port) -or $port -lt 1024 -or $port -gt 65535) {
    throw "Choose a port between 1024 and 65535."
  }
  $supportName = Read-Host "Support display name [House of Scent Support]"
  if ([string]::IsNullOrWhiteSpace($supportName)) { $supportName = "House of Scent Support" }
  $supportPhone = Read-Host "Support phone (optional)"
  $supportWhatsapp = Read-Host "Support WhatsApp (optional)"
  $supportEmail = Read-Host "Support email (optional)"

  $dbPassword = New-Secret
  $jwtSecret = New-Secret
  $envContent = @"
NODE_ENV=production
SHOP_PORT=$port
SHOP_BIND_IP=0.0.0.0
POSTGRES_USER=hos
POSTGRES_PASSWORD=$dbPassword
POSTGRES_DB=house_of_scent
JWT_SECRET=$jwtSecret
JWT_EXPIRES_IN_SECONDS=28800
CORS_ORIGINS=http://localhost:$port
BOOTSTRAP_OWNER_NAME=$(To-DotEnvValue $ownerName)
BOOTSTRAP_OWNER_EMAIL=$(To-DotEnvValue $ownerEmail)
BOOTSTRAP_OWNER_PASSWORD=$(To-DotEnvValue $ownerPassword)
LICENSE_ENFORCEMENT_ENABLED=true
LICENSE_SUPPORT_NAME=$(To-DotEnvValue $supportName)
LICENSE_SUPPORT_PHONE=$(To-DotEnvValue $supportPhone)
LICENSE_SUPPORT_WHATSAPP=$(To-DotEnvValue $supportWhatsapp)
LICENSE_SUPPORT_EMAIL=$(To-DotEnvValue $supportEmail)
"@
  [System.IO.File]::WriteAllText($EnvFile, $envContent, [System.Text.UTF8Encoding]::new($false))
  icacls $EnvFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" "SYSTEM:(F)" "BUILTIN\Administrators:(F)" | Out-Null
  $needsBootstrap = $true
}

Write-Host "Loading offline application and PostgreSQL images..."
& docker load -i $ImageArchive
if ($LASTEXITCODE -ne 0) { throw "Could not load the offline Docker images." }

Invoke-Compose @("up", "-d")
$healthUrl = "http://localhost:$port/api/v1/health/ready"
$healthy = $false
for ($i = 0; $i -lt 90; $i++) {
  try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3
    if ($health.status -eq "ok") { $healthy = $true; break }
  } catch {}
  Start-Sleep -Seconds 2
}
if (-not $healthy) {
  Invoke-Compose @("logs", "--tail", "80", "app")
  throw "House of Scent did not become ready. Check Docker Desktop and the app logs."
}

if ($needsBootstrap) {
  $bootstrapOutput = & docker compose --project-name house-of-scent --project-directory $DataRoot --env-file $EnvFile -f $Compose exec -T app npm run admin:bootstrap-owner 2>&1
  if ($LASTEXITCODE -ne 0 -and (($bootstrapOutput | Out-String) -notmatch "An owner account already exists")) {
    throw "The owner account could not be created: $($bootstrapOutput | Out-String)"
  }
  $ownerCreated = (($bootstrapOutput | Out-String) -notmatch "An owner account already exists")

  # Bootstrap credentials are one-time secrets. Remove them from the local env file
  # and recreate the app container so they are no longer present in its environment.
  $remainingEnv = [System.IO.File]::ReadAllLines($EnvFile) |
    Where-Object { $_ -notmatch '^BOOTSTRAP_OWNER_(NAME|EMAIL|PASSWORD)=' }
  [System.IO.File]::WriteAllLines($EnvFile, $remainingEnv, [System.Text.UTF8Encoding]::new($false))
  if (Get-Variable ownerPasswordSecure -ErrorAction SilentlyContinue) { $ownerPasswordSecure.Dispose() }
  $ownerPassword = $null
  Invoke-Compose @("up", "-d", "--force-recreate", "app")

  $readyAfterCleanup = $false
  for ($i = 0; $i -lt 60; $i++) {
    try {
      $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3
      if ($health.status -eq "ok") { $readyAfterCleanup = $true; break }
    } catch {}
    Start-Sleep -Seconds 2
  }
  if (-not $readyAfterCleanup) { throw "House of Scent did not restart cleanly after first-run setup." }
} else {
  Write-Host "Existing owner account and local configuration retained."
}

try {
  if (-not (Get-NetFirewallRule -DisplayName "House of Scent - Private LAN" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "House of Scent - Private LAN" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
  }
  if (-not (Get-NetFirewallRule -DisplayName "House of Scent - Block Public" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "House of Scent - Block Public" -Direction Inbound -Action Block -Protocol TCP -LocalPort $port -Profile Public | Out-Null
  }
} catch {
  Write-Warning "Windows Firewall rules could not be created automatically. Allow TCP $port on the Private network profile only and block it on Public."
}

$ip = Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.InterfaceAlias -notmatch "vEthernet|Loopback" } |
  Select-Object -First 1 -ExpandProperty IPAddress
Write-Host ""
Write-Host "HOUSE OF SCENT IS READY" -ForegroundColor Green
if ($ownerCreated) { Write-Host "The new owner account was created. Sign in using the email you entered." }
else { Write-Host "Existing owner account retained. Use the existing login credentials." }
Write-Host ("Server URL: http://localhost:{0}" -f $port)
if ($ip) { Write-Host ("Other shop computers on the same private Wi-Fi: http://{0}:{1}" -f $ip, $port) }
Write-Host "Daily database backups are saved in: $DataRoot\backups"
Write-Host "Keep Docker Desktop set to start with Windows. Do not expose this app to the public internet."
Start-Process ("http://localhost:{0}" -f $port)
)
  if ($portMatch.Success) { $port = [int]$portMatch.Groups[1].Value }
  if ($port -lt 1024 -or $port -gt 65535) { throw "The existing SHOP_PORT value is invalid. Restore the original .env or contact support." }
  $needsBootstrap = $existingEnv -match '(?m)^BOOTSTRAP_OWNER_PASSWORD=.+$'
  Write-Host "Existing local configuration found. Preserving database credentials and shop settings."
} else {
  Write-Host "First installation: create the shop owner account."
  $ownerName = Read-Host "Shop owner full name"
  $ownerEmail = (Read-Host "Shop owner email").Trim().ToLowerInvariant()
  $ownerPasswordSecure = Read-Host "Choose an owner password (at least 12 characters)" -AsSecureString
  $ownerPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($ownerPasswordSecure)
  try { $ownerPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ownerPasswordPtr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ownerPasswordPtr) }
  if ([string]::IsNullOrWhiteSpace($ownerName) -or $ownerEmail -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$' -or $ownerPassword.Length -lt 12) {
    throw "Enter a shop owner name, a valid email address and a password of at least 12 characters."
  }
  $portText = Read-Host "Shop web port [3000]"
  if ([string]::IsNullOrWhiteSpace($portText)) { $portText = "3000" }
  if (-not [int]::TryParse($portText, [ref]$port) -or $port -lt 1024 -or $port -gt 65535) {
    throw "Choose a port between 1024 and 65535."
  }
  $supportName = Read-Host "Support display name [House of Scent Support]"
  if ([string]::IsNullOrWhiteSpace($supportName)) { $supportName = "House of Scent Support" }
  $supportPhone = Read-Host "Support phone (optional)"
  $supportWhatsapp = Read-Host "Support WhatsApp (optional)"
  $supportEmail = Read-Host "Support email (optional)"

  $dbPassword = New-Secret
  $jwtSecret = New-Secret
  $envContent = @"
NODE_ENV=production
SHOP_PORT=$port
SHOP_BIND_IP=0.0.0.0
POSTGRES_USER=hos
POSTGRES_PASSWORD=$dbPassword
POSTGRES_DB=house_of_scent
JWT_SECRET=$jwtSecret
JWT_EXPIRES_IN_SECONDS=28800
CORS_ORIGINS=http://localhost:$port
BOOTSTRAP_OWNER_NAME=$(To-DotEnvValue $ownerName)
BOOTSTRAP_OWNER_EMAIL=$(To-DotEnvValue $ownerEmail)
BOOTSTRAP_OWNER_PASSWORD=$(To-DotEnvValue $ownerPassword)
LICENSE_ENFORCEMENT_ENABLED=true
LICENSE_SUPPORT_NAME=$(To-DotEnvValue $supportName)
LICENSE_SUPPORT_PHONE=$(To-DotEnvValue $supportPhone)
LICENSE_SUPPORT_WHATSAPP=$(To-DotEnvValue $supportWhatsapp)
LICENSE_SUPPORT_EMAIL=$(To-DotEnvValue $supportEmail)
"@
  [System.IO.File]::WriteAllText($EnvFile, $envContent, [System.Text.UTF8Encoding]::new($false))
  icacls $EnvFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" "SYSTEM:(F)" "BUILTIN\Administrators:(F)" | Out-Null
  $needsBootstrap = $true
}

Write-Host "Loading offline application and PostgreSQL images..."
& docker load -i $ImageArchive
if ($LASTEXITCODE -ne 0) { throw "Could not load the offline Docker images." }

Invoke-Compose @("up", "-d")
$healthUrl = "http://localhost:$port/api/v1/health/ready"
$healthy = $false
for ($i = 0; $i -lt 90; $i++) {
  try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3
    if ($health.status -eq "ok") { $healthy = $true; break }
  } catch {}
  Start-Sleep -Seconds 2
}
if (-not $healthy) {
  Invoke-Compose @("logs", "--tail", "80", "app")
  throw "House of Scent did not become ready. Check Docker Desktop and the app logs."
}

if ($needsBootstrap) {
  $bootstrapOutput = & docker compose --project-name house-of-scent --project-directory $DataRoot --env-file $EnvFile -f $Compose exec -T app npm run admin:bootstrap-owner 2>&1
  if ($LASTEXITCODE -ne 0 -and (($bootstrapOutput | Out-String) -notmatch "An owner account already exists")) {
    throw "The owner account could not be created: $($bootstrapOutput | Out-String)"
  }
  $ownerCreated = (($bootstrapOutput | Out-String) -notmatch "An owner account already exists")

  # Bootstrap credentials are one-time secrets. Remove them from the local env file
  # and recreate the app container so they are no longer present in its environment.
  $remainingEnv = [System.IO.File]::ReadAllLines($EnvFile) |
    Where-Object { $_ -notmatch '^BOOTSTRAP_OWNER_(NAME|EMAIL|PASSWORD)=' }
  [System.IO.File]::WriteAllLines($EnvFile, $remainingEnv, [System.Text.UTF8Encoding]::new($false))
  if (Get-Variable ownerPasswordSecure -ErrorAction SilentlyContinue) { $ownerPasswordSecure.Dispose() }
  $ownerPassword = $null
  Invoke-Compose @("up", "-d", "--force-recreate", "app")

  $readyAfterCleanup = $false
  for ($i = 0; $i -lt 60; $i++) {
    try {
      $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3
      if ($health.status -eq "ok") { $readyAfterCleanup = $true; break }
    } catch {}
    Start-Sleep -Seconds 2
  }
  if (-not $readyAfterCleanup) { throw "House of Scent did not restart cleanly after first-run setup." }
} else {
  Write-Host "Existing owner account and local configuration retained."
}

try {
  if (-not (Get-NetFirewallRule -DisplayName "House of Scent - Private LAN" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "House of Scent - Private LAN" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
  }
  if (-not (Get-NetFirewallRule -DisplayName "House of Scent - Block Public" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "House of Scent - Block Public" -Direction Inbound -Action Block -Protocol TCP -LocalPort $port -Profile Public | Out-Null
  }
} catch {
  Write-Warning "Windows Firewall rules could not be created automatically. Allow TCP $port on the Private network profile only and block it on Public."
}

$ip = Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.InterfaceAlias -notmatch "vEthernet|Loopback" } |
  Select-Object -First 1 -ExpandProperty IPAddress
Write-Host ""
Write-Host "HOUSE OF SCENT IS READY" -ForegroundColor Green
if ($ownerCreated) { Write-Host "The new owner account was created. Sign in using the email you entered." }
else { Write-Host "Existing owner account retained. Use the existing login credentials." }
Write-Host ("Server URL: http://localhost:{0}" -f $port)
if ($ip) { Write-Host ("Other shop computers on the same private Wi-Fi: http://{0}:{1}" -f $ip, $port) }
Write-Host "Daily database backups are saved in: $DataRoot\backups"
Write-Host "Keep Docker Desktop set to start with Windows. Do not expose this app to the public internet."
Start-Process ("http://localhost:{0}" -f $port)
