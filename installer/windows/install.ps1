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
Write-Host "HOUSE OF SCENT — FIRST-TIME SETUP" -ForegroundColor Green
Write-Host "This setup runs locally. Internet is not needed after Docker Desktop and the offline images are installed."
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
  throw "Docker Desktop did not become ready. Open Docker Desktop, wait until it says Engine running, then run install.ps1 again."
}
if (-not (Test-Path $ImageArchive)) { throw "Offline application image archive is missing: $ImageArchive" }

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
$port = 0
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
[System.IO.File]::WriteAllText($EnvFile, $envContent, (New-Object System.Text.UTF8Encoding($false)))
icacls $EnvFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" "SYSTEM:(F)" "BUILTIN\Administrators:(F)" | Out-Null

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

$bootstrapOutput = & docker compose --project-name house-of-scent --project-directory $DataRoot --env-file $EnvFile -f $Compose exec -T app npm run admin:bootstrap-owner 2>&1
if ($LASTEXITCODE -ne 0 -and (($bootstrapOutput | Out-String) -notmatch "An owner account already exists")) {
  throw "The owner account could not be created: $($bootstrapOutput | Out-String)"
}

# Bootstrap credentials are one-time secrets. Remove them from the local env file
# and recreate the app container so they are no longer present in its environment.
$remainingEnv = [System.IO.File]::ReadAllLines($EnvFile) |
  Where-Object { $_ -notmatch '^BOOTSTRAP_OWNER_(NAME|EMAIL|PASSWORD)=' }
[System.IO.File]::WriteAllLines($EnvFile, $remainingEnv, (New-Object System.Text.UTF8Encoding($false)))
$ownerPassword = $null
$ownerPasswordSecure.Dispose()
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

try {
  if (-not (Get-NetFirewallRule -DisplayName "House of Scent - Private LAN" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "House of Scent - Private LAN" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -Profile Private | Out-Null
  }
  if (-not (Get-NetFirewallRule -DisplayName "House of Scent - Block Public" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "House of Scent - Block Public" -Direction Inbound -Action Block -Protocol TCP -LocalPort $port -Profile Public | Out-Null
  }
} catch {
  Write-Warning "Windows Firewall rule could not be created automatically. Allow TCP $port on the Private network profile only."
}

$ip = Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.InterfaceAlias -notmatch "vEthernet|Loopback" } |
  Select-Object -First 1 -ExpandProperty IPAddress
Write-Host ""
Write-Host "HOUSE OF SCENT IS INSTALLED" -ForegroundColor Green
Write-Host "Owner login: $ownerEmail"
Write-Host ("Server URL: http://localhost:{0}" -f $port)
if ($ip) { Write-Host ("Other shop computers on the same private Wi-Fi: http://{0}:{1}" -f $ip, $port) }
Write-Host "Daily database backups are saved in: $DataRoot\backups"
Write-Host "Keep Docker Desktop set to start with Windows. Do not expose this app to the public internet."
Start-Process ("http://localhost:{0}" -f $port)
