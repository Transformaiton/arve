#!/usr/bin/env node
// Starts ARVE as a desktop window. Used when Electron is missing, and by `npm run open`.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {root} from './tools.mjs';
import {editorUrl} from './editor-url.mjs';

function electronBin() {
  const win = join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  const nix = join(root, 'node_modules', 'electron', 'dist', 'electron');
  if (process.platform === 'win32' && existsSync(win)) return win;
  if (existsSync(nix)) return nix;
  return null;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], {detached: true, stdio: 'ignore', windowsHide: true}).unref();
    return;
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(command, [url], {detached: true, stdio: 'ignore'}).unref();
}

try {
  const electron = electronBin();
  if (electron) {
    spawn(electron, [root], {cwd: root, detached: true, stdio: 'ignore', windowsHide: false}).unref();
    process.exit(0);
  }
  const url = await editorUrl();
  console.log(url);
  openBrowser(url);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
