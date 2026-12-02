// The first-run download of the editing engines (uv, Python, voice, transcription).
// One run at a time. The log is what the onboarding panel polls.
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';

let job = null;

export function setupState() {
  if (!job) return {running: false, log: []};
  return {running: !job.finished, started: job.started, finished: job.finished ?? null, code: job.code ?? null, log: job.lines.slice(-40)};
}

export function startSetup() {
  if (job && !job.finished) throw new Error('Editing tools are already being installed.');
  const run = {started: Date.now(), lines: [], finished: null, code: null};
  const child = spawn(process.execPath, [join(root, 'arve', 'runtime', 'run-setup.mjs')], {
    cwd: root,
    windowsHide: true,
    env: process.env,
  });
  const take = chunk => {
    for (const line of String(chunk).split(/\r?\n/)) {
      const text = line.trimEnd();
      if (!text) continue;
      run.lines.push(text);
      if (run.lines.length > 400) run.lines.shift();
    }
  };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  child.on('error', error => { run.lines.push(error.message); run.finished = Date.now(); run.code = 1; });
  child.on('close', code => { run.finished = Date.now(); run.code = code ?? 1; });
  run.child = child;
  job = run;
  return setupState();
}
