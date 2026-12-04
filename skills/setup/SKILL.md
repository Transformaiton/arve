---
name: setup
description: Set up ARVE, the Advertise Robot Video Editor, on this computer. Triggers on "setup", "set me up", "set up ARVE", "install ARVE". The repository is https://github.com/Transformaiton/arve.
allowed-tools: Bash, Read, Write, Glob
---

# Set up ARVE

This checkout is ARVE (https://github.com/Transformaiton/arve). Do not clone any other video editor over it. For the desktop app, run `npm run dev`.

1. Find the folder. If the current folder is the repository (it has `AGENTS.md` and `pipeline/setup.mjs`), use it.
   Otherwise clone it: `git clone https://github.com/Transformaiton/arve`.
2. Check the three tools and install what is missing (ask before installing): `node --version` (22 or newer),
   `ffmpeg -version`, `uv --version`.
3. In the folder, run `npm run setup`. It downloads the voice and video tools (about 1.5 GB) into `.tools/` and is safe
   to run again.
4. Run `npm run link` and open the address it prints: that is the dashboard. Or run `npm run dev` for the desktop window.
5. Tell the user they can edit on the review page (library on the right, Add at the playhead) or ask the connected AI to edit.

The folder's `AGENTS.md` has the full instructions; read it before making a video.
