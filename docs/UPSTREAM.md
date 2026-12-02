# Keeping ARVE mergeable with contentskills

ARVE is a fork of [blotato/contentskills](https://github.com/blotato/contentskills). The video
engine stays upstream. ARVE's product code is confined to `arve/` plus a few marked hooks, so a
merge from upstream is a normal git merge rather than a re-brand every time.

## Sync

```bash
git remote add upstream https://github.com/blotato/contentskills.git   # once
git fetch upstream
git checkout main
git merge upstream/main
```

Resolve conflicts, run `npm run arve:test`, then `npm run dev` and click through the dashboard,
a storyboard and Ask Arve. Bump `version` in `package.json` when the merge should ship as an
update, tag `vX.Y.Z` and push the tag. GitHub Actions publishes the installer.

## Where ARVE's changes are

| Path | Why it differs |
| --- | --- |
| `arve/` | All product code: Electron, shell, providers, Higgsfield, icons, setup helper. New files, so upstream merges do not touch them. |
| `dashboard/serve.mjs` | Marked `ARVE:` — serves `arve/`, injects the shell into HTML, answers `/api/arve/*`, serves the favicon, reports `app: 'arve'` from `/api/whoami`. `link.mjs` matches the server by folder `root`, not by the app name. |
| `dashboard/*.html`, `pipeline/review/index.html` | Visible name and titles. The shell also rewrites these at runtime, so a new upstream page still says ARVE. |
| `skills/personal-brand-os/scripts/studio-ui.html`, `open-viewer.mjs` | Studio header logo and product name. Scheduling still uses the upstream posting skill. |
| `package.json` | Name, version, Electron scripts and the electron-builder config. Expect a conflict on every upstream edit of this file. |
| `README.md`, `docs/GUIDE.md`, `AGENTS.md`, `skills/setup/SKILL.md` | User-facing name, plus a short fork banner so agents do not clone upstream over this folder. |
| `NOTICE`, `THIRD_PARTY_NOTICES.md` | Credits and the FFmpeg / Electron notices. `LICENSE` is unchanged. |
| `plugin.json`, `.claude-plugin/`, `.grok-plugin/` | Package metadata shown when the folder is installed as an agent plugin. |
| `.github/workflows/release.yml` | Windows installer. `daily-maintenance.yml` is upstream and left as it is. |
| `.gitignore` | `dist/` and `settings/arve.json`. |

Do not rebrand strings inside `library/`, `pipeline/` (other than the review title), examples or gallery.
Those are the engine. A theme that draws the word "Claude" is depicting a product, not ARVE's chrome.

## After a painful merge

If `dashboard/serve.mjs` conflicts, keep the upstream function and re-apply only the lines commented
`ARVE:`. The shell does the rest. If `package.json` conflicts, keep upstream scripts and re-apply
the `arve` name, `version`, `main`, the desktop scripts, `dependencies` and the `build` block.
