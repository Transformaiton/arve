---
name: setup
description: Set up ARVE, the Advertise Robot Video Editor, from GitHub. Triggers on "setup https://github.com/Transformaiton/arve", "set up ARVE", "install ARVE", "setup ARVE", and "set me up" when the user means ARVE. The repository is https://github.com/Transformaiton/arve.
allowed-tools: Bash, Read, Write, Glob
---

# Set up ARVE

ARVE is https://github.com/Transformaiton/arve. Do not clone any other video editor. The Windows installer is optional. This is the path people use from Claude Code, Codex, or the Grok CLI.

Do every step yourself. Ask only where this file says to ask. Work on Windows, macOS, and Linux.

## 1. Get the folder

If the current folder is already ARVE (it has `AGENTS.md` and `pipeline/setup.mjs`), use it.

Otherwise clone it. The default folder is `~/ARVE` on macOS and Linux, and `%USERPROFILE%\ARVE` on Windows. Tell the user that path and ask them to confirm or change it before you clone.

```bash
git clone https://github.com/Transformaiton/arve ~/ARVE
cd ~/ARVE
```

On Windows use `git clone https://github.com/Transformaiton/arve %USERPROFILE%\ARVE`.

Then, still in that folder:

```bash
git lfs install
git lfs pull
```

If `git lfs` is not installed, say so in one sentence and continue. Example and gallery videos stay as small placeholders until Git LFS is available. Do not stop setup for that.

## 2. Tools

Check `node --version` (22 or newer), `ffmpeg -version`, `uv --version`, and `git --version`. Ask before installing anything that is missing. Install the smallest way that does not need a password typed into the chat. `uv` can use `curl -LsSf https://astral.sh/uv/install.sh | sh` on macOS and Linux. On Windows, the official uv installer is fine. Re-check each tool after it is installed.

## 3. Videos folder

Ask the user where all their video projects should be saved. Suggest `~/Videos/ARVE` (on Windows, `%USERPROFILE%\Videos\ARVE`). Create that folder. Then, from the ARVE folder:

```bash
node pipeline/projects-dir.mjs --set "<the folder they chose>"
```

That writes `projectsDir` in `settings/user.json` and links `projects/` at that folder. Updates never delete it. If they skip the question, use the suggested folder. If `projects/` inside ARVE already has their videos, the command leaves those where they are and says so. Do not move them unless they ask.

## 4. Install and open

From the ARVE folder:

```bash
npm install
npm run setup
npm run link
```

`npm run setup` downloads voice, transcription, and effects tools (about 2 GB) into `.tools/`. It is safe to run again. `npm run link` prints the dashboard address. Open it. Do not guess the port.

## 5. What to say next

Tell the user, in one short message: ARVE is ready at the link, their videos are saved in the folder they chose, and they can say "make a video about …" or "edit this video" and drop a file in. To update later they say "update ARVE" or press **Update to latest** at the top of the dashboard.

Then read `AGENTS.md` and `skills/make-video/SKILL.md` before making a video.
