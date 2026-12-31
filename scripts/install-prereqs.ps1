# Install git, Git LFS, Node 22+, ffmpeg, uv, and yt-dlp on Windows. No prompts.
#   powershell -ExecutionPolicy Bypass -File scripts/install-prereqs.ps1
#   powershell -ExecutionPolicy Bypass -File scripts/install-prereqs.ps1 -Check
param([switch]$Check)

$ErrorActionPreference = 'Continue'
$failed = $false

function Have($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }

function NodeOk {
  if (-not (Have 'node')) { return $false }
  $major = (& node -p "process.versions.node.split('.')[0]" 2>$null)
  return [int]$major -ge 22
}

function Line($ok, $name, $detail) {
  if ($ok) { Write-Output "PASS  $name  $detail" } else { Write-Output "FAIL  $name  $detail"; $script:failed = $true }
}

if ($Check) {
  if (Have 'git') { Line $true 'git' ((& git --version) | Select-Object -First 1) } else { Line $false 'git' 'not on PATH' }
  if (Have 'git-lfs') { Line $true 'git-lfs' ((& git lfs version) | Select-Object -First 1) } else { Line $false 'git-lfs' 'not on PATH' }
  if (NodeOk) { Line $true 'node' (& node --version) } else { Line $false 'node' 'need 22 or newer' }
  if (Have 'ffmpeg') { Line $true 'ffmpeg' ((& ffmpeg -version) | Select-Object -First 1) } else { Line $false 'ffmpeg' 'not on PATH' }
  if (Have 'uv') { Line $true 'uv' ((& uv --version) | Select-Object -First 1) } else { Line $false 'uv' 'not on PATH' }
  if (Have 'yt-dlp') { Line $true 'yt-dlp' ((& yt-dlp --version) | Select-Object -First 1) } else { Line $false 'yt-dlp' 'not on PATH' }
  if ($failed) { exit 1 } else { exit 0 }
}

function WingetInstall($id) {
  Write-Output "… winget install $id"
  & winget install --id $id -e --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) {
    Write-Output "FAIL  winget install $id  (exit $LASTEXITCODE)"
    $script:failed = $true
  }
}

if (-not (Have 'winget')) {
  Write-Output 'FAIL  winget  Windows App Installer is missing. Install Git, Git LFS, Node.js 22, FFmpeg, and uv from their websites, then run this script again with -Check.'
  exit 1
}

if (-not (Have 'git')) { WingetInstall 'Git.Git' }
if (-not (Have 'git-lfs')) { WingetInstall 'GitHub.GitLFS' }
if (-not (NodeOk)) { WingetInstall 'OpenJS.NodeJS.22' }
if (-not (Have 'ffmpeg')) { WingetInstall 'Gyan.FFmpeg' }
if (-not (Have 'yt-dlp')) { WingetInstall 'yt-dlp.yt-dlp' }
if (-not (Have 'uv')) {
  WingetInstall 'astral-sh.uv'
  if (-not (Have 'uv')) {
    Write-Output '… uv PowerShell installer (fallback)'
    try { irm https://astral.sh/uv/install.ps1 | iex } catch { Write-Output "FAIL  uv installer  $_"; $script:failed = $true }
  }
}
if (-not (Have 'codex')) {
  Write-Output '… npm install -g @openai/codex'
  & npm install -g @openai/codex
}
if (-not (Have 'grok')) {
  Write-Output '… Grok CLI installer'
  $grokInstaller = Join-Path $env:TEMP 'grok-cli-install.ps1'
  try {
    Invoke-WebRequest -Uri 'https://x.ai/cli/install.ps1' -OutFile $grokInstaller
    powershell -NoProfile -ExecutionPolicy Bypass -File $grokInstaller
  } catch { Write-Output "FAIL  Grok CLI installer  $_"; $script:failed = $true }
}

if (Have 'git') { & git lfs install --skip-repo 2>$null | Out-Null }

Write-Output '---'
$env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
if (Have 'git') { Line $true 'git' ((& git --version) | Select-Object -First 1) } else { Line $false 'git' 'still not on PATH. Open a new terminal and run this script again.' }
if (Have 'git-lfs') { Line $true 'git-lfs' ((& git lfs version) | Select-Object -First 1) } else { Line $false 'git-lfs' 'still not on PATH' }
if (NodeOk) { Line $true 'node' (& node --version) } else { Line $false 'node' 'still not Node 22. Open a new terminal and run this script again.' }
if (Have 'ffmpeg') { Line $true 'ffmpeg' ((& ffmpeg -version) | Select-Object -First 1) } else { Line $false 'ffmpeg' 'still not on PATH' }
if (Have 'uv') { Line $true 'uv' ((& uv --version) | Select-Object -First 1) } else { Line $false 'uv' 'still not on PATH' }
if (Have 'yt-dlp') { Line $true 'yt-dlp' ((& yt-dlp --version) | Select-Object -First 1) } else { Line $false 'yt-dlp' 'still not on PATH' }
if ($failed) { exit 1 } else { exit 0 }
