# Set up ARVE in Claude Code

ARVE is the Advertise Robot video editor. You use it from inside Claude Code. You do not install a separate ARVE program. A Windows installer is coming later.

## What you need

A Claude account. Claude Code uses that account. You do not need an API key for setup.

Use the strongest full Claude model for setup and for later edits. Skip anything labeled light, haiku-only, or mini. Those smaller models get the install wrong.

## Install Claude Code

1. Open [claude.com/download](https://claude.com/download).
2. Download Claude Code for your computer and install it.
3. Open it and sign in.

The terminal app works too. The desktop app is the easier one if you do not use a terminal.

## Make a folder named ARVE

Windows:

1. Click the Desktop.
2. Right-click an empty spot.
3. Choose **New**, then **Folder**.
4. Name the folder `ARVE`.

Mac:

1. Open Finder and click **Desktop**.
2. Choose **File**, then **New Folder**.
3. Name the folder `ARVE`.

## Open that folder in Claude Code

Desktop app:

1. Open Claude Code.
2. Choose the control that opens a folder (it is often **Open Folder**).
3. Select the Desktop folder named `ARVE`.

Terminal:

1. Open Terminal (Mac) or PowerShell (Windows).
2. Go into the folder. On both systems you can drag the folder onto the window after you type `cd ` with a space.
3. Type `claude` and press Enter.

## Paste this line

```text
Set up ARVE from https://github.com/Transformaiton/arve in this folder
```

Claude will ask once if it may install git, Git LFS, Node, ffmpeg, uv, and yt-dlp, and then download about 2 GB of editing tools. Say yes. You should not be asked to install Codex or Grok.

## What happens next

Setup usually takes several minutes. The first download is about 2 GB. At the end, a checklist prints. Every line should say PASS. Claude gives you a link that opens the editor in your browser. An **ARVE** shortcut is also placed on your desktop.

Your videos are saved in `Videos\ARVE` on Windows, or `Videos/ARVE` on a Mac. Claude creates that folder.

## Open the editor later

Double-click the **ARVE** shortcut on your desktop. It starts the editor if it is not already running and opens it in your browser.

You can also open the same Desktop/ARVE folder in Claude Code and say:

```text
open my dashboard
```

You do not run setup again.

## Update

Press **Update to latest** at the top of the editor, or tell Claude:

```text
update ARVE
```

Your videos stay put.

## If something goes wrong

- A checklist line says FAIL. Paste that line back to Claude and say "fix this".
- Claude asks you to install Codex or Grok. Say no. Say `apply my notes` if the editor saved an edit for the chat.
- The folder was not empty. Claude should still fill that folder. If it stops, it will name the file that got in the way.

More detail for the other apps: [Codex](INSTALL-CODEX.md), [Grok](INSTALL-GROK.md).
