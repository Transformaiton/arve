# Set up ARVE in Grok

ARVE is the Advertise Robot video editor. You use it from inside Grok, in the Grok app or the Grok command-line tool. You do not install a separate ARVE program. A Windows installer is coming later.

## What you need

A Grok or xAI account that can run Grok on your files. A chat-only visit to the Grok website is not the same thing if it cannot open a folder on your computer.

Use the strongest full Grok model for setup and for later edits. Skip anything labeled light or mini.

## Install Grok

1. Open [x.ai/grok](https://x.ai/grok).
2. Download the Grok app, or follow that page's steps for the Grok command-line tool.
3. Sign in.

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

## Open that folder in Grok

In the app:

1. Open Grok.
2. Choose the control that opens a folder on your computer.
3. Select the Desktop folder named `ARVE`.

In a terminal, after the Grok command-line tool is installed:

1. Go into the Desktop/ARVE folder.
2. Start Grok in that folder.

## Paste this line

```text
Set up ARVE from https://github.com/Transformaiton/arve in this folder
```

Grok will ask once if it may install git, Git LFS, Node, ffmpeg, uv, and yt-dlp, and then download about 2 GB of editing tools. Say yes. You should not be asked to install Claude or Codex.

## What happens next

Setup usually takes several minutes. The first download is about 2 GB. A checklist prints at the end. Every line should say PASS. Grok gives you a link that opens the editor in your browser. An **ARVE** shortcut is also placed on your desktop.

Your videos are saved in `Videos\ARVE` on Windows, or `Videos/ARVE` on a Mac. Grok creates that folder.

## Open the editor later

Double-click the **ARVE** shortcut on your desktop. It starts the editor if it is not already running and opens it in your browser.

You can also open the same folder in Grok and say:

```text
open my dashboard
```

You do not run setup again.

## Update

Press **Update to latest** at the top of the editor, or tell Grok:

```text
update ARVE
```

Your videos stay where they are.

## If something goes wrong

- A checklist line says FAIL. Paste that line back to Grok and say "fix this".
- Grok asks you to install Claude or Codex. Say no. If the editor saved an edit, say `apply my notes`.
- The folder was not empty. Grok should still use that folder. If it stops, it will name the file that is in the way.

More detail for the other apps: [Claude Code](INSTALL-CLAUDE-CODE.md), [Codex](INSTALL-CODEX.md).
