---
name: setup
description: Set up ARVE in the folder that is already open. Triggers on "Set up ARVE from https://github.com/Transformaiton/arve in this folder", "setup https://github.com/Transformaiton/arve", "set up ARVE", "install ARVE", and "set me up" when the user means ARVE. Claude Code, Codex, and Grok all use this skill. The repository is https://github.com/Transformaiton/arve.
when-to-use: set up ARVE, setup https://github.com/Transformaiton/arve, install ARVE, set me up, in this folder
allowed-tools: Bash, Read, Write, Glob
---

# Set up ARVE in this folder

ARVE is https://github.com/Transformaiton/arve. Do not clone any other video editor. The Windows exe is on hold. Claude Code, Codex (including the Codex desktop app), and Grok follow this same procedure. `AGENTS.md` at the top of the repo says the same thing.

Do every step yourself. Ask only the one install question below.

## 1. Get the folder

The current folder is the destination. Never clone to `~/ARVE` or `%USERPROFILE%\ARVE`.

If the current folder already contains `AGENTS.md` and `pipeline/setup.mjs`, use it.

If it is empty:

```bash
git clone https://github.com/Transformaiton/arve .
```

If it is not empty and is not ARVE yet, clone elsewhere and move the checkout in, including dotfiles, without nesting an `arve` directory. Do not replace a file that is already in the folder; stop and name it. This is the other way:

```bash
git init
git remote add origin https://github.com/Transformaiton/arve.git
git fetch origin
git checkout -f -B main origin/main
```

Then:

```bash
git lfs install
git lfs pull
```

If `git` or `git-lfs` is missing, install them in the next step. Do not stop to ask a second time.

## 2. One yes, then every tool

Ask once, in one sentence: "I'll install git, Git LFS, Node 22, ffmpeg, uv, and yt-dlp if any are missing, then download about 2 GB of editing tools. OK?"

After they agree, do not ask again. Run the script for their system and show its output, including failures:

- Windows: `powershell -ExecutionPolicy Bypass -File scripts/install-prereqs.ps1`
- macOS and Linux: `bash scripts/install-prereqs.sh`

The script uses winget on Windows, Homebrew on macOS when `brew` exists, and apt on Linux. Node 22 and uv fall back to a copy in the user folder. Add `$HOME/.local/bin` to PATH when the script says so. If Windows Smart App Control blocks a Python file, say which file, keep the protection on, and stop.

Then:

```bash
npm install
npm run setup
npm run doctor
```

`npm run doctor` prints a PASS/FAIL line per check. Paste any FAIL line and the command error. Fix that line and run doctor again. Do not tell the user to install Claude, Codex, or Grok.

## 3. Remember which tool this is

```bash
node pipeline/agent.mjs --record --agent claude
```

Pass `codex` when you are Codex, `grok` when you are Grok. This writes `settings/user.json` and selects that provider. The dashboard then will not ask them to connect a different AI. If the CLI is not on PATH (the Codex desktop app often has no `codex` command), that is fine: **Make a new version** saves `projects/<name>/agent-request.md` and the page says "Tell your agent: apply my notes".

## 4. Videos folder

Use `~/Videos/ARVE`, or `%USERPROFILE%\Videos\ARVE` on Windows, unless they already named a folder. Create it and run:

```bash
node pipeline/projects-dir.mjs --set "<that path>"
```

Tell them the path. Do not ask if they did not name one.

## 5. Open the editor

```bash
npm run link
```

Open the address it prints. Do not guess the port. Say ARVE is ready, where videos are saved, and that they update later by saying "update ARVE" or pressing **Update to latest**. Setup puts an **ARVE** shortcut on the desktop: tell them it is there and that they open ARVE by double-clicking it. Then read `skills/make-video/SKILL.md` before making a video.
