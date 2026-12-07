#Requires -RunAsAdministrator
param([string]$OwnerFile)
$ErrorActionPreference = 'Stop'
$installRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$dataRoot = Join-Path $env:ProgramData 'HouseOfScent'
$logsRoot = Join-Path $dataRoot 'logs'
$configPath = Join-Path $dataRoot 'app.env'
$adminSecretPath = Join-Path $dataRoot 'postgres-superuser.secret'
$pgRoot = Join-Path $dataRoot 'PostgreSQL\server'
$pgData = Join-Path $dataRoot 'PostgreSQL\data'
$pgServiceName = 'HouseOfScentPostgres'
$appServiceName = 'HouseOfScentApp'
$firewallRuleName = 'House of Scent Local Network'
New-Item -ItemType Directory -Force -Path $dataRoot, $logsRoot | Out-Null
Start-Transcript -Path (Join-Path $logsRoot 'installer.log') -Append | Out-Null

function New-RandomSecret {
    param([int]$ByteCount = 36)
    $bytes = New-Object byte[] $ByteCount
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}
function Get-FreeTcpPort {
    param([int[]]$Candidates)
    foreach ($candidate in $Candidates) {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $candidate)
        try { $listener.Start(); $listener.Stop(); return $candidate }
        catch { try { $listener.Stop() } catch {} }
    }
    throw 'No free local port was found. Close applications using the required ports and retry.'
}
function Get-EnvValue {
    param([string]$Path, [string]$Name)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    foreach ($line in [System.IO.File]::ReadAllLines($Path)) {
        if ($line -match ('^' + [regex]::Escape($Name) + '=(.*)$')) { return $Matches[1] }
    }
    return $null
}
function Set-PrivateFileAcl {
    param([string]$Path, [bool]$AllowLocalServiceRead = $false)
    $grant = @('*S-1-5-18:(F)', '*S-1-5-32-544:(F)')
    if ($AllowLocalServiceRead) { $grant += '*S-1-5-19:(R)' }
    & icacls.exe $Path /inheritance:r /grant:r $grant /C | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not secure permissions on $Path" }
}
function Import-AppEnvironment {
    foreach ($line in [System.IO.File]::ReadAllLines($configPath)) {
        if ($line -match '^\s*#' -or $line -notmatch '^([A-Z0-9_]+)=(.*)$') { continue }
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
    }
    $env:HOS_CONFIG_PATH = $configPath
}

