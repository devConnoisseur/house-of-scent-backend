#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $repoRoot

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments, [string]$Description)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Description failed with exit code $LASTEXITCODE." }
}

if (-not [Environment]::Is64BitOperatingSystem) { throw 'Build the installer on 64-bit Windows.' }
$nodeCommand = Get-Command node.exe -ErrorAction Stop
$nodeVersionText = (& $nodeCommand.Source --version).Trim().TrimStart('v')
$nodeVersion = [version]$nodeVersionText
if ($nodeVersion.Major -lt 22) { throw 'Node.js 22 or later is required to build the installer.' }
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCommand) { $npmCommand = Get-Command npm -ErrorAction Stop }

$programFilesX86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
$possibleIscc = @(
    (Join-Path $programFilesX86 'Inno Setup 6\ISCC.exe'),
    (Join-Path $env:ProgramFiles 'Inno Setup 6\ISCC.exe')
)
$isccCommand = Get-Command ISCC.exe -ErrorAction SilentlyContinue
$iscc = if ($isccCommand) { $isccCommand.Source } else { $possibleIscc | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1 }
if (-not $iscc) { throw 'Inno Setup 6 is required. Install it from https://jrsoftware.org/isdl.php and rerun this script.' }

$env:DATABASE_URL = 'postgresql://hos:build-only-password@127.0.0.1:5432/house_of_scent?schema=public'
$env:JWT_SECRET = 'build-only-secret-with-more-than-32-characters'
$env:NODE_ENV = 'test'

Write-Output 'Installing development dependencies...'
Invoke-Checked $npmCommand.Source @('install', '--no-package-lock', '--no-audit', '--no-fund') 'npm install'
Invoke-Checked $npmCommand.Source @('run', 'prisma:generate') 'Prisma Client generation'
Invoke-Checked $npmCommand.Source @('run', 'prisma:validate') 'Prisma schema validation'
Invoke-Checked $nodeCommand.Source @('--check', 'public/app.js') 'Browser JavaScript syntax check'
Invoke-Checked $nodeCommand.Source @('--check', 'scripts/bootstrap-owner.js') 'Owner bootstrap syntax check'
Invoke-Checked $nodeCommand.Source @('--check', 'scripts/windows-service.js') 'Windows service runner syntax check'

foreach ($file in Get-ChildItem -LiteralPath (Join-Path $repoRoot 'scripts\windows') -Filter '*.ps1') {
    $tokens = $null
    $parseErrors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$tokens, [ref]$parseErrors) | Out-Null
    if ($parseErrors.Count -gt 0) { throw "PowerShell syntax error in $($file.Name): $($parseErrors[0].Message)" }
}

if (-not $SkipTests) {
    Write-Output 'Running unit tests (database-backed tests under test\ are run separately)...'
    Invoke-Checked $npmCommand.Source @('test', '--', '--runInBand', '--testPathIgnorePatterns=test/') 'Jest unit tests'
}

Write-Output 'Building the NestJS application...'
Invoke-Checked $npmCommand.Source @('run', 'build') 'NestJS production build'
if (-not (Test-Path -LiteralPath (Join-Path $repoRoot 'dist\main.js'))) { throw 'dist\main.js was not produced.' }

$publicKeyFile = Join-Path $repoRoot 'src\licensing\license-public-key.ts'
if (-not (Select-String -LiteralPath $publicKeyFile -Pattern 'BEGIN PUBLIC KEY' -Quiet)) {
    throw 'The vendor public license verification key is not configured. Do not build a licensed customer installer without it.'
}

$downloadRoot = Join-Path $repoRoot 'build\downloads'
$stage = Join-Path $repoRoot 'build\windows'
$artifactRoot = Join-Path $repoRoot 'artifacts'
New-Item -ItemType Directory -Force -Path $downloadRoot, $artifactRoot | Out-Null
if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }

function Download-File {
    param([string]$Url, [string]$Path)
    Write-Output "Downloading $Url"
    Invoke-WebRequest -Uri $Url -OutFile $Path -UseBasicParsing
    if (-not (Test-Path -LiteralPath $Path) -or (Get-Item -LiteralPath $Path).Length -lt 100000) {
        throw "Download is missing or unexpectedly small: $Path"
    }
}
function Assert-Authenticode {
    param([string]$Path, [string]$SubjectPattern, [string]$Description)
    $signature = Get-AuthenticodeSignature -FilePath $Path
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch $SubjectPattern) {
        throw "$Description does not have a valid expected publisher signature."
    }
}

$postgresUrl = 'https://get.enterprisedb.com/postgresql/postgresql-16.16-1-windows-x64.exe'
$postgresInstaller = Join-Path $downloadRoot 'postgresql-16.16-1-windows-x64.exe'
$postgresChecksum = Join-Path $downloadRoot 'postgresql-16.16.sha256'
Download-File $postgresUrl $postgresInstaller
Invoke-WebRequest -Uri ($postgresUrl + '.sha256') -OutFile $postgresChecksum -UseBasicParsing
$checksumText = Get-Content -LiteralPath $postgresChecksum -Raw
$expectedPostgresHash = [regex]::Match($checksumText, '[A-Fa-f0-9]{64}').Value.ToLowerInvariant()
if (-not $expectedPostgresHash) { throw 'The official PostgreSQL checksum file did not contain a SHA-256 digest.' }
$actualPostgresHash = (Get-FileHash -LiteralPath $postgresInstaller -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualPostgresHash -ne $expectedPostgresHash) { throw 'PostgreSQL installer SHA-256 verification failed.' }
Assert-Authenticode $postgresInstaller 'EnterpriseDB|EDB' 'PostgreSQL installer'

