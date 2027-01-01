// Bring a git checkout of ARVE up to origin/main without touching the videos folder.
//   node pipeline/update.mjs            print what would change, or pass --apply
//   node pipeline/update.mjs --apply    stash, pull, lfs, npm install, setup only if tools changed
//   node pipeline/update.mjs --apply --restart   then start the dashboard again
import {spawn, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './tools.mjs';
import {linkProjectsDir, setupStampMatches, writeSetupStamp} from './projects-dir.mjs';
import {createDesktopShortcut, shortcutMessage} from './desktop-shortcut.mjs';

function gitBin() {
  const extra = process.platform === 'win32'
    ? ['C:\\Tools\\Git\\cmd\\git.exe', 'C:\\Program Files\\Git\\cmd\\git.exe', join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'cmd', 'git.exe')]
    : [];
  for (const candidate of extra) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return 'git';
}

const git = (args, extra = {}) => spawnSync(gitBin(), args, {windowsHide: true, cwd: root, encoding: 'utf8', maxBuffer: 8 << 20, ...extra});

export function gitAvailable() {
  return git(['rev-parse', '--is-inside-work-tree']).stdout?.trim() === 'true';
}

function lfsAvailable() {
  return spawnSync(gitBin(), ['lfs', 'version'], {windowsHide: true, cwd: root, encoding: 'utf8'}).status === 0;
}

/** What origin/main has that this checkout does not. Fetches first. */
export function checkUpdate() {
  if (!gitAvailable()) return {git: false, behind: 0, commits: [], detail: 'This copy was not installed with git. In Claude Code, type: setup https://github.com/Transformaiton/arve'};
  const fetched = git(['fetch', 'origin', 'main']);
  if (fetched.status !== 0) return {git: true, behind: 0, commits: [], error: (fetched.stderr || fetched.stdout || 'Could not reach GitHub.').trim().slice(0, 500)};
  const head = git(['rev-parse', 'HEAD']).stdout.trim();
  const remote = git(['rev-parse', 'origin/main']).stdout.trim();
  const count = Number(git(['rev-list', '--count', `${head}..${remote}`]).stdout.trim()) || 0;
  const log = count ? git(['log', '--pretty=format:%h%x09%s', `${head}..${remote}`]).stdout.trim() : '';
  const commits = log ? log.split('\n').filter(Boolean).map(line => { const tab = line.indexOf('\t'); return {sha: line.slice(0, tab), title: line.slice(tab + 1)}; }) : [];
  let localVersion = '', remoteVersion = '';
  try { localVersion = JSON.parse(git(['show', 'HEAD:package.json']).stdout).version || ''; } catch { /* ignore */ }
  try { remoteVersion = JSON.parse(git(['show', 'origin/main:package.json']).stdout).version || ''; } catch { /* ignore */ }
  const dirty = git(['status', '--porcelain']).stdout.trim();
  return {git: true, behind: count, commits, head, remote, localVersion, remoteVersion, dirty: Boolean(dirty), detail: count ? `${count} new commit${count === 1 ? '' : 's'} on main.` : 'You are on the latest version.'};
}

export function localStamp() {
  if (!gitAvailable()) return {head: '', localVersion: ''};
  const head = git(['rev-parse', 'HEAD']).stdout.trim();
  let localVersion = '';
  try { localVersion = JSON.parse(git(['show', 'HEAD:package.json']).stdout).version || ''; } catch { /* ignore */ }
  return {head, localVersion};
}

function run(command, args) {
  const result = spawnSync(command, args, {windowsHide: true, cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' && (command === 'npm' || command === 'npm.cmd')});
  const text = `${result.stdout || ''}${result.stderr || ''}`.trim();
  if (result.status !== 0) throw new Error(text.split('\n').slice(-8).join('\n').slice(0, 1200) || `${command} failed`);
  return text;
}

/** Update this checkout. Throws a sentence on failure. Returns {stashed, setup, log}. */
export function applyUpdate() {
  const status = checkUpdate();
  if (!status.git) throw new Error(status.detail);
  if (status.error) throw new Error(status.error);
  const lines = [];
  const say = line => { if (line) { lines.push(line); console.log(line); } };
  let stashed = false;
  if (status.dirty) {
    say('Local changes were found. They are stashed, then put back after the update.');
    const stash = git(['stash', 'push', '--include-untracked', '-m', 'arve-update']);
    if (stash.status !== 0) throw new Error((stash.stderr || 'Could not stash local changes.').trim());
    stashed = true;
  }
  if (status.behind) {
    const pull = git(['pull', '--ff-only', 'origin', 'main']);
    if (pull.status !== 0) {
      if (stashed) git(['stash', 'pop']);
      throw new Error((pull.stderr || pull.stdout || 'git pull failed').trim().slice(0, 800));
    }
    say(pull.stdout.trim() || `Updated to ${status.remote.slice(0, 7)}.`);
  } else say('Already on the latest commit.');
  if (lfsAvailable()) {
    const lfs = git(['lfs', 'pull']);
    say(lfs.status === 0 ? 'Git LFS files are up to date.' : `Git LFS pull did not finish: ${(lfs.stderr || '').trim().slice(0, 200)}`);
  } else say('Git LFS is not installed. Videos that are still placeholders stay placeholders.');
  say(run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install']).split('\n').slice(-3).join('\n'));
  const linked = linkProjectsDir();
  if (linked.warning) say(linked.warning);
  let setup = false;
  if (!setupStampMatches()) {
    say('Tool versions changed. Running setup…');
    run(process.execPath, ['pipeline/setup.mjs']);
    writeSetupStamp();
    setup = true;
  } else say('Editing tools are unchanged. Setup was skipped.');
  if (stashed) {
    const pop = git(['stash', 'pop']);
    if (pop.status !== 0) say('Your stashed changes did not apply cleanly. They are still in git stash. Run git stash pop when you are ready.');
    else say('Local changes were put back.');
  }
  try {
    const shortcut = createDesktopShortcut();
    say(`Desktop shortcut: ${shortcut.path}`);
    say(shortcutMessage(shortcut));
  } catch (error) {
    say('Could not create the desktop shortcut: ' + (error.message || error));
  }
  return {stashed, setup, log: lines.filter(Boolean), behind: status.behind};
}

function relaunch() {
  const port = process.env.ARVE_UPDATE_PORT || '4600';
  const pid = process.env.ARVE_DASHBOARD_PID || '';
  const child = spawn(process.execPath, ['pipeline/relaunch.mjs', port, pid], {windowsHide: true, cwd: root, detached: true, stdio: 'ignore'});
  child.unref();
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    if (process.argv.includes('--apply')) {
      const result = applyUpdate();
      console.log(result.setup ? 'Update finished. Setup ran.' : 'Update finished.');
      console.log('The ARVE shortcut is on your desktop. Double-click it to open ARVE.');
      if (process.argv.includes('--restart')) relaunch();
    } else {
      const status = checkUpdate();
      console.log(status.detail || '');
      for (const commit of status.commits || []) console.log(`${commit.sha} ${commit.title}`);
      process.exitCode = status.error ? 1 : 0;
    }
  } catch (error) {
    console.error(error.message || error);
    process.exitCode = 1;
  }
}

export const relaunchDashboard = relaunch;
