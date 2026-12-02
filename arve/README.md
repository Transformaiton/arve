# ARVE product layer

Everything added on top of contentskills lives here, so an upstream merge does not have to
pick through the engine. How to sync is [docs/UPSTREAM.md](../docs/UPSTREAM.md). The full
plan is [docs/MASTER_PLAN.md](../docs/MASTER_PLAN.md).

| Folder | Role |
| --- | --- |
| `desktop/` | Electron window, auto-update, file picker. No terminal. |
| `ui/` | Onboarding, Ask Arve, settings. Injected into every editor page. |
| `providers/` | Claude Code, Codex CLI, Grok CLI, and Anthropic / OpenAI / xAI API keys. |
| `engines/` | Higgsfield (Seedance). The request is built; generation is not sent yet. |
| `branding/` | Swappable `logo-source.jpg` and the generated icons. `npm run icons`. |
| `runtime/` | Bundled ffmpeg/ffprobe on PATH, uv download, first-run setup. |
| `server/` | `/api/arve/*`, mounted by `dashboard/serve.mjs`. |

`npm run dev` opens the window. `npm run dist` builds the Windows installer.
