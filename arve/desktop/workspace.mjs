// Installed copies live under Program Files or LocalAppData, which an update
// replaces. Projects, downloaded models and the setup cache are junctions out
// to the user-data folder so an update keeps the videos. In a dev checkout
// those folders already sit in the repo, and this file is not used.
import {copyFileSync, existsSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';

const LINKED = ['projects', '.tools', '.cache'];

function linkDir(appRoot, dataRoot, name) {
  const target = join(dataRoot, name);
  const link = join(appRoot, name);
  mkdirSync(target, {recursive: true});
  let current = null;
  try { current = lstatSync(link); } catch { /* missing */ }
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  if (!current) { symlinkSync(target, link, kind); return; }
  if (current.isSymbolicLink()) {
    if (readlinkSync(link) !== target) { rmSync(link, {force: true}); symlinkSync(target, link, kind); }
    return;
  }
  // A real directory left by an older install: leave the files where they are.
}

function restore(saved, live) {
  if (!existsSync(live) && existsSync(saved)) copyFileSync(saved, live);
}

export function prepareWorkspace(appRoot, userData) {
  const dataRoot = join(userData, 'workspace');
  mkdirSync(dataRoot, {recursive: true});
  for (const name of LINKED) linkDir(appRoot, dataRoot, name);
  restore(join(userData, 'user.json'), join(appRoot, 'settings', 'user.json'));
  restore(join(userData, 'profile.json'), join(appRoot, 'style', 'profile.json'));
  return dataRoot;
}

export function persistUserFiles(appRoot, userData) {
  const pairs = [
    [join(appRoot, 'settings', 'user.json'), join(userData, 'user.json')],
    [join(appRoot, 'style', 'profile.json'), join(userData, 'profile.json')],
  ];
  for (const [live, saved] of pairs) if (existsSync(live)) copyFileSync(live, saved);
}
