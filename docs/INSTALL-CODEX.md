# Set up ARVE in the Codex app

ARVE is the Advertise Robot video editor. You use it from inside Codex, the coding app from OpenAI. You do not install a separate ARVE program. A Windows installer is coming later.

## What you need

A ChatGPT account whose plan includes Codex. The free ChatGPT website on its own is not enough if that plan does not include Codex.

Use the strongest full model Codex offers for setup and for later edits. Skip anything labeled light or mini. Those smaller models get the install wrong.

## Install Codex

1. Open [chatgpt.com/codex](https://chatgpt.com/codex).
2. Download the Codex desktop app and install it.
3. Open Codex and sign in with the same ChatGPT account.

## Make a folder named ARVE

Windows:

1. Click the Desktop.
2. Right-click an empty spot.
3. Choose **New**, then **Folder**.
4. Name the folder `ARVE`. The capital letters matter.

Mac:

1. Open Finder and click **Desktop**.
2. In the menu bar, choose **File**, then **New Folder**.
3. Name the folder `ARVE`.

The folder can be empty. That is the normal way to start.

## Open that folder in Codex

1. In Codex, open **Projects**.
2. Choose **Create project**.
3. Name the project `ARVE`.
4. Add the folder you just made (`Desktop/ARVE`). Do not pick a different folder.

## Paste this line

In the chat for that project, paste this and send it:

```text
Set up ARVE from https://github.com/Transformaiton/arve in this folder
```

Codex will ask once if it may install git, Git LFS, Node, ffmpeg, uv, and yt-dlp, and then download about 2 GB of editing tools. Say yes. You should not be asked again, and you should not be asked to install Claude or Grok.

## What happens next

Setup usually takes several minutes. The download is about 2 GB the first time. When it finishes, Codex shows a checklist. Every line should say PASS. It also gives you a link that opens the editor in your browser. An **ARVE** shortcut is also placed on your desktop.

Your videos are saved in a folder called `ARVE` inside your Videos folder (`Videos\ARVE` on Windows, `Movies` is not used). Codex creates that folder.

## Open the editor later

Double-click the **ARVE** shortcut on your desktop. It starts the editor if it is not already running and opens it in your browser.

You can also open the same Codex project and the same Desktop/ARVE folder. Say:

```text
open my dashboard
```

Or use the link Codex gave you. You do not run setup again.

## Update

In the editor, press **Update to latest** at the top. Or, in the Codex chat, say:

```text
update ARVE
```

Your videos stay where they are.

## If something goes wrong

- A line says FAIL. Copy that line back into the Codex chat and say "fix this".
- Codex offers to install Claude or Grok. Say no. You are already in Codex. For an edit the page saved, say `apply my notes`.
- The Desktop folder was not empty. Codex should still put ARVE in that folder. If it stops, it will name the file that is in the way.
- Codex says it cannot find a command. Open a new Codex chat in the same project so the new tools are on its path, and say `npm run doctor`.

More detail for the other apps: [Claude Code](INSTALL-CLAUDE-CODE.md), [Grok](INSTALL-GROK.md).
