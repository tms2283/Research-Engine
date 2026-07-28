param(
  [string]$HostAddress = "127.0.0.1",
  [int]$Port = 8787
)

$ErrorActionPreference = "Stop"

Write-Host "Starting Research Workbench API in local production mode..."
$env:PORT = "$Port"

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  npm run build | Out-Host
  Write-Host "Build complete. Starting API + hosted UI on http://$HostAddress`:$Port"
  npm run start | Out-Host
}
finally {
  Pop-Location
}
