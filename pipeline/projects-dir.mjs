// Where video projects live. settings/user.json "projectsDir" (or ARVE_PROJECTS) points at a
// folder outside the repository, usually ~/Videos/ARVE. Unset means projects/ inside the repo.
// When it is set, projects/ in the repo is a link to that folder, so every command that already
// writes projects/<name> lands in the user's folder. git pull never deletes that folder.
import {existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {root, tools} from './tools.mjs';

const STAMP_FILES = ['pipeline/requirements-voice.txt', 'pipeline/requirements-effects.txt', 'pipeline/requirements-transcribe.txt', 'package-lock.json'];

export function readProjectsDir({rootDir = root, settingsFile, env = process.env} = {}) {
  const fromEnv = env.ARVE_PROJECTS?.trim();
  if (fromEnv) return resolve(fromEnv);
  const file = settingsFile || join(rootDir, 'settings', 'user.json');
  try {
    const user = JSON.parse(readFileSync(file, 'utf8'));
    const value = typeof user.projectsDir === 'string' ? user.projectsDir.trim() : '';
    if (!value) return null;
    return isAbsolute(value) ? resolve(value) : resolve(rootDir, value);
  } catch {
    return null;
  }
}

/** The folder projects are read from and written to. */
export function projectsDir(options) {
  return readProjectsDir(options) || join(options?.rootDir || root, 'projects');
}

function samePath(a, b) {
  return resolve(a) === resolve(b);
}

/** Point <repo>/projects at the configured folder. No-op when unset or already correct. */
export function linkProjectsDir(options = {}) {
  const rootDir = options.rootDir || root;
  const target = readProjectsDir({...options, rootDir});
  const link = join(rootDir, 'projects');
  if (!target) return {linked: false, dir: link};
  if (samePath(target, rootDir) || target.startsWith(join(rootDir, '.git') + (process.platform === 'win32' ? '\\' : '/'))) {
    throw new Error('projectsDir cannot be the ARVE folder itself.');
  }
  mkdirSync(target, {recursive: true});
  if (samePath(target, link)) return {linked: false, dir: link};
  let stat = null;
  try { stat = lstatSync(link); } catch { /* missing */ }
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  const point = () => { symlinkSync(target, link, kind); return {linked: true, dir: target}; };
  if (!stat) return point();
  if (stat.isSymbolicLink()) {
    const current = resolve(dirname(link), readlinkSync(link));
    if (samePath(current, target)) return {linked: true, dir: target};
    rmSync(link, {force: true});
    return point();
  }
  const names = readdirSync(link).filter(name => name !== '.gitkeep');
  if (!names.length) {
    rmSync(link, {recursive: true, force: true});
    return point();
  }
  return {linked: false, dir: link, warning: `projects/ already holds videos, so they stay in the ARVE folder. ${target} was created and was not switched on.`};
}

/** Merge projectsDir into settings/user.json and link projects/. */
export function saveProjectsDir(dir, {rootDir = root, settingsFile} = {}) {
  const file = settingsFile || join(rootDir, 'settings', 'user.json');
  mkdirSync(dirname(file), {recursive: true});
  let user = {};
  try { user = JSON.parse(readFileSync(file, 'utf8')); } catch { /* new file */ }
  if (!user || typeof user !== 'object' || Array.isArray(user)) user = {};
  user.projectsDir = resolve(dir);
  writeFileSync(file, JSON.stringify(user, null, 2) + '\n');
  mkdirSync(user.projectsDir, {recursive: true});
  return linkProjectsDir({rootDir, settingsFile: file, env: {}});
}

export function setupStamp({rootDir = root} = {}) {
  const hash = createHash('sha256');
  for (const file of STAMP_FILES) {
    const path = join(rootDir, file);
    hash.update(file);
    hash.update(existsSync(path) ? readFileSync(path) : '');
  }
  return hash.digest('hex');
}

export function stampFile(rootDir = root) {
  return join(rootDir === root ? tools : join(rootDir, '.tools'), 'setup-stamp');
}

export function setupStampMatches(rootDir = root) {
  try { return readFileSync(stampFile(rootDir), 'utf8').trim() === setupStamp({rootDir}); } catch { return false; }
}

export function writeSetupStamp(rootDir = root) {
  const file = stampFile(rootDir);
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, setupStamp({rootDir}) + '\n');
}

if (process.argv[1] && process.argv[1].endsWith('projects-dir.mjs') && process.argv.includes('--set')) {
  const dir = process.argv[process.argv.indexOf('--set') + 1];
  if (!dir) { console.error('Usage: node pipeline/projects-dir.mjs --set <folder>'); process.exit(1); }
  const result = saveProjectsDir(dir);
  console.log(result.warning || `Projects folder: ${result.dir}`);
}
