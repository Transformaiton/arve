// Download a reel and save a named editing style. Needs yt-dlp on PATH.
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {root} from './tools.mjs';

const hidden = {windowsHide: true, encoding: 'utf8'};

function slug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

export function learnStyle({url, name, rootDir = root}) {
  const id = slug(name);
  if (!id) throw new Error('Name the style first.');
  if (!/^https?:\/\//i.test(url || '')) throw new Error('Paste a full link, starting with https://');
  if (spawnSync(process.platform === 'win32' ? 'where' : 'which', ['yt-dlp'], hidden).status !== 0) {
    throw new Error('yt-dlp is not installed, so Alo cannot download that reel yet. Install yt-dlp and try again.');
  }
  const dir = join(rootDir, 'style', 'learned', id);
  mkdirSync(dir, {recursive: true});
  const video = join(dir, 'source.mp4');
  const downloaded = spawnSync('yt-dlp', ['-f', 'mp4/best', '--no-playlist', '-o', video, url], {cwd: rootDir, windowsHide: true, encoding: 'utf8', maxBuffer: 1 << 22});
  if (downloaded.status !== 0 || !existsSync(video)) {
    const detail = (downloaded.stderr || downloaded.stdout || 'yt-dlp failed').trim().split('\n').slice(-8).join('\n');
    throw new Error(detail);
  }
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', video], hidden);
  const duration = Number(probe.stdout?.trim()) || null;
  const frame = join(dir, 'frame.jpg');
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '0.4', '-i', video, '-frames:v', '1', frame], {windowsHide: true});
  const style = {
    id, name: String(name).trim(), url, duration,
    saved: new Date().toISOString(),
    notes: 'Saved from a reel. Open Edit styles to use the name when you edit.',
    frame: existsSync(frame) ? `style/learned/${id}/frame.jpg` : null,
  };
  writeFileSync(join(dir, 'style.json'), JSON.stringify(style, null, 2) + '\n');
  return style;
}
