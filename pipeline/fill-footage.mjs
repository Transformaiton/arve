// Crop letterbox bars out of a prepared clip and fill the 9:16 frame.
import {spawnSync} from 'node:child_process';
import {existsSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {effectsPython, root} from './tools.mjs';

export function fillLetterbox(file, run) {
  const frame = file + '.bar.jpg';
  const grabbed = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', file, '-frames:v', '1', frame], {windowsHide: true});
  if (grabbed.status !== 0) return false;
  let python;
  try { python = effectsPython(); } catch { python = 'python3'; }
  const probe = spawnSync(python, [join(root, 'pipeline/fill-frame.py'), 'detect', frame], {encoding: 'utf8', windowsHide: true});
  rmSync(frame, {force: true});
  const crop = String(probe.stdout || '').trim();
  if (!/^\d+:\d+:\d+:\d+$/.test(crop)) return false;
  const tmp = file + '.fill.mp4';
  run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `crop=${crop},scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`, '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', tmp], 'Filling the frame');
  renameSync(tmp, file);
  return true;
}

export function fillProjectFootage(project, rootDir = root) {
  const file = join(rootDir, 'projects', project, 'footage.mp4');
  if (!existsSync(file)) return false;
  const marker = file + '.filled';
  if (existsSync(marker)) return false;
  const run = (command, args, what) => { if (spawnSync(command, args, {windowsHide: true, stdio: 'inherit'}).status !== 0) throw Error(what + ' failed.'); };
  const filled = fillLetterbox(file, run);
  writeFileSync(marker, filled ? 'filled\n' : 'checked\n');
  return filled;
}
