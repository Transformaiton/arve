# ARVE

**Advertise Robot Video Editor.** A free editor for [AdvertiseRobot.com](https://advertiserobot.com) members. You use it from inside a coding chat: Claude Code, the Codex app, or Grok. Make an empty folder named `ARVE` on your Desktop, open that folder in the app, and paste:

```text
Set up ARVE from https://github.com/Transformaiton/arve in this folder
```

That fills the folder you already opened, installs the tools (about 2 GB the first time), and opens the editor. Your videos go in a folder called `ARVE` inside Videos. Later, say `update ARVE` or press **Update to latest**.

Pick the app you already have. Each guide is written for someone who usually only uses chat:

- [Codex desktop app](docs/INSTALL-CODEX.md) (Projects, then Create project, then add the folder)
- [Claude Code](docs/INSTALL-CLAUDE-CODE.md)
- [Grok](docs/INSTALL-GROK.md)

Use the strongest full model in that app, not a light or mini one. You do not install a second AI tool. A Windows installer is coming later. It is not how you set ARVE up today.

Optional, if you install Claude Code plugins: `/plugin marketplace add Transformaiton/arve` then install the `arve` plugin. The one line above is enough without the plugin. Codex reads `.agents/skills`. Grok reads `.grok/skills` and `skills/`.

Arve walks you through importing a video and making an edit. Copyright for the engine stays in [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

![Arve, the robot mascot](arve/branding/icon-256.png)

## Install (Windows app, optional)

1. Open the [latest release](https://github.com/Transformaiton/arve/releases/latest).
2. Download `ARVE-Setup-<version>.exe` and run it.
3. Windows SmartScreen will warn until the app is code-signed (see [docs/MASTER_PLAN.md](docs/MASTER_PLAN.md)). Choose **More info**, then **Run anyway**.
4. Open **ARVE** from the Start menu or the desktop shortcut. There is no terminal.
5. Arve asks you to connect an AI, import a video and install the one-time editing tools (about 2 GB: voice, transcription, effects).

The app checks GitHub Releases on launch. When a newer version is published, the window shows **Update available** and **Update now**.

## Develop

Node 22 or newer. From this folder:

```bash
npm install
npm run dev          # Electron window, live server, bundled ffmpeg
npm run dashboard    # the same editor in a browser, no Electron
npm run update       # git pull of main, then npm install (browser installs)
npm run icons        # rebuild icon.ico and the PNG sizes from arve/branding/logo-source.jpg
npm run arve:test
npm run dist         # Windows installer (run on Windows, or let GitHub Actions do it)
```

`npm run dist` writes `dist/ARVE-Setup-<version>.exe`. Publishing happens in GitHub Actions when a `v*` tag is pushed (`.github/workflows/release.yml`). Day to day: commit, bump `version` in `package.json`, tag `vX.Y.Z`, push the tag. See [docs/MASTER_PLAN.md](docs/MASTER_PLAN.md) and [docs/UPSTREAM.md](docs/UPSTREAM.md).

The logo source is `arve/branding/logo-source.jpg`. Replace that file and run `npm run icons` to change the mascot everywhere, including the chest mark.

## What the upstream project is

Complete set of AI agent skills for content creation, including the video editor, writing scripts, storyboard,
scheduling to social media, and setting up DM automations to drive sales. ARVE keeps that engine and adds the
desktop app, the in-app chat, and packaging.

![100 looks from one take: effects, themes, filters, captions, text, 3D, charts, app UI, transitions and finished reels](gallery/showcase/showcase-16x9.jpg)

<table>
<tr>
<td><a href="gallery/reels/arve-edited-this-video-modern.mp4"><img src="docs/readme/themes/modern.jpg" alt="Meet the editor, modern theme" width="200"></a></td>
<td><a href="gallery/reels/arve-effects-showcase.mp4"><img src="docs/readme/themes/futuristic.jpg" alt="Effects from the library" width="200"></a></td>
<td><a href="gallery/reels/arve-howto.mp4"><img src="docs/readme/walkthrough-talking-head.jpg" alt="A how-to cut on his own audio" width="200"></a></td>
</tr>
<tr>
<td><a href="gallery/reels/arve-edited-this-video-modern.mp4">Meet the editor</a></td>
<td><a href="gallery/reels/arve-effects-showcase.mp4">Effects from the library</a></td>
<td><a href="gallery/reels/arve-howto.mp4">A how-to, on his own audio</a></td>
</tr>
</table>

## Using it with an AI agent as well

The desktop app has its own chat (Ask Arve). The usual way in is still the folder you opened in Claude Code, Codex, or Grok. The setup line is at the top of this page. If the review page cannot find a command-line tool, it says **Tell your agent: apply my notes** and saves the request in the project. Say that in the same chat. Do not install a second AI tool.

## How to use it

Open ARVE and ask Arve, or open an agent in this folder. Drag a video into the chat when a prompt needs one.

| To | Say |
| --- | --- |
| Write a script | `write a 30-second script about Claude Code` |
| Make a video | `make a faceless video on this topic: Claude Code` |
| Edit a video | `edit this video` |
| Edit a video in a style you like | `edit this video based on this style: <paste Instagram reel URL>` |
| Add an effect | `add the spatial windows effect behind me` |
| Plan a week of posts & carousels | `plan my week` or `create a carousel style from references/` |
| Open the weekly Brand Studio | `open my studio` (or `npm run studio`) |
| Post to social media | `post this video to Instagram and TikTok` |

> [!IMPORTANT]
> **In the app, your videos are the library on the left.** A dev checkout also serves them at
> `http://localhost:4600/dashboard/` (`npm run link` prints the real address if 4600 is taken).

Claude sends a link to a storyboard before it makes a video. Press **Make my video** to approve, then mark any changes
on the review page.

In the video editor, you can still make edits.

Click on any scene and tell AI what you want to change.

Click “Screenshot” and AI can “see” your scene. No more copy pasting screenshots into your terminal/agent :)

This all runs locally on your computer, consuming only tokens, using any AI agent. There are no expensive “credits”.

And every scene edit runs in PARALLEL - this means you can give feedback on one scene, let Claude/Agent edit it, while
you’re providing feedback on another scene. Just this saves HOURS.

![The review page: the video, a note box and a timeline of sections](docs/readme/editor.jpg)

More prompts, effects, themes and settings: [docs/GUIDE.md](docs/GUIDE.md). For developers: [docs/REFERENCE.md](docs/REFERENCE.md).

## What's included

**Themes**

| Preview | Theme | Look |
| --- | --- | --- |
| <img src="docs/readme/themes/modern.jpg" width="110" alt="modern"> | `modern` (default) | Fast editorial opener: charcoal canvas, full-bleed vertical pictures, bold type, colour from the footage. |
| <img src="docs/readme/themes/minimal.jpg" width="110" alt="minimal"> | `minimal` | Quiet product-launch explainer: one object centred on a near-black canvas, one line of text. |
| <img src="docs/readme/themes/gta6.jpg" width="110" alt="gta6"> | `gta6` | Comic-panel coastal sunset: angled panels, pink-to-orange skies, inked outlines. |
| <img src="docs/readme/themes/editorial.jpg" width="110" alt="editorial"> | `editorial` | Magazine page: daylight paper, aubergine ink, a condensed serif with an italic accent word, hairline rules. |
| <img src="docs/readme/themes/glass.jpg" width="110" alt="glass"> | `glass` | Frosted glass for fast, professional edits: milky or smoked glass cards with big rounded corners. |
| <img src="docs/readme/themes/fashion.jpg" width="110" alt="fashion"> | `fashion` | Fashion film: the footage carries everything, one short white word at a time. |
| <img src="docs/readme/themes/futuristic.jpg" width="110" alt="futuristic"> | `futuristic` | Sci-fi interface: thin glowing line-work, notched frames, corner brackets, mono readouts in cyan. |
| <img src="docs/readme/themes/comic.jpg" width="110" alt="comic"> | `comic` | Print comic: flat primary colours, halftone dots, thick ink, bursts and speech balloons. |
| <img src="docs/readme/themes/lifestyle.jpg" width="110" alt="lifestyle"> | `lifestyle` | Bright and airy: mint-cream paper, warm ink, one fresh green, handwriting accents. |
| <img src="docs/readme/themes/historical.jpg" width="110" alt="historical"> | `historical` | Archive documentary: black-and-white photographs on torn paper, maps and timelines, old-film wear. |
| <img src="docs/readme/themes/grunge.jpg" width="110" alt="grunge"> | `grunge` | Photocopied street poster: soot black and bone paper, torn edges, tape, stamps, marker scribbles. |
| <img src="docs/readme/themes/horror.jpg" width="110" alt="horror"> | `horror` | Horror title sequence: near-black slate, bone-white condensed capitals, grain and flicker. |
| <img src="docs/readme/themes/lines-of-light.jpg" width="110" alt="lines-of-light"> | `lines-of-light` | Thin neon lines on near-black and deep teal haze, each with a red and blue echo. |
| <img src="docs/readme/themes/psychedelic.jpg" width="110" alt="psychedelic"> | `psychedelic` | UV blacklight poster: AI-painted space sky and mushroom forest, dark navy letters with a neon cyan rim and magenta glow. |
| <img src="docs/readme/themes/chalkboard.jpg" width="110" alt="chalkboard"> | `chalkboard` | Classroom blackboard: green slate, handwritten white chalk with yellow for emphasis, taped printouts marked up in chalk. |

**Effects**

| Preview | Effect | What it does |
| --- | --- | --- |
| <img src="docs/readme/effects/gta6_poster.jpg" width="110" alt="gta6_poster"> | `gta6_poster` | Turns you into a game-cover poster with the hook in bold type, then snaps back to live. |
| <img src="docs/readme/effects/text_behind_slice.jpg" width="110" alt="text_behind_slice"> | `text_behind_slice` | Big title behind you on a colour card; a cut line slices it and the halves slide apart. |
| <img src="docs/readme/effects/reel_flythrough.jpg" width="110" alt="reel_flythrough"> | `reel_flythrough` | The shot shrinks into a card and the camera flies through playing reels. |
| <img src="docs/readme/effects/ai_prompt.jpg" width="110" alt="ai_prompt"> | `ai_prompt` | A chat box above your head types the ask as you say it, then sends it. |
| <img src="docs/readme/effects/edit_preview.jpg" width="110" alt="edit_preview"> | `edit_preview` | The shot shrinks into an "Editing with…" card and plays sped up with a progress line. |
| <img src="docs/readme/effects/raw_vs_edit.jpg" width="110" alt="raw_vs_edit"> | `raw_vs_edit` | Raw and edited cards play the same moment side by side; the edited one grows to full screen. |
| <img src="docs/readme/effects/feed_scroll.jpg" width="110" alt="feed_scroll"> | `feed_scroll` | A phone card above your head swipes through reels, each with its view count. |
| <img src="docs/readme/effects/storyboard_pages.jpg" width="110" alt="storyboard_pages"> | `storyboard_pages` | Storyboard pages above your head, a thumbnail and a line per shot; the pages flip. |
| <img src="docs/readme/effects/insights_zoom.jpg" width="110" alt="insights_zoom"> | `insights_zoom` | A reel-insights card slides in, the numbers count up and the camera pushes into the views. |
| <img src="docs/readme/effects/catalog_grid.jpg" width="110" alt="catalog_grid"> | `catalog_grid` | End card: "Comment KEYWORD" over a numbered grid of reels that fills in tile by tile. |
| <img src="docs/readme/effects/lines_of_light.jpg" width="110" alt="lines_of_light"> | `lines_of_light` | The room goes dark and thin neon lines draw an editing timeline behind you. |
| <img src="docs/readme/effects/spatial-windows.jpg" width="110" alt="spatial-windows"> | `spatial-windows` | Frosted glass windows float in the air around you, some behind you, with live stats and charts. Works in every theme. |
| <img src="docs/readme/effects/composer.jpg" width="110" alt="composer"> | `composer` | Claude app: your clip attached, the slash command typed on the keyboard with autocomplete. |
| <img src="docs/readme/effects/chat.jpg" width="110" alt="chat"> | `chat` | Claude app: your command as a pill, the spinning spark and "Editing with…", then the reply. |
| <img src="docs/readme/effects/greeting.jpg" width="110" alt="greeting"> | `greeting` | Claude app: a new chat where a short message is typed key by key and sent. |
| <img src="docs/readme/effects/prompt.jpg" width="110" alt="prompt"> | `prompt` | Claude app: the composer as a floating card, the prompt typing letter by letter. |
| <img src="docs/readme/effects/worklog.jpg" width="110" alt="worklog"> | `worklog` | Claude at work: a dark card listing the steps of the job, each one lighting up as it finishes. |
| <img src="docs/readme/effects/style-scan.jpg" width="110" alt="style-scan"> | `style-scan` | Claude learning a style: reel covers stream into the spinning spark. |
| <img src="docs/readme/effects/terminal.jpg" width="110" alt="terminal"> | `terminal` | Claude Code in a terminal window: `claude` is typed and the request goes in. |
| <img src="docs/readme/effects/edit-hook.jpg" width="110" alt="edit-hook"> | `edit-hook` | Opening hook: an "editing your video…" status pill above your head, then the title slams in. |
| <img src="docs/readme/effects/agent-rain.jpg" width="110" alt="agent-rain"> | `agent-rain` | Little Claude agents tumble down over the picture. |
| <img src="docs/readme/effects/stamp.jpg" width="110" alt="stamp"> | `stamp` | A small "Edited by Claude" pill on a full-screen result. |
| <img src="docs/readme/effects/endcard.jpg" width="110" alt="endcard"> | `endcard` | Claude answers the comment keyword and a card of results resolves from pixels. |
| <img src="docs/readme/effects/comment-dm.jpg" width="110" alt="comment-dm"> | `comment-dm` | Instagram: a viewer comments your keyword, then your auto-DM arrives. |
| <img src="docs/readme/effects/dm-send.jpg" width="110" alt="dm-send"> | `dm-send` | Instagram: a message thread where your outgoing messages pop in one after another. |
| <img src="docs/readme/effects/feed-scroll.jpg" width="110" alt="feed-scroll"> | `feed-scroll` | Instagram: a phone card swipes up through your reels, each with its view count. |
| <img src="docs/readme/effects/insights-zoom.jpg" width="110" alt="insights-zoom"> | `insights-zoom` | Instagram: a reel-insights card with numbers counting up and a highlighted stat. |
| <img src="docs/readme/effects/platform-orbit.jpg" width="110" alt="platform-orbit"> | `platform-orbit` | Nine platform badges spin in a tilted ring around your head. |
| <img src="docs/readme/effects/strike-checklist.jpg" width="110" alt="strike-checklist"> | `strike-checklist` | Big uppercase items above your head, each crossed out in red on its cue. |
| <img src="docs/readme/effects/app-strike.jpg" width="110" alt="app-strike"> | `app-strike` | Editing-app tiles pop in and get red crosses. |
| <img src="docs/readme/effects/screen-scroll.jpg" width="110" alt="screen-scroll"> | `screen-scroll` | A browser window scrolls down a tall screenshot with a cursor, like a screen recording. |
| <img src="docs/readme/effects/proof-deck.jpg" width="110" alt="proof-deck"> | `proof-deck` | Stills from the finished edit are dealt like tilted cards behind you. |
| <img src="docs/readme/effects/backdrop.jpg" width="110" alt="backdrop"> | `backdrop` | An accent-colour background with soft top-light and a drifting grid. |

**Everything else**

| | |
| --- | --- |
| **Light and filters** | cop_lights, cel_shade, color_grade, light_neon, light_golden_hour, halation |
| **Captions** | slam-word, panel-pop, heavy, one-word, letter-stagger, top-line |
| **Text** | headline-slam, marquee-wall, quote-card, countdown, end-card |
| **3D** | coin-spin, cash-rain, palm-horizon, sunset-drive, frame-corridor, panel-ring |
| **Charts** | bar-chart, donut, big-number, ranking, funnel, line-chart |
| **Transitions** | page_turn, ink_swipe, zoom_through, swing_doors, tile_flip |
| **Sounds** | 29 sound effects, all synthesized |
| **Pipeline** | Cut, find your face, plan, render, check. Local voice and transcription, so the default path costs nothing. |
| **Your style** | Your colours, fonts and captions, remembered for every next video. |
| **Writing and posting** | brand-brief, post-writer, post-grader, viral-hooks, repurpose, post-scheduler |

Browse it all playing live on the dashboard.

### Project layout

```text
.  (this repository, the ARVE app)
├── NOTICE               Upstream credit (contentskills by Blotato) and the AGPL terms
├── AGENTS.md            Instructions for every coding agent. CLAUDE.md and GEMINI.md just import it.
├── arve/                The ARVE product: desktop app, branding, AI providers, Higgsfield, onboarding
│   ├── desktop/           Electron main process (window, updater, no terminal)
│   ├── ui/                Shell injected into the editor pages
│   ├── providers/         Claude Code, Codex, Grok CLI, and Anthropic / OpenAI / xAI API keys
│   ├── engines/           Higgsfield (Seedance) integration point
│   ├── branding/          Swappable logo source and generated icons
│   └── runtime/           Bundled ffmpeg/ffprobe path, uv download, first-run setup
├── skills/              The agent skills, one folder each with a SKILL.md (also linked as .claude/skills)
│   ├── setup/             "setup https://github.com/Transformaiton/arve": clone, tools, videos folder, dashboard
│   ├── arve-update/       "update ARVE": pull main, npm install, setup only when tools changed
│   ├── make-video/        The video playbook: faceless videos, talking-head edits, storyboards, re-makes
│   ├── quality-check/     Checks a finished video and keeps fixing it until it passes
│   ├── generate/          Optional paid AI footage through kie.ai
│   ├── personal-brand-os/ Weekly 7-day brand system, custom carousel styles + PNG renderer, and live 3-tab Brand Studio (`npm run studio`)
│   └── content-coach/, brand-brief/, post-writer/, post-grader/,
│       viral-hooks/, repurpose/, post-scheduler/    Writing and posting (posting goes through Blotato)
├── pipeline/            The engine (Node and Python): cut, transcribe, find faces, voice, render,
│   │                    combine, check, patch one section, undo. Every npm run command lives here.
│   ├── storyboard/        The storyboard page you approve before anything renders
│   ├── review/            The review page where you pause the video and mark changes
│   └── draft/             The quick preview player
├── library/             Everything that ends up on screen
│   ├── themes/            One folder per look (15 themes): captions, text, effects,
│   │                      transitions, D3 charts, Three.js 3D, Lottie, overlays and fonts.
│   │                      BUILDING-A-THEME.md explains how to add one.
│   ├── _shared/           Used by every theme: caption engine, placement and the app safe zone,
│   │                      light and filter effects, signature effects, shader transitions,
│   │                      sound effects, presenters (the mushroom narrator), common charts and 3D
│   ├── ui/                Look-alike app screens: Claude, Instagram, reel kit
│   ├── voiceover/         The free voices, with samples
│   └── models/            Small on-device models for face detection and cutting you out of the background
├── templates/           Reusable video structures (for example "compare-videos"), independent of the theme
├── examples/            Two complete projects to learn from: faceless-ai-voice and talking-head
├── dashboard/           The local web app: dashboard, My videos and the gallery (npm run link opens it)
├── gallery/             Finished reels and the showcase sheet at the top of this page
├── settings/            defaults.json, plus user.example.json as the template for your own settings
├── style/               profile.example.json, the template for your look and learnt tastes
├── docs/                GUIDE.md (for users) and REFERENCE.md (storyboard formats, every command)
├── .claude-plugin/      Claude Code plugin and marketplace manifests
├── plugin.json          Codex plugin manifest
└── .grok-plugin/        Grok plugin manifest
```

Created on your computer, never committed:

```text
├── projects/<name>/     One folder per video: storyboard.json, voice, renders, out/cut.mp4,
│                        earlier versions (cut-v<n>.mp4) and final.mp4
├── settings/user.json   Your name, handle and preferences (written during setup)
├── style/profile.json   Your colours, fonts, captions and the notes Claude learnt from you
└── .tools/              Downloaded by npm run setup: voice and transcription models,
                         Python environments and a headless browser
```

## Credits and licence

ARVE is maintained by [AdvertiseRobot](https://advertiserobot.com) (Royal Dean, [Transformaiton](https://transformaiton.com))
and is free for AdvertiseRobot.com members. The source is public.

The video engine, themes, skills and pipeline are **contentskills by Blotato**:
https://github.com/blotato/contentskills

The code is licensed under the GNU Affero General Public License, version 3 only (`AGPL-3.0-only`); see [LICENSE](LICENSE)
and [NOTICE](NOTICE). Fonts, models, Electron and the bundled FFmpeg binaries keep their own licences
([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). The licence covers the code, not the videos you make with it, and
it gives no rights in media you bring yourself.
