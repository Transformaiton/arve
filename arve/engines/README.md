# Generative video engines

ARVE edits footage locally. A generative engine is a separate, paid API the
user connects with their own account. Higgsfield is the first one, because it
hosts Seedance and the other video models on a single key.

## Higgsfield

- Account and keys: https://console.higgsfield.ai
- Docs: https://docs.higgsfield.ai/docs/quickstart
- Auth header: `Authorization: Key KEY_ID:KEY_SECRET`
- Confirmed model in this version: `bytedance/seedance-2.5/text-to-video`
  (https://docs.higgsfield.ai/docs/models/seedance-2-5/text-to-video)

`higgsfield.mjs` exports:

| Function | What it does in 0.1.0 |
| --- | --- |
| `generationRequest` | Builds the POST body (9:16, the shape of a reel). No network. |
| `probeHiggsfield` | Checks the key against a status URL that is not a real job. Does not spend credit. |
| `submitGeneration` | Would POST the job and return `request_id` / `status_url`. The Settings screen does not call it yet. |

To add another Higgsfield model, append its endpoint id to `HIGGSFIELD_MODELS`.
Image-to-video and reference-to-video are documented by Higgsfield beside
Seedance; they belong in that list once a scene in the editor has a button that
asks for a clip. The editor should then drop the finished mp4 into the project
and treat it like any other imported shot.

Do not call Higgsfield from the browser. The key stays in `settings/arve.json`
(or the installed app's user-data file) and only the local server reads it.
