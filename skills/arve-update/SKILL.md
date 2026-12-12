---
name: arve-update
description: Update an ARVE checkout from GitHub. Triggers on "update ARVE", "/arve-update", "update to latest", and "get the latest ARVE". Runs git pull of main, Git LFS, npm install, and setup only when the tool files changed. Does not delete the user's videos folder.
allowed-tools: Bash, Read
---

# Update ARVE

Use this when the user says "update ARVE" or "/arve-update". The folder must be the ARVE checkout (it has `pipeline/update.mjs`). If they are not in it, `cd` to `~/ARVE` or `%USERPROFILE%\ARVE`, or wherever `settings/user.json` lives next to `pipeline/`.

From that folder run:

```bash
npm run update
npm run link
```

`npm run update` does this:

1. Warns if there are local changes, stashes them, and puts them back after the pull.
2. `git pull --ff-only origin main`.
3. `git lfs pull` when Git LFS is installed. If it is not, say so and continue.
4. `npm install`.
5. `npm run setup` only when the requirements or the lockfile changed. Otherwise it skips the big download.
6. Leaves `projectsDir` (their videos folder) alone.

Then open the address `npm run link` prints. Tell them they are on the latest version.

The same work runs when they press **Update to latest** at the top of the dashboard. Do not use that button inside the Windows app. The installed app updates from GitHub Releases with **Update now**.

If the pull cannot fast-forward, stop and show the git error. Do not rebase or reset their branch unless they ask.
