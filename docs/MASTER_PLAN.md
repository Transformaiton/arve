# ARVE master plan

ARVE (Advertise Robot Video Editor) is the free desktop app AdvertiseRobot.com members download.
The online editor on the site has a small set of effects (about 30) and a **Download PRO** button.
That button leads here. PRO, in this plan, means the full local editor: the contentskills library
(100+ themes and effects), no credit meter, the member's own AI, and Arve in the window to walk
them through an edit. The source stays public under AGPL-3.0-only. Upstream is
[blotato/contentskills](https://github.com/blotato/contentskills); see [NOTICE](../NOTICE) and
[UPSTREAM.md](UPSTREAM.md).

Owner: Royal Dean, AdvertiseRobot.com / Transformaiton.com.

## What 0.1.0 is

| Piece | State |
| --- | --- |
| Rebrand of the window, dashboard, studio, README and package metadata | Done. Blotato logos are out of the UI. Credit stays in Credits, NOTICE and THIRD_PARTY_NOTICES. |
| Arve onboarding | Done. First launch walks through connecting AI, importing a video, making an edit, and the one-time tool download. |
| Windows desktop app | Done. Electron opens the existing editor server in its own window. No terminal. Node is Electron's Node (`ELECTRON_RUN_AS_NODE` for the server and every script it spawns). ffmpeg and ffprobe are bundled via `ffmpeg-static` and `ffprobe-static` and put on PATH. |
| Installer | Configured. `npm run dist` runs electron-builder NSIS (per-user, Start menu and desktop shortcuts, AGPL shown as the installer licence). GitHub Actions builds it on `windows-latest` when a `v*` tag is pushed. |
| Auto-update | Done in the app. On launch the packaged app asks the GitHub provider (owner `Transformaiton`, repo `arve`) and shows **Update available** / **Update now**. electron-builder publishes `latest.yml` next to the exe. |
| AI connections | Claude Code, Codex CLI and Grok CLI are started on this machine with the user's existing subscription login. Anthropic, OpenAI and xAI API keys are the fallback and are chat-only (they cannot edit files). There is no "Log in with ChatGPT" button. The CLI runner and the Anthropic request path are tested end to end against a fake process and a fake HTTP response. A live key or a live CLI is still the user's. |
| Higgsfield / Seedance | Integration point only. Settings stores the key id and secret, a no-spend credential check is implemented, and `submitGeneration()` knows the Seedance 2.5 text-to-video POST. The button does not send that POST, so it cannot spend the balance. See `arve/engines/README.md`. |
| User data across updates | Packaged app junctions `projects/`, `.tools/` and `.cache/` out to `%APPDATA%\ARVE\workspace`, and mirrors `settings/user.json` and `style/profile.json`. An update replaces the program, not the videos. |

## Positioning

```text
AdvertiseRobot.com
  online editor, ~30 effects
  [ Download PRO ]
        |
        v
ARVE (this app)
  free for AR members
  full contentskills library, local render, member's own AI
  public source, AGPL
```

The site's Download PRO link should point at
`https://github.com/Transformaiton/arve/releases/latest` until there is a page on
advertiserobot.com that hosts the same file. Membership check is not in 0.1.0: the build is
public, which matches "free, with public source". A later build can ask for a member token
without making the source private. The AGPL still requires offering source to anyone who receives
the app, including non-members who get a copy.

## Day-to-day release loop

1. Commit the change on a branch and merge it to `main`.
2. Bump `"version"` in `package.json` (electron-updater compares this, and only this, with the release).
3. Tag that commit: `git tag v0.1.1` and `git push origin v0.1.1`.
4. `.github/workflows/release.yml` runs on the tag, on a Windows runner: `npm ci`, `npm run arve:test`, `npx electron-builder --win nsis --publish always`.
5. The workflow uploads `ARVE-Setup-<version>.exe`, the blockmap and `latest.yml` to the GitHub Release for that tag.
6. Installed copies check on next launch, show **Update available**, and **Update now** downloads and restarts into the new version.

`workflow_dispatch` runs the same job if a tag's build needs a retry. The tag must already exist; electron-builder publishes onto it.

Do not publish from a laptop with `npm run dist` unless `GH_TOKEN` is set on purpose. CI is the path that users update from.

## Code signing (TODO)

0.1.0 is unsigned. On Windows that means SmartScreen: "Windows protected your PC", publisher unknown. The user clicks **More info** then **Run anyway**. Reputation does not accumulate for an unsigned binary the way it does for a signed one, and every new download can warn again.

Options, rough 2026 prices, for Royal to pick:

| Option | What you get | Rough cost |
| --- | --- | --- |
| Do nothing | SmartScreen warning on every new download. Fine for a private beta among members who expect it. | $0 |
| Standard (OV) code-signing certificate | Signed publisher name. SmartScreen reputation builds after enough installs. Cert is a file or a cloud key. | about $200–400 / year (Sectigo, DigiCert and similar) |
| EV code-signing certificate | SmartScreen trust is immediate. The key lives on a hardware token or a cloud HSM. More paperwork. | about $300–700 / year |
| Azure Artifact Signing / Microsoft Trusted Signing | Microsoft-backed signatures, the current recommended path for SmartScreen, billed as a subscription rather than a token in the post. | on the order of $10 / month for the basic public-trust tier, plus identity verification |

When a certificate exists, electron-builder picks it up from `CSC_LINK` / `CSC_KEY_PASSWORD` (or the Windows certificate store) during the release workflow. No app change is required beyond storing those as GitHub Actions secrets. Do not commit a certificate or a password.

Also still open: macOS notarization, if a Mac build is added later. Not part of the Windows 0.1.0 installer.

## How the app is put together

```text
Electron main (arve/desktop/main.mjs)
  |  spawns, with ELECTRON_RUN_AS_NODE=1 and ffmpeg on PATH
  v
dashboard/serve.mjs          the contentskills server, unchanged apart from the ARVE hooks
  |  injects arve/ui/shell.js into every HTML page
  v
BrowserWindow at 127.0.0.1   onboarding, Ask Arve, settings, update banner
  |
  +-- /api/arve/chat         providers/index.mjs
  |       cli:  claude -p / codex exec / grok -p     (edits the project)
  |       api:  Anthropic Messages, OpenAI and xAI chat completions   (talk only)
  +-- /api/arve/engines/higgsfield     request is built, not sent
```

The server is a child process on purpose. Setting `ELECTRON_RUN_AS_NODE` inside the Electron main process would stop Electron being Electron. The child inherits it, and so do the pipeline scripts it spawns with `process.execPath`, which is why `npm run make` from the editor works without a separate Node install.

`asar` is off. Python and the pipeline read files from disk; they cannot read an asar archive.

uv and the Python environments are not inside the installer (they are about 2 GB and Smart App Control on Windows can block the Python uv downloads; the upstream guide already says to keep that protection on). The onboarding button runs `arve/runtime/run-setup.mjs`, which downloads a uv binary into `.tools/bin` if `uv` is not on PATH, then runs `npm run setup`.

## AI providers

One interface: `probeProvider` and `completeWith` in `arve/providers/index.mjs`.

| Id | Kind | Edits files? | How the user connects |
| --- | --- | --- | --- |
| `claude-cli` | CLI | Yes | Install Claude Code, run `claude` once, sign in with the Claude subscription. Same `-p` print mode the editor already uses for review notes. |
| `codex-cli` | CLI | Yes | Install the Codex CLI, run `codex` once, sign in with the ChatGPT plan that includes Codex. ARVE runs `codex exec --skip-git-repo-check`. |
| `grok-cli` | CLI, best-effort flags | Yes | Install the Grok CLI and sign in. Default invocation is `grok -p`. If that build uses different flags, change `promptArgs` in `arve/providers/cli.mjs` or set `GROK_BIN`. |
| `anthropic-api` | API key | No | Key from console.anthropic.com. Model default `claude-sonnet-4-5`, editable in Settings. |
| `openai-api` | API key | No | Key from platform.openai.com. Model default `gpt-4.1`. |
| `xai-api` | API key | No | Key from console.x.ai. Model default `grok-3`. |

A website session is not a credential these APIs will accept, so the settings screen says that in words and does not pretend otherwise. Keys live in `settings/arve.json` (mode 0600) or, once installed, in `%APPDATA%\ARVE\arve.json`. The browser only receives `set: true` and the last four characters.

The end-to-end paths covered by `npm run arve:test` are: a CLI process is spawned and its stdout comes back as the reply, and the Anthropic client posts the documented Messages request and reads the text block. The other API clients share that OpenAI-shaped code. Pointing them at a real key is the part that still needs Royal's account.

## Higgsfield

Documented in `arve/engines/README.md`. Next step, when a scene needs a generated clip:

1. Settings already holds the key id and secret (`Authorization: Key id:secret`).
2. Call `submitGeneration()` after the user confirms the spend.
3. Poll `status_url` until `completed`, download `video.url` into the project, and drop it on the timeline as footage.
4. Add image-to-video and reference-to-video model ids to `HIGGSFIELD_MODELS` as those buttons appear. The client does not change.

Seedance 2.5 text-to-video is the one endpoint confirmed against the public docs
(`POST https://api.higgsfield.ai/bytedance/seedance-2.5/text-to-video`, 9:16 for a reel).

## Roadmap past 0.1.0

In rough order. Each one should land as its own version tag so members get it from **Update now**.

1. **Ship 0.1.0** from CI and point Download PRO at the release. Confirm SmartScreen copy on the site so members are not surprised.
2. **Turn on Higgsfield generation** behind a confirm that shows the cost in words ("this spends your Higgsfield balance") and a progress chip on the storyboard.
3. **A real import bin.** Drag a file onto the window, copy it into `projects/<name>/`, run the existing `cut` → `footage` → storyboard path, and open the storyboard. Today import hands the path to the connected CLI.
4. **Ad-shaped templates.** Hook, offer, proof, CTA, sized for the member's brand kit. The upstream templates stay; these are AdvertiseRobot presets in `arve/` that fill a storyboard.
5. **Timeline for the small edits** that should not need an agent: trim (the review page already has the API), caption move, effect on/off. Keep the agent for "make it feel like this reel".
6. **Member sign-in that does not lock the source.** Optional check against AdvertiseRobot for the Download PRO audience, with the AGPL build still usable offline and still public.
7. **Code signing**, then a second release so the updater itself is signed. Until then, the first install is the one that warns.
8. **Mac build** only after Windows is signed and the update loop has shipped once. Same electron-builder config, a `macos-latest` job, notarization secrets.
9. **Better than upstream, on purpose.** Ideas that use the fact this is a product and not a folder an agent opens:
   - Arve remembers the member's brand (colours, handle, offer) and applies it without a storyboard edit.
   - One take in, several cuts out: hook variants for the same ad, rendered with the existing section cache.
   - The effect library filtered to "what an ad needs" first, the full 100+ behind it.
   - A before/after of the raw take and the cut on the review page, which the engine can already render.
   - Publish stays a separate confirm. The writing skills and the Blotato scheduler can stay the posting path; the ARVE window should not grow a Blotato logo to do it.

## What Royal still has to do

- The v1 logo, including the Xi chest mark, is `arve/branding/logo-source.jpg`. Replace that file and run `npm run icons` if the mascot changes. The published v0.1.0 installer still has the earlier reconstruction until the next tag.
- Push a `v*` tag once this branch is on `main` (or tag the branch if a release is wanted before merge). CI needs Actions enabled on the repository. No extra secret: `GITHUB_TOKEN` publishes the release. The repository is public, so installed apps can read the release without a token.
- Install Claude Code, Codex or the Grok CLI on a machine and sign in once, or paste an API key in Settings, to talk to a real model. The tests do not call a paid API.
- Decide on a signing certificate before a wide member release.
- Point the site's Download PRO button at the release.
- If Higgsfield generation should spend balance, that is a deliberate follow-up: `submitGeneration` is implemented and not hooked to a button.
