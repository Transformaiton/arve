// One-shot used by the desktop app's "Install editing tools" button.
// Downloads uv when it is missing, puts the bundled ffmpeg on PATH, then runs
// the upstream setup (Python environments, voice, transcription, browser).
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {applyRuntimePath} from './binaries.mjs';
import {ensureUv} from './ensure-uv.mjs';
import {root} from '../../pipeline/tools.mjs';

applyRuntimePath();
try {
  const uv = await ensureUv();
  console.log(uv.downloaded ? `Downloaded uv to ${uv.command}` : 'uv is already on PATH.');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const child = spawn(process.execPath, [join(root, 'pipeline', 'setup.mjs')], {cwd: root, stdio: 'inherit', windowsHide: true, env: process.env});
child.on('error', error => { console.error(error.message); process.exit(1); });
child.on('exit', code => process.exit(code ?? 1));
