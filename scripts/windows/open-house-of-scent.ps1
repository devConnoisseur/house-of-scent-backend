$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms

$configPath = Join-Path $env:ProgramData 'HouseOfScent\app.env'
if (-not (Test-Path -LiteralPath $configPath)) {
    [System.Windows.Forms.MessageBox]::Show('House of Scent has not been configured yet. Run the installer again or contact support.', 'House of Scent') | Out-Null
    exit 1
}

$port = 3000
foreach ($line in [System.IO.File]::ReadAllLines($configPath)) {
    if ($line -match '^PORT=(\d+)$') {
        $port = [int]$Matches[1]
        break
    }
}

$url = "http://localhost:$port"
$ready = $false
for ($attempt = 0; $attempt -lt 60; $attempt++) {
    try {
        $response = Invoke-WebRequest -Uri "$url/api/v1/health/ready" -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) {
            $ready = $true
            break
        }
    } catch {
        Start-Sleep -Seconds 1
    }
}

if (-not $ready) {
    [System.Windows.Forms.MessageBox]::Show('The local server is not responding yet. Open Services and check HouseOfScentApp, or contact support.', 'House of Scent') | Out-Null
    exit 1
}

Start-Process $url
