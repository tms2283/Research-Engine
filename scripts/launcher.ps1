# Research Workbench Desktop Launcher
# This script starts the backend server hiddenly and opens the UI in its own dedicated window.

$Port = 8787
$HostAddr = "127.0.0.1"
$Url = "http://$HostAddr`:$Port"

# 1. Start the server if it's not already running
$ExistingProcess = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if (-not $ExistingProcess) {
    Write-Host "Starting Research Engine..."
    # Run node in a hidden window
    Start-Process -FilePath "node" -ArgumentList "dist/server.cjs" -WindowStyle Hidden -WorkingDirectory $PSScriptRoot\..
    
    # Wait for the server to start (max 10 seconds)
    $Timeout = 10
    while (-not (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) -and $Timeout -gt 0) {
        Start-Sleep -Seconds 1
        $Timeout--
    }
}

# 2. Open the UI in "App Mode" (No address bar, no tabs)
# We try to use Edge or Chrome which both support the --app flag.
$EdgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$ChromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"

if (Test-Path $EdgePath) {
    Start-Process -FilePath $EdgePath -ArgumentList "--app=$Url"
} elseif (Test-Path $ChromePath) {
    Start-Process -FilePath $ChromePath -ArgumentList "--app=$Url"
} else {
    # Fallback to default browser if no Chrome/Edge found
    Start-Process $Url
}
