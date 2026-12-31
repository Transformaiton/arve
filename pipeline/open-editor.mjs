#!/usr/bin/env node
// Starts the local editor if it is not already running, then opens it in the browser.
// Used by the desktop shortcut. The address is the same one `npm run link` prints.
import {spawn} from 'node:child_process';
import {editorUrl} from './editor-url.mjs';

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], {detached: true, stdio: 'ignore', windowsHide: true}).unref();
    return;
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(command, [url], {detached: true, stdio: 'ignore'}).unref();
}

try {
  const url = await editorUrl();
  console.log(url);
  openBrowser(url);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
