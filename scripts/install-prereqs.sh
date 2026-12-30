#!/bin/sh
# Install git, Git LFS, Node 22+, ffmpeg, uv, and yt-dlp. No prompts. Prints the real error when a step fails.
#   bash scripts/install-prereqs.sh          install what is missing
#   bash scripts/install-prereqs.sh --check  print pass/fail and exit 1 if something is missing
set -u
CHECK=0
if [ "${1:-}" = "--check" ]; then CHECK=1; fi

have() { command -v "$1" >/dev/null 2>&1; }
node_ok() {
  have node || return 1
  node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' >/dev/null 2>&1
}
say() { printf '%s\n' "$1"; }

fail=0
note_fail() { fail=1; say "FAIL  $1"; }

if [ "$CHECK" -eq 1 ]; then
  if have git; then say "PASS  git  $(git --version 2>&1 | head -n 1)"; else note_fail "git  not on PATH"; fi
  if have git-lfs; then say "PASS  git-lfs  $(git lfs version 2>&1 | head -n 1)"; else note_fail "git-lfs  not on PATH"; fi
  if node_ok; then say "PASS  node  $(node --version)"; else note_fail "node  need 22 or newer"; fi
  if have ffmpeg; then say "PASS  ffmpeg  $(ffmpeg -version 2>&1 | head -n 1)"; else note_fail "ffmpeg  not on PATH"; fi
  if have uv; then say "PASS  uv  $(uv --version 2>&1 | head -n 1)"; else note_fail "uv  not on PATH"; fi
  if have yt-dlp; then say "PASS  yt-dlp  $(yt-dlp --version 2>&1 | head -n 1)"; else note_fail "yt-dlp  not on PATH"; fi
  exit "$fail"
fi

run() {
  say "… $*"
  if ! "$@"; then
    say "FAIL  $*  (exit $?)"
    fail=1
    return 1
  fi
}

install_ytdlp() {
  if have yt-dlp; then say "PASS  yt-dlp already installed"; return 0; fi
  say "… installing yt-dlp"
  mkdir -p "$HOME/.local/bin"
  if [ "$(uname -s)" = "Darwin" ] && have brew; then
    run brew install yt-dlp && return 0
  fi
  if ! curl -fL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp" -o "$HOME/.local/bin/yt-dlp"; then
    say "FAIL  yt-dlp download"
    fail=1
    return 1
  fi
  chmod +x "$HOME/.local/bin/yt-dlp"
  export PATH="$HOME/.local/bin:$PATH"
  if have yt-dlp; then say "PASS  yt-dlp  $(yt-dlp --version 2>&1 | head -n 1)"; else note_fail "yt-dlp  downloaded but not on PATH (try $HOME/.local/bin)"; fi
}

install_uv() {
  if have uv; then say "PASS  uv already installed"; return 0; fi
  say "… installing uv"
  if ! curl -LsSf https://astral.sh/uv/install.sh | sh; then
    say "FAIL  uv installer"
    fail=1
    return 1
  fi
  export PATH="$HOME/.local/bin:$PATH"
  if have uv; then say "PASS  uv  $(uv --version 2>&1 | head -n 1)"; else note_fail "uv  installer finished but uv is not on PATH (try $HOME/.local/bin)"; fi
}

install_node() {
  if node_ok; then say "PASS  node  $(node --version)"; return 0; fi
  say "… installing Node 22"
  if [ "$(uname -s)" = "Darwin" ] && have brew; then
    run brew install node || true
  fi
  if node_ok; then say "PASS  node  $(node --version)"; return 0; fi
  os=$(uname -s)
  arch=$(uname -m)
  case "$os-$arch" in
    Linux-x86_64) platform=linux-x64 ;;
    Linux-aarch64) platform=linux-arm64 ;;
    Darwin-arm64) platform=darwin-arm64 ;;
    Darwin-x86_64) platform=darwin-x64 ;;
    *) say "FAIL  node  no Node 22 build known for $os $arch"; fail=1; return 1 ;;
  esac
  name=$(curl -fsSL "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt" | awk -v p="$platform" '$2 ~ ("node-v.*-" p ".tar.xz$") { print $2; exit }')
  if [ -z "$name" ]; then say "FAIL  node  could not read the Node 22 file list"; fail=1; return 1; fi
  mkdir -p "$HOME/.local"
  if ! curl -fL "https://nodejs.org/dist/latest-v22.x/$name" | tar -xJ -C "$HOME/.local" --strip-components=1; then
    say "FAIL  node  download of $name failed"
    fail=1
    return 1
  fi
  export PATH="$HOME/.local/bin:$PATH"
  if node_ok; then say "PASS  node  $(node --version)"; else note_fail "node  extracted but node is not on PATH"; fi
}

if [ "$(uname -s)" = "Darwin" ] && have brew; then
  have git || run brew install git
  have git-lfs || run brew install git-lfs
  have ffmpeg || run brew install ffmpeg
  have yt-dlp || run brew install yt-dlp
  install_node
elif have apt-get; then
  if [ "$(id -u)" -eq 0 ]; then SUDO=""; elif have sudo; then SUDO="sudo -n"; else SUDO=""; fi
  if ! have git || ! have git-lfs || ! have ffmpeg; then
    say "… apt-get install git git-lfs ffmpeg"
    if ! $SUDO apt-get update; then say "FAIL  apt-get update"; fail=1; fi
    if ! $SUDO apt-get install -y git git-lfs ffmpeg; then say "FAIL  apt-get install git git-lfs ffmpeg"; fail=1; fi
  fi
  install_node
else
  say "No Homebrew or apt-get. Installing Node and uv into $HOME/.local. Install git, Git LFS, and ffmpeg with your package manager if they are missing."
  install_node
fi

install_uv
install_ytdlp
have git && git lfs install --skip-repo >/dev/null 2>&1 || true

say "---"
have git && say "PASS  git  $(git --version 2>&1 | head -n 1)" || note_fail "git"
have git-lfs && say "PASS  git-lfs  $(git lfs version 2>&1 | head -n 1)" || note_fail "git-lfs"
node_ok && say "PASS  node  $(node --version)" || note_fail "node"
have ffmpeg && say "PASS  ffmpeg  $(ffmpeg -version 2>&1 | head -n 1)" || note_fail "ffmpeg"
have uv && say "PASS  uv  $(uv --version 2>&1 | head -n 1)" || note_fail "uv"
have yt-dlp && say "PASS  yt-dlp  $(yt-dlp --version 2>&1 | head -n 1)" || note_fail "yt-dlp"
if [ "$fail" -ne 0 ]; then
  say "Some tools are still missing. The lines above are the installer's own errors."
  say "If Node or uv was installed for this user, open a new terminal or run: export PATH=\"\$HOME/.local/bin:\$PATH\""
fi
exit "$fail"