try {
    $node = Join-Path $installRoot 'runtime\node.exe'
    $pgInstaller = Join-Path $installRoot 'redist\postgresql-16.16-1-windows-x64.exe'
    $vcRedist = Join-Path $installRoot 'redist\vc_redist.x64.exe'
    $pgBin = Join-Path $pgRoot 'bin'
    $psql = Join-Path $pgBin 'psql.exe'
    $pgIsReady = Join-Path $pgBin 'pg_isready.exe'
    $serviceExe = Join-Path $installRoot 'service\HouseOfScentService.exe'
    foreach ($required in @($node, $pgInstaller, $vcRedist, $serviceExe)) {
        if (-not (Test-Path -LiteralPath $required)) { throw "Installer file is missing: $required" }
    }

    Write-Output 'Checking the bundled Microsoft Visual C++ runtime...'
    $vcProcess = Start-Process -FilePath $vcRedist -ArgumentList @('/install', '/quiet', '/norestart') -Wait -PassThru -WindowStyle Hidden
    if ($vcProcess.ExitCode -notin @(0, 1638, 3010)) {
        throw "Microsoft Visual C++ runtime installation failed (exit code $($vcProcess.ExitCode))."
    }

    if (-not (Test-Path -LiteralPath $configPath) -and (Get-Service -Name $pgServiceName -ErrorAction SilentlyContinue)) {
        throw 'A House of Scent PostgreSQL service already exists but its local configuration is missing. Do not create a new database; restore ProgramData\HouseOfScent or contact support.'
    }

    if (-not (Test-Path -LiteralPath $configPath)) {
        $appPort = Get-FreeTcpPort -Candidates @(3000, 3005, 3010, 3100, 3200)
        $dbPort = Get-FreeTcpPort -Candidates @(54329, 54330, 54331, 54332, 54333, 54334)
        $dbPassword = New-RandomSecret
        $jwtSecret = New-RandomSecret
        $pgSuperPassword = 'Aa1!' + (New-RandomSecret)
        $pgServicePassword = 'Bb2!' + (New-RandomSecret)
        $databaseUrl = "postgresql://hos:$dbPassword@127.0.0.1:$dbPort/house_of_scent?schema=public"
        $config = @(
            'NODE_ENV=production'
            "PORT=$appPort"
            "DATABASE_URL=$databaseUrl"
            "JWT_SECRET=$jwtSecret"
            'JWT_EXPIRES_IN_SECONDS=28800'
            "CORS_ORIGINS=http://localhost:$appPort"
            'LICENSE_ENFORCEMENT_ENABLED=true'
        ) -join [Environment]::NewLine
        [System.IO.File]::WriteAllText($configPath, $config + [Environment]::NewLine, ([System.Text.UTF8Encoding]::new($false)))
        $adminSecret = $pgSuperPassword + [Environment]::NewLine + $pgServicePassword
        [System.IO.File]::WriteAllText($adminSecretPath, $adminSecret, ([System.Text.UTF8Encoding]::new($false)))
        Set-PrivateFileAcl -Path $adminSecretPath
    } else {
        $appPort = [int](Get-EnvValue -Path $configPath -Name 'PORT')
        $databaseUrl = Get-EnvValue -Path $configPath -Name 'DATABASE_URL'
        if ($databaseUrl -notmatch '^postgresql://hos:([^@]+)@127\.0\.0\.1:(\d+)/house_of_scent\?schema=public$') {
            throw 'The saved local database connection is invalid. Existing shop data has not been changed.'
        }
        $dbPassword = $Matches[1]
        $dbPort = [int]$Matches[2]
        if (-not (Test-Path -LiteralPath $adminSecretPath)) {
            throw 'The local PostgreSQL administrator secret is missing. Existing shop data has been preserved; contact support before reinstalling.'
        }
        $adminSecret = [System.IO.File]::ReadAllLines($adminSecretPath)
        if ($adminSecret.Count -lt 2) { throw 'The local PostgreSQL administrator secret is incomplete. Existing shop data has been preserved.' }
        $pgSuperPassword = $adminSecret[0].Trim()
        $pgServicePassword = $adminSecret[1].Trim()
    }

    Set-PrivateFileAcl -Path $configPath -AllowLocalServiceRead $true
    & icacls.exe $logsRoot /grant '*S-1-5-19:(OI)(CI)M' /T /C | Out-Null

    $postgresService = Get-Service -Name $pgServiceName -ErrorAction SilentlyContinue
    if (-not $postgresService) {
        $secureServicePassword = ConvertTo-SecureString $pgServicePassword -AsPlainText -Force
        $serviceAccount = Get-LocalUser -Name 'HouseOfScentDb' -ErrorAction SilentlyContinue
        if ($serviceAccount) {
            Set-LocalUser -Name 'HouseOfScentDb' -Password $secureServicePassword
        } else {
            New-LocalUser -Name 'HouseOfScentDb' -Password $secureServicePassword -Description 'House of Scent PostgreSQL service account' -PasswordNeverExpires -AccountNeverExpires -UserMayNotChangePassword | Out-Null
        }

        $optionFile = Join-Path $dataRoot 'postgres-install-options.ini'
        $options = @(
            "prefix=$pgRoot"
            "datadir=$pgData"
            "serverport=$dbPort"
            'superaccount=postgres'
            "superpassword=$pgSuperPassword"
            "serviceaccount=HouseOfScentDb"
            "servicepassword=$pgServicePassword"
            "servicename=$pgServiceName"
            'disable-components=pgAdmin,stackbuilder'
            'enable_acledit=1'
            'install_runtimes=0'
            'create_shortcuts=0'
        ) -join [Environment]::NewLine
        [System.IO.File]::WriteAllText($optionFile, $options + [Environment]::NewLine, ([System.Text.UTF8Encoding]::new($false)))
        Set-PrivateFileAcl -Path $optionFile
        Write-Output 'Installing the local PostgreSQL database engine...'
        $pgProcess = Start-Process -FilePath $pgInstaller -ArgumentList @('--mode', 'unattended', '--unattendedmodeui', 'none', '--optionfile', $optionFile) -PassThru -WindowStyle Hidden
        if (-not $pgProcess.WaitForExit(1200000)) {
            $pgProcess.Kill()
            $pgProcess.WaitForExit()
            Remove-Item -LiteralPath $optionFile -Force -ErrorAction SilentlyContinue
            throw 'PostgreSQL installation timed out after 20 minutes. Existing shop data has been preserved.'
        }
        Remove-Item -LiteralPath $optionFile -Force -ErrorAction SilentlyContinue
        $postgresService = Get-Service -Name $pgServiceName -ErrorAction SilentlyContinue
        if (-not $postgresService) { throw "PostgreSQL installation failed (exit code $($pgProcess.ExitCode))." }
    }

    $pgServiceAccount = "$env:COMPUTERNAME\HouseOfScentDb"
    if (Test-Path -LiteralPath $pgRoot) {
        & icacls.exe $pgRoot /grant ($pgServiceAccount + ':(OI)(CI)RX') /T /C | Out-Null
    }
    if (Test-Path -LiteralPath $pgData) {
        & icacls.exe $pgData /grant ($pgServiceAccount + ':(OI)(CI)M') /T /C | Out-Null
    }
    $postgresService = Get-Service -Name $pgServiceName
    if ($postgresService.Status -ne 'Running') { Start-Service -Name $pgServiceName }
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        if (Test-Path -LiteralPath $pgIsReady) {
            & $pgIsReady -h 127.0.0.1 -p $dbPort -U postgres -d postgres | Out-Null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'The local PostgreSQL service did not become ready.' }

    $postgresConfig = Join-Path $pgData 'postgresql.conf'
    $configText = [System.IO.File]::ReadAllText($postgresConfig)
    if ($configText -notmatch 'House of Scent managed local-only settings') {
        $managed = [Environment]::NewLine + "# House of Scent managed local-only settings" + [Environment]::NewLine + "listen_addresses = '127.0.0.1'" + [Environment]::NewLine + "port = $dbPort" + [Environment]::NewLine
        [System.IO.File]::AppendAllText($postgresConfig, $managed)
        Restart-Service -Name $pgServiceName -Force
        $ready = $false
        for ($attempt = 0; $attempt -lt 60; $attempt++) {
            & $pgIsReady -h 127.0.0.1 -p $dbPort -U postgres -d postgres | Out-Null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
            Start-Sleep -Seconds 1
        }
        if (-not $ready) { throw 'PostgreSQL did not restart with its local-only network settings.' }
    }

    $env:PGPASSWORD = $pgSuperPassword
    $roleExists = (& $psql -X -h 127.0.0.1 -p $dbPort -U postgres -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='hos'") -join ''
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect local PostgreSQL roles.' }
    if ($roleExists.Trim() -eq '1') {
        & $psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $dbPort -U postgres -d postgres -c "ALTER ROLE hos WITH LOGIN PASSWORD '$dbPassword';"
    } else {
        & $psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $dbPort -U postgres -d postgres -c "CREATE ROLE hos LOGIN PASSWORD '$dbPassword';"
    }
    if ($LASTEXITCODE -ne 0) { throw 'Could not configure the local application database account.' }

    $databaseExists = (& $psql -X -h 127.0.0.1 -p $dbPort -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='house_of_scent'") -join ''
    if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the local application database.' }
    if ($databaseExists.Trim() -ne '1') {
        & $psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $dbPort -U postgres -d postgres -c 'CREATE DATABASE house_of_scent OWNER hos;'
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the local application database.' }
    }

    Import-AppEnvironment
    $env:PGPASSWORD = $dbPassword
    $prismaCli = Join-Path $installRoot 'node_modules\prisma\build\index.js'
    $backupScript = Join-Path $installRoot 'scripts\windows\backup-house-of-scent.ps1'
    $powerShellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    & $powerShellExe -NoProfile -ExecutionPolicy Bypass -File $backupScript
    if ($LASTEXITCODE -ne 0) { throw 'The pre-upgrade database backup failed. Check ProgramData\HouseOfScent\logs\backup.log.' }
    Write-Output 'Applying application database migrations...'
    & $node $prismaCli migrate deploy
    if ($LASTEXITCODE -ne 0) { throw 'Database migrations failed. Existing shop data has been preserved.' }

    $ownerCount = (& $psql -X -h 127.0.0.1 -p $dbPort -U hos -d house_of_scent -tAc "SELECT COUNT(*) FROM users WHERE role='OWNER'") -join ''
    if ($LASTEXITCODE -ne 0) { throw 'Could not check whether the first owner account exists.' }
    if ([int]$ownerCount.Trim() -eq 0) {
        if (-not $OwnerFile -or -not (Test-Path -LiteralPath $OwnerFile)) {
            throw 'No owner account exists yet. Run the installer again and complete the first-owner setup page.'
        }
        $ownerValues = [System.IO.File]::ReadAllLines($OwnerFile)
        if ($ownerValues.Count -lt 4) { throw 'The first-owner setup information is incomplete.' }
        $env:BOOTSTRAP_BUSINESS_NAME = $ownerValues[0]
        $env:BOOTSTRAP_OWNER_NAME = $ownerValues[1]
        $env:BOOTSTRAP_OWNER_EMAIL = $ownerValues[2]
        $env:BOOTSTRAP_OWNER_PASSWORD = $ownerValues[3]
        Write-Output 'Creating the first owner account...'
        & $node (Join-Path $installRoot 'scripts\bootstrap-owner.js')
        if ($LASTEXITCODE -ne 0) { throw 'The first owner account could not be created.' }
    } else {
        Write-Output 'An owner account already exists; existing staff accounts are unchanged.'
    }

    New-Item -Path 'HKLM:\Software\HouseOfScent' -Force | Out-Null
    New-ItemProperty -Path 'HKLM:\Software\HouseOfScent' -Name 'OwnerInitialized' -PropertyType DWord -Value 1 -Force | Out-Null

    $backupScript = Join-Path $installRoot 'scripts\windows\backup-house-of-scent.ps1'
    $powerShellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    & $powerShellExe -NoProfile -ExecutionPolicy Bypass -File $backupScript
    if ($LASTEXITCODE -ne 0) { throw 'The initial local database backup failed. Check ProgramData\HouseOfScent\logs\backup.log.' }

    $taskArguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $backupScript + '"'
    $backupAction = New-ScheduledTaskAction -Execute $powerShellExe -Argument $taskArguments
    $backupTrigger = New-ScheduledTaskTrigger -Daily -At (Get-Date -Hour 2 -Minute 0 -Second 0)
    $backupPrincipal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $backupSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -ExecutionTimeLimit (New-TimeSpan -Hours 1)
    Register-ScheduledTask -TaskName 'HouseOfScentDailyBackup' -Action $backupAction -Trigger $backupTrigger -Principal $backupPrincipal -Settings $backupSettings -Force | Out-Null

    $existingAppService = Get-Service -Name $appServiceName -ErrorAction SilentlyContinue
    if ($existingAppService) {
        & $serviceExe stop | Out-Null
        & $serviceExe uninstall | Out-Null
        Start-Sleep -Seconds 2
    }
    & $serviceExe install
    if ($LASTEXITCODE -ne 0) { throw 'The House of Scent Windows application service could not be installed.' }
    & $serviceExe start
    if ($LASTEXITCODE -ne 0) { throw 'The House of Scent Windows application service could not be started.' }

    Get-NetFirewallRule -DisplayName $firewallRuleName -ErrorAction SilentlyContinue |
        Remove-NetFirewallRule -ErrorAction SilentlyContinue
    New-NetFirewallRule -DisplayName $firewallRuleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $appPort -Profile Private -RemoteAddress LocalSubnet | Out-Null

    $appReady = $false
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$appPort/api/v1/health/ready" -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) { $appReady = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $appReady) { throw 'The Windows application service did not become healthy. Check ProgramData\HouseOfScent\logs.' }

    $lanAddresses = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
        Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and $_.IPAddressToString -notlike '127.*' }
    Write-Output ''
    Write-Output 'HOUSE OF SCENT IS READY'
    Write-Output "Local website: http://localhost:$appPort"
    foreach ($address in $lanAddresses) { Write-Output "Shop network: http://$($address.IPAddressToString):$appPort" }
    Write-Output 'License activation is local and offline. The installation ID is shown on the activation screen.'
    Write-Output 'Database files and application configuration are stored under ProgramData\HouseOfScent.'
} catch {
    Write-Error $_
    exit 1
} finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    try { Stop-Transcript | Out-Null } catch {}
}
