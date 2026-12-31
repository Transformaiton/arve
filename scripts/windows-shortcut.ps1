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
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
if (-not (Test-Path -LiteralPath $wscript)) { throw "wscript.exe was not found at $wscript" }
if (-not (Test-Path -LiteralPath $Launcher)) { throw "ARVE launcher was not found at $Launcher" }
if (-not (Test-Path -LiteralPath $Icon)) { throw "ARVE icon was not found at $Icon" }
$shortcut.TargetPath = $wscript
$shortcut.Arguments = '"' + $Launcher + '"'
$shortcut.WorkingDirectory = $Repo
$shortcut.WindowStyle = 1
$shortcut.Description = 'Open ARVE'
$shortcut.IconLocation = "$Icon,0"
$shortcut.Save()
if (-not (Test-Path -LiteralPath $lnk)) { throw "The ARVE shortcut was not created at $lnk" }
Write-Output $lnk
