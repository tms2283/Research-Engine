# Create Desktop Shortcut for Research Workbench
$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [System.Environment]::GetFolderPath('Desktop')
$Shortcut = $WshShell.CreateShortcut("$DesktopPath\Research Workbench.lnk")

# Point to powershell, running our launcher script
$LauncherPath = Join-Path $PSScriptRoot "launcher.ps1"
$Shortcut.TargetPath = "powershell.exe"
$Shortcut.Arguments = "-ExecutionPolicy Bypass -File `"$LauncherPath`""
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.WindowStyle = 7 # Minimized (to hide the initial powershell flash)
$Shortcut.Description = "Launch Research Workbench v2"

# Use the favicon or a generic icon if available
$IconPath = Join-Path $PSScriptRoot "..\dist\web\favicon.ico"
if (Test-Path $IconPath) {
    $Shortcut.IconLocation = $IconPath
}

$Shortcut.Save()
Write-Host "Shortcut 'Research Workbench' created on your Desktop."
