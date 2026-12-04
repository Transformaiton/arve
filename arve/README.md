# ARVE product layer

The desktop shell, branding, AI connections and packaging live here. The plan is
[docs/MASTER_PLAN.md](../docs/MASTER_PLAN.md).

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
