// npm run doctor — a pass/fail list of everything setup needs. Exit 1 when any line fails.
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {findFile, paths, browserName, root, voiceModelFiles} from './tools.mjs';
import {ytDlpBin} from './yt-dlp.mjs';
import {shortcutPath} from './desktop-shortcut.mjs';

const WIN = process.platform === 'win32';

function run(command, args) {
  const result = spawnSync(command, args, {encoding: 'utf8', windowsHide: true});
  const text = `${result.stdout || ''}${result.stderr || ''}`.trim().split('\n')[0] || '';
  return {ok: result.status === 0, detail: text.slice(0, 180), error: result.error?.message || ''};
}

function command(name, args, label = name) {
  const found = run(WIN ? 'where' : 'which', [name]);
  if (!found.ok) return {name: label, ok: false, detail: found.error || `${name} was not found on PATH`};
  const version = run(name, args);
  return {name: label, ok: version.ok, detail: version.ok ? (version.detail || 'installed') : (version.detail || version.error || `${name} failed`)};
}

export function checks() {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const lines = [
    {name: 'git', ...(() => { const r = command('git', ['--version']); return {ok: r.ok, detail: r.detail}; })()},
    command('git-lfs', ['version'], 'git-lfs'),
    {name: 'node', ok: nodeMajor >= 22, detail: `v${process.versions.node}${nodeMajor >= 22 ? '' : ' (need 22 or newer)'}`},
    command('ffmpeg', ['-version'], 'ffmpeg'),
    command('uv', ['--version'], 'uv'),
    {name: 'yt-dlp', ...(() => { const bin = ytDlpBin(); if (!bin) return {ok: false, detail: 'not installed (needed to learn a style from a reel)'}; const version = run(bin, ['--version']); return {ok: version.ok, detail: version.ok ? (version.detail || bin) : (version.detail || version.error || 'yt-dlp failed')}; })()},
    {name: 'npm packages', ok: existsSync(join(root, 'node_modules')), detail: existsSync(join(root, 'node_modules')) ? 'node_modules is present' : 'run npm install'},
    {name: 'voice environment', ok: existsSync(paths.voicePython), detail: existsSync(paths.voicePython) ? paths.voicePython : 'run npm run setup'},
    {name: 'effects environment', ok: existsSync(paths.effectsPython), detail: existsSync(paths.effectsPython) ? paths.effectsPython : 'run npm run setup'},
    {name: 'transcribe environment', ok: existsSync(paths.transcribePython), detail: existsSync(paths.transcribePython) ? paths.transcribePython : 'run npm run setup'},
    {name: 'voice model', ok: voiceModelFiles.every(file => existsSync(join(paths.voiceModels, file.name))), detail: voiceModelFiles.every(file => existsSync(join(paths.voiceModels, file.name))) ? 'kokoro files present' : 'run npm run setup'},
    {name: 'headless browser', ok: Boolean(findFile(paths.browser, browserName)), detail: findFile(paths.browser, browserName) ? 'chrome-headless-shell present' : 'run npm run setup'},
    {name: 'desktop shortcut', ok: existsSync(shortcutPath()), detail: existsSync(shortcutPath()) ? shortcutPath() : 'run npm run setup'},
  ];
  return lines;
}

export function report(lines = checks()) {
  const failed = lines.filter(line => !line.ok);
  const text = ['ARVE doctor', ...lines.map(line => `${line.ok ? 'PASS' : 'FAIL'}  ${line.name}  ${line.detail}`), failed.length ? `${failed.length} failed` : 'All checks passed.'].join('\n');
  return {ok: failed.length === 0, text, failed: failed.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = report();
  console.log(result.text);
  if (!result.ok) process.exitCode = 1;
}
