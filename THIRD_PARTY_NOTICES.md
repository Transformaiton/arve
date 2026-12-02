# Third-party notices

The project's own code is licensed under AGPL-3.0-only (see `LICENSE`). The files below come from other projects and
keep their own licences. Each licence text sits beside the file it covers.

| What | Where | Licence file |
| --- | --- | --- |
| D3 7.9.2 | `library/_shared/vendor/d3-7.9.2.min.js` | `library/_shared/vendor/D3-LICENSE` |
| three.js 0.160.1 | `library/_shared/vendor/three-0.160.1.min.js` | `library/_shared/vendor/three-LICENSE.txt` |
| lottie-web 5.12.2 | `library/_shared/vendor/lottie-5.12.2.min.js` | `library/_shared/vendor/lottie-LICENSE.md` |
| YuNet face detector | `library/models/yunet/` | `library/models/yunet/YUNET-LICENSE` |
| PP-HumanSeg person segmentation | `library/models/pphumanseg/` | `library/models/pphumanseg/LICENSE` |
| Fonts | `library/**/fonts/` | `<family>-LICENSE.txt` next to each font file |
| Shader transitions adapted from other authors | `library/_shared/shader_transitions.py` | `library/_shared/shader_transitions-NOTICES.md` |

Not bundled, downloaded by `npm run setup` into `.tools/` (git-ignored): the Kokoro voice model, the Whisper speech
model, a headless Chrome, and the Python packages named in `pipeline/requirements-*.txt`. Each is used under its own
licence.

## Desktop app (ARVE)

The Windows shell adds these, on top of the list above:

| What | Where | Licence |
| --- | --- | --- |
| Electron | npm `electron` (dev) / the installed app runtime | MIT |
| electron-updater | npm `electron-updater` | MIT |
| electron-builder | npm `electron-builder` (dev, not shipped in the app) | MIT |
| FFmpeg binary | npm `ffmpeg-static` | GPL-3.0-or-later (the binary). Source: https://ffmpeg.org and https://github.com/eugeneware/ffmpeg-static |
| ffprobe binary | npm `ffprobe-static` | The package metadata is MIT; the binary is FFmpeg's ffprobe, GPL-3.0-or-later. Source: https://ffmpeg.org |

FFmpeg is bundled so the installed app can edit without a separate install. You can replace both binaries (`ARVE_FFMPEG` and `ARVE_FFPROBE`). Combining them with this AGPL program keeps the result under AGPL-3.0-only for ARVE's own code and GPL-3.0-or-later for the FFmpeg binaries.

## Sound and music

Every sound effect in `library/_shared/sfx/` is synthesized by this project's own code
(`library/_shared/sfx/generate.py`, `generate_extra.py`) and is covered by the project licence. No music ships.

## Example and gallery media

The videos in `gallery/` and `examples/` show the project's author, who chose to include them. They are examples, not
stock footage: the code licence does not give a right to reuse a person's likeness or voice. Product names and looks
shown in the UI kits (`library/ui/`) belong to their owners and are used to depict those products.
