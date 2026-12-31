// Find yt-dlp on PATH or in the places setup installs it.
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {root} from './tools.mjs';

const WIN = process.platform === 'win32';

export function ytDlpCandidates() {
  const names = WIN ? ['yt-dlp.exe', 'yt-dlp'] : ['yt-dlp'];
  const dirs = [
    join(root, '.tools', 'bin'),
    join(homedir(), '.local', 'bin'),
  ];
  return dirs.flatMap(dir => names.map(name => join(dir, name)));
}

export function ytDlpBin() {
  const which = spawnSync(WIN ? 'where' : 'which', ['yt-dlp'], {windowsHide: true, encoding: 'utf8'});
  if (which.status === 0) {
    const found = String(which.stdout || '').trim().split(/\r?\n/)[0];
    if (found) return found;
  }
  return ytDlpCandidates().find(file => existsSync(file)) || null;
}
