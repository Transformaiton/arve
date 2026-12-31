# Creates or refreshes the ARVE desktop shortcut. Called by pipeline/desktop-shortcut.mjs.
param(
  [Parameter(Mandatory = $true)][string]$Repo,
  [Parameter(Mandatory = $true)][string]$Desktop,
  [Parameter(Mandatory = $true)][string]$Icon,
  [Parameter(Mandatory = $true)][string]$Launcher
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Desktop)) {
  New-Item -ItemType Directory -Path $Desktop | Out-Null
}
$lnk = Join-Path $Desktop 'ARVE.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($lnk)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$shortcut.Arguments = '"' + $Launcher + '"'
$shortcut.WorkingDirectory = $Repo
$shortcut.WindowStyle = 1
$shortcut.Description = 'Open ARVE'
if (Test-Path -LiteralPath $Icon) {
  $shortcut.IconLocation = "$Icon,0"
}
$shortcut.Save()
Write-Output $lnk
