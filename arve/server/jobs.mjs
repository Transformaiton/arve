// One background job at a time for installs, "edit it for me", and learning a style.
import {spawn} from 'node:child_process';

const jobs = new Map();

export function jobState(id) {
  const job = jobs.get(id);
  if (!job) return {running: false, log: []};
  return {id, running: !job.finished, started: job.started, finished: job.finished ?? null, code: job.code ?? null, log: job.lines.slice(-30), result: job.result ?? null};
}

export function startJob(id, command, args, {cwd, env = process.env, shell = false} = {}) {
  const current = jobs.get(id);
  if (current && !current.finished) throw new Error('That is already running.');
  const run = {started: Date.now(), lines: [], finished: null, code: null, result: null};
  const child = spawn(command, args, {cwd, env, shell, windowsHide: true});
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
  jobs.set(id, run);
  return jobState(id);
}

export function finishJob(id, result) {
  const job = jobs.get(id);
  if (job) job.result = result;
}