$vcRedist = Join-Path $downloadRoot 'vc_redist.x64.exe'
Download-File 'https://aka.ms/vs/17/release/vc_redist.x64.exe' $vcRedist
Assert-Authenticode $vcRedist 'Microsoft Corporation' 'Microsoft Visual C++ runtime'

$winSw = Join-Path $downloadRoot 'HouseOfScentService.exe'
Download-File 'https://github.com/winsw/winsw/releases/download/v2.14.2/WinSW.NET462.exe' $winSw
$expectedWinSwHash = '362b15af2f8914e56f79b47f464b3ed3b51e11c7aba13a3d33cb536e7e0cdb69'
$actualWinSwHash = (Get-FileHash -LiteralPath $winSw -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualWinSwHash -ne $expectedWinSwHash) { throw 'WinSW service wrapper SHA-256 verification failed.' }

New-Item -ItemType Directory -Force -Path $stage, (Join-Path $stage 'scripts'), (Join-Path $stage 'scripts\windows'), (Join-Path $stage 'runtime'), (Join-Path $stage 'redist'), (Join-Path $stage 'service') | Out-Null
foreach ($directory in @('dist', 'prisma', 'public')) {
    Copy-Item -LiteralPath (Join-Path $repoRoot $directory) -Destination $stage -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $repoRoot 'package.json') -Destination $stage -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'scripts\bootstrap-owner.js') -Destination (Join-Path $stage 'scripts\bootstrap-owner.js') -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'scripts\windows-service.js') -Destination (Join-Path $stage 'scripts\windows-service.js') -Force
Get-ChildItem -LiteralPath (Join-Path $repoRoot 'scripts\windows') -File |
    Where-Object { $_.Name -ne 'build-installer.ps1' } |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $stage 'scripts\windows') -Force }
Copy-Item -LiteralPath (Join-Path $repoRoot 'service\HouseOfScentService.xml') -Destination (Join-Path $stage 'service\HouseOfScentService.xml') -Force
Copy-Item -LiteralPath $nodeCommand.Source -Destination (Join-Path $stage 'runtime\node.exe') -Force
Copy-Item -LiteralPath $postgresInstaller -Destination (Join-Path $stage 'redist\postgresql-16.16-1-windows-x64.exe') -Force
Copy-Item -LiteralPath $vcRedist -Destination (Join-Path $stage 'redist\vc_redist.x64.exe') -Force
Copy-Item -LiteralPath $winSw -Destination (Join-Path $stage 'service\HouseOfScentService.exe') -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'installer\Windows-Client-Guide.txt') -Destination (Join-Path $stage 'INSTALLATION-GUIDE.txt') -Force

$version = (& $nodeCommand.Source -p "require('./package.json').version").Trim()
Set-Content -LiteralPath (Join-Path $stage 'BUILD-VERSION.txt') -Value $version -Encoding UTF8
Write-Output 'Installing production-only dependencies into the Windows payload...'
Invoke-Checked $npmCommand.Source @('install', '--prefix', $stage, '--omit=dev', '--no-package-lock', '--no-audit', '--no-fund') 'Production dependency packaging'
$stagePrisma = Join-Path $stage 'node_modules\prisma\build\index.js'
Invoke-Checked $nodeCommand.Source @($stagePrisma, 'generate', '--schema', (Join-Path $stage 'prisma\schema.prisma')) 'Packaged Prisma Client generation'

if (Get-ChildItem -LiteralPath $stage -Recurse -File -Include '*private*.pem', 'license-private.pem') {
    throw 'A private signing key was found in the customer payload. Refusing to package it.'
}
if (Test-Path -LiteralPath (Join-Path $stage '.secrets')) {
    throw 'A secrets directory must never be present in the customer payload.'
}

New-Item -ItemType Directory -Force -Path $artifactRoot | Out-Null
$setupFiles = Get-ChildItem -LiteralPath $artifactRoot -Filter 'HouseOfScent-Setup-*-x64.exe'
$setupFiles | Remove-Item -Force
$setupScript = Join-Path $repoRoot 'installer\HouseOfScent.iss'
Invoke-Checked $iscc @("/DAppVersion=$version", "/DBuildDir=$stage", "/DOutputDir=$artifactRoot", $setupScript) 'Inno Setup compilation'

$setup = Get-ChildItem -LiteralPath $artifactRoot -Filter "HouseOfScent-Setup-$version-x64.exe" | Select-Object -First 1
if (-not $setup) { throw 'Inno Setup did not produce the expected Windows installer.' }
$hash = (Get-FileHash -LiteralPath $setup.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
"SHA256  $($setup.Name)  $hash" | Set-Content -LiteralPath (Join-Path $artifactRoot 'SHA256SUMS.txt') -Encoding ASCII

Write-Output ''
Write-Output 'WINDOWS INSTALLER BUILD COMPLETE'
Write-Output $setup.FullName
Write-Output ('Size: ' + [math]::Round($setup.Length / 1MB, 1) + ' MB')
Write-Output ('SHA-256: ' + $hash)
Write-Output 'No GitHub Actions, CI/CD workflow or cloud build was used.'
