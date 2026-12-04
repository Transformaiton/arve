// The videos ARVE can see: the operating system's Videos folder, a VIDEOS folder
// next to it, and any extra folders the user adds. Import copies a file into the inbox.
import {copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, extname, join, resolve, sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {bundledBinaries} from '../runtime/binaries.mjs';
import {root} from '../../pipeline/tools.mjs';

const VIDEO = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);
const SLUG = /[^a-z0-9]+/g;

export function inboxFolder() {
  const dir = join(homedir(), 'Videos', 'ARVE');
  mkdirSync(dir, {recursive: true});
  return dir;
}

/** Folders to scan. The inbox is always included so an import is visible. */
export function foldersToScan(extra = []) {
  const home = homedir();
  const candidates = [
    join(home, 'Videos'),
    join(home, 'VIDEOS'),
    join(home, 'OneDrive', 'Videos'),
    inboxFolder(),
    ...extra,
  ];
  const seen = new Set();
  const out = [];
  for (const folder of candidates) {
    if (typeof folder !== 'string' || !folder.trim()) continue;
    let dir;
    try { dir = resolve(folder); } catch { continue; }
    if (seen.has(dir) || !existsSync(dir)) continue;
    try { if (!statSync(dir).isDirectory()) continue; } catch { continue; }
    seen.add(dir);
    out.push(dir);
  }
  return out;
}

function walk(dir, depth, out) {
  if (depth > 2 || out.length > 400) return;
  let entries = [];
  try { entries = readdirSync(dir, {withFileTypes: true}); } catch { return; }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, depth + 1, out);
    else if (VIDEO.has(extname(entry.name).toLowerCase())) {
      try {
        const stat = statSync(path);
        out.push({path, name: entry.name, bytes: stat.size, modified: Math.round(stat.mtimeMs)});
      } catch { /* unreadable */ }
    }
  }
}

export function listVideos(extra = []) {
  const folders = foldersToScan(extra);
  const videos = [];
  for (const folder of folders) walk(folder, 0, videos);
  videos.sort((a, b) => b.modified - a.modified);
  return {folders, inbox: inboxFolder(), videos};
}

export function insideFolders(file, folders) {
  const resolved = resolve(file);
  return folders.some(folder => resolved === folder || resolved.startsWith(folder.endsWith(sep) ? folder : folder + sep));
}

function slugFrom(name) {
  const base = basename(name, extname(name)).toLowerCase().replace(SLUG, '-').replace(/^-|-$/g, '').slice(0, 40);
  return base || 'video';
}

function uniqueProject(slug) {
  let name = slug, n = 2;
  while (existsSync(join(root, 'projects', name))) name = `${slug}-${n++}`;
  return name;
}

function durationOf(file) {
  const bin = bundledBinaries().ffprobe || 'ffprobe';
  const result = spawnSync(bin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], {encoding: 'utf8'});
  const seconds = Number(String(result.stdout || '').trim());
  if (seconds > 0) return Math.round(seconds * 1000) / 1000;
  throw new Error('Could not read how long that video is. Install the editing tools, then try again.');
}

/** Copy a video into a project and write a footage storyboard ready to split and edit. */
export function openVideoProject(file, {theme = 'modern', style = ''} = {}) {
  if (!existsSync(file) || !VIDEO.has(extname(file).toLowerCase())) throw new Error('Choose a video file (mp4, mov, mkv, webm).');
  const duration = durationOf(file);
  const name = uniqueProject(slugFrom(file));
  const dir = join(root, 'projects', name);
  mkdirSync(dir, {recursive: true});
  copyFileSync(file, join(dir, 'footage.mp4'));
  const storyboard = {
    title: basename(file, extname(file)),
    theme: /^[a-z0-9-]+$/.test(theme) ? theme : 'modern',
    ...(style && /^[A-Za-z0-9_-]+$/.test(style) ? {style} : {}),
    captions: 'heavy',
    footage: {file: 'footage.mp4', duration, uncut: true},
    sections: [{id: 'part-1', title: 'Part 1', start: 0, end: duration, job: ''}],
    effects: [],
    overlays: [],
    transitions: [],
  };
  writeFileSync(join(dir, 'storyboard.json'), JSON.stringify(storyboard, null, 2) + '\n');
  return {project: name, title: storyboard.title, duration, url: `/pipeline/review/?project=${name}`};
}

/** Copy a file the user picked into the Videos/ARVE inbox and return the new path. */
export function importVideo(file) {
  if (!existsSync(file) || !VIDEO.has(extname(file).toLowerCase())) throw new Error('Choose a video file (mp4, mov, mkv, webm).');
  const destDir = inboxFolder();
  let dest = join(destDir, basename(file));
  if (existsSync(dest)) dest = join(destDir, `${Date.now()}-${basename(file)}`);
  copyFileSync(file, dest);
  return dest;
}
