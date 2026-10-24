# Paradigm desktop and PowerShell launcher.
# Starts Scholar and the Mirror Mind dashboard when needed, waits for both
# services to pass their health checks, and opens Paradigm as a browser app.

$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Port = 8787
$Url = "http://127.0.0.1:$Port"
$MindPort = 8765
$MindUrl = "http://127.0.0.1:$MindPort"
$MindRoot = if ($env:PARADIGM_MIRROR_RUNTIME) { $env:PARADIGM_MIRROR_RUNTIME } else { "X:\PROJECTS\Paradigm\mirror_runtime" }
$LogDir = Join-Path $Root "output"
$Log = Join-Path $LogDir "launcher.log"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Test-ApiListening {
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Get-ApiHealth {
  try {
    $response = Invoke-RestMethod -Uri "$Url/api/health" -TimeoutSec 2
    if ($response.status -eq "ok") { return $response }
  } catch { }
  return $null
}

function Wait-ForApiHealth([int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    $health = Get-ApiHealth
    if ($null -ne $health) { return $health }
    Start-Sleep -Milliseconds 500
  }
  return $null
}

function Get-MindHealth {
  try {
    $response = Invoke-RestMethod -Uri "$MindUrl/api/status" -TimeoutSec 3
    if ($response.chain_ok -eq $true) { return $response }
  } catch { }
  return $null
}

function Wait-ForMindHealth([int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    $health = Get-MindHealth
    if ($null -ne $health) { return $health }
    Start-Sleep -Milliseconds 500
  }
  return $null
}

function Test-MindListening {
  return [bool](Get-NetTCPConnection -LocalPort $MindPort -State Listen -ErrorAction SilentlyContinue)
}

function Show-LaunchError([string]$Message) {
  Add-Content -Path $Log -Value "$(Get-Date -Format o) $Message"
  try {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($Message, "Paradigm") | Out-Null
  } catch {
    Write-Error $Message
  }
}

if (-not (Test-ApiListening)) {
  $nodeCandidates = @()
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCmd) { $nodeCandidates += $nodeCmd.Source }
  $nodeCandidates += @(
    "$env:LOCALAPPDATA\Programs\node-v24.22.0-win-x64\node.exe",
    "$env:APPDATA\npm\node.exe",
    "$env:ProgramFiles\nodejs\node.exe",
    "$env:LOCALAPPDATA\Programs\nodejs\node.exe"
  )

  # Native packages such as better-sqlite3 are tied to a Node ABI. Probe the
  # app's actual SQLite binding so a present but incompatible runtime is skipped.
  $sqliteProbe = "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.close();"
  $node = $null
  foreach ($candidate in ($nodeCandidates | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $candidate)) { continue }
    try {
      Push-Location $Root
      & $candidate -e $sqliteProbe 2>$null | Out-Null
      $probeSucceeded = ($LASTEXITCODE -eq 0)
      Pop-Location
      if ($probeSucceeded) { $node = $candidate; break }
    } catch {
      Pop-Location -ErrorAction SilentlyContinue
    }
  }

  $server = Join-Path $Root "dist\server.cjs"
  if (-not $node) {
    Show-LaunchError "No installed Node.js runtime can load Paradigm's SQLite module. Install a compatible Node.js runtime, then run this command again."
    exit 1
  }
  if (-not (Test-Path -LiteralPath $server)) {
    Show-LaunchError "The server bundle is missing at $server. From $Root run npm run package, then launch Paradigm again."
    exit 1
  }

  $outLog = Join-Path $LogDir "server.out.log"
  $errLog = Join-Path $LogDir "server.err.log"
  Start-Process -FilePath $node -ArgumentList @("`"$server`"") -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog
  $health = Wait-ForApiHealth 60
  if ($null -eq $health) {
    $tail = ""
    if (Test-Path -LiteralPath $errLog) { $tail = (Get-Content -LiteralPath $errLog -Tail 20) -join [Environment]::NewLine }
    Show-LaunchError "Paradigm did not become healthy on $Url. See $errLog for details.`n$tail"
    exit 1
  }
  Add-Content -Path $Log -Value "$(Get-Date -Format o) Paradigm server started with $node"
} elseif ($null -eq (Wait-ForApiHealth 15)) {
  Show-LaunchError "Port $Port is occupied, but the service did not pass the Paradigm API health check. Close the conflicting service or inspect $LogDir."
  exit 1
}

if (-not (Test-Path -LiteralPath $MindRoot)) {
  Show-LaunchError "Paradigm's Mirror Runtime was not found at $MindRoot. Set PARADIGM_MIRROR_RUNTIME to its installed folder."
  exit 1
}

if (-not (Get-MindHealth)) {
  if (Test-MindListening) {
    Show-LaunchError "Port $MindPort is occupied, but no healthy Paradigm Mind dashboard answered at $MindUrl. Close the conflicting service or inspect $LogDir."
    exit 1
  }

  $pythonCandidates = @()
  $pythonCommand = Get-Command python.exe -ErrorAction SilentlyContinue
  if ($pythonCommand) { $pythonCandidates += $pythonCommand.Source }
  $pythonCandidates += @(
    "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe",
    "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe",
    "$env:ProgramFiles\Python312\python.exe"
  )

  $python = $null
  foreach ($candidate in ($pythonCandidates | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $candidate)) { continue }
    try {
      Push-Location $MindRoot
      & $candidate -c "import mind" 2>$null | Out-Null
      $probeSucceeded = ($LASTEXITCODE -eq 0)
      Pop-Location
      if ($probeSucceeded) { $python = $candidate; break }
    } catch {
      Pop-Location -ErrorAction SilentlyContinue
    }
  }

  if (-not $python) {
    Show-LaunchError "No installed Python runtime can import Paradigm Mind from $MindRoot. Install Python 3.11 or newer, then run this command again."
    exit 1
  }

  $mindOutLog = Join-Path $LogDir "mind.out.log"
  $mindErrLog = Join-Path $LogDir "mind.err.log"
  Start-Process -FilePath $python -ArgumentList @("-m", "mind", "dashboard", "--port", "$MindPort", "--no-browser") -WorkingDirectory $MindRoot -WindowStyle Hidden -RedirectStandardOutput $mindOutLog -RedirectStandardError $mindErrLog
  $mindHealth = Wait-ForMindHealth 30
  if ($null -eq $mindHealth) {
    $tail = ""
    if (Test-Path -LiteralPath $mindErrLog) { $tail = (Get-Content -LiteralPath $mindErrLog -Tail 20) -join [Environment]::NewLine }
    Show-LaunchError "Paradigm Mind did not become healthy on $MindUrl. See $mindErrLog for details.`n$tail"
    exit 1
  }
  Add-Content -Path $Log -Value "$(Get-Date -Format o) Mind dashboard started with $python"
} elseif ($null -eq (Wait-ForMindHealth 5)) {
  Show-LaunchError "The service on port $MindPort did not pass the Paradigm Mind health check. Inspect $LogDir."
  exit 1
}

$browsers = @(
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Google\Chrome\Application\chrome.exe"
)
$browser = $browsers | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if ($browser) {
  Start-Process -FilePath $browser -ArgumentList "--app=$MindUrl"
} else {
  Start-Process $MindUrl
}
