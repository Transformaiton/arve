# This repository is ARVE

ARVE (https://github.com/Transformaiton/arve) is its own product line. Do not add another
video-editor repository as a remote, and do not merge one in. Product code lives in `arve/`.
The editor, themes and pipeline live in this same repository.

`npm run dev` opens the desktop app. `npm run dist` builds the Windows installer. Publishing
is in [MASTER_PLAN.md](MASTER_PLAN.md): bump `version` in `package.json`, tag `vX.Y.Z`, and
push the tag.
