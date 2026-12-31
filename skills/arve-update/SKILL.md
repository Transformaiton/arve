---
name: arve-update
description: Update an ARVE checkout from GitHub. Triggers on "update ARVE", "/arve-update", "update to latest", and "get the latest ARVE" in Claude Code, Codex, and Grok. Runs git pull of main, Git LFS, npm install, and setup only when the tool files changed. Does not delete the user's videos folder.
when-to-use: update ARVE, update to latest, get the latest ARVE
allowed-tools: Bash, Read
---

# Update ARVE

Use this when the user says "update ARVE", "update to latest", or "/arve-update", in Claude Code, Codex, or Grok. The folder must be the ARVE checkout (it has `pipeline/update.mjs`). If they are not in it, use the folder they already opened. Do not clone a second copy to `~/ARVE`.

From that folder run:

```bash
npm run update
npm run link
```

`npm run update` does this:

1. Warns if there are local changes, stashes them, and puts them back after the pull.
2. `git pull --ff-only origin main`.
3. `git lfs pull` when Git LFS is installed. If it is not, say so and continue.
4. `npm install`. That also creates or refreshes the **ARVE** desktop shortcut, including the first update from an older install.
5. `npm run setup` only when the requirements or the lockfile changed. Otherwise it skips the big download.
6. Leaves `projectsDir` (their videos folder) alone.
7. Creates or refreshes the **ARVE** desktop shortcut again if needed.

Then open the address `npm run link` prints. Tell them they are on the latest version, that the ARVE shortcut is on the desktop, and that they open ARVE by double-clicking it.

The same work runs when they press **Update to latest** at the top of the dashboard. Do not use that button inside the Windows app. The installed app updates from GitHub Releases with **Update now**.

If the pull cannot fast-forward, stop and show the git error. Do not rebase or reset their branch unless they ask.
