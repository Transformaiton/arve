#!/usr/bin/env node
// Puts an ARVE shortcut on the desktop. Double-clicking it starts the local editor
// if needed and opens the same address `npm run link` prints.
//   node pipeline/desktop-shortcut.mjs
import {spawnSync} from 'node:child_process';
import {chmodSync, existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './tools.mjs';

const repo = resolve(root);

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';

function run(command, args, extra = {}) {
  return spawnSync(command, args, {encoding: 'utf8', windowsHide: true, ...extra});
}

/** Desktop folder for this user. Override with ARVE_DESKTOP_DIR in tests. */
export function desktopDir({env = process.env, platform = process.platform, home = homedir()} = {}) {
  if (env.ARVE_DESKTOP_DIR) return env.ARVE_DESKTOP_DIR;
  if (platform === 'win32') {
    const found = run('powershell.exe', ['-NoProfile', '-STA', '-Command', "[Environment]::GetFolderPath('Desktop')"]);
    const dir = (found.stdout || '').trim();
    if (found.status === 0 && dir) return dir;
    return join(home, 'Desktop');
  }
  if (platform === 'linux') {
    const found = run('xdg-user-dir', ['DESKTOP']);
    const dir = (found.stdout || '').trim();
    if (found.status === 0 && dir && dir !== home) return dir;
  }
  return join(home, 'Desktop');
}

export function shortcutPath(desktop = desktopDir()) {
  if (WIN) return join(desktop, 'ARVE.lnk');
  if (MAC) return join(desktop, 'ARVE.app');
  return join(desktop, 'ARVE.desktop');
}

function iconFile() {
  const ico = join(repo, 'arve', 'branding', 'icon.ico');
  const png = join(repo, 'arve', 'branding', 'icon-256.png');
  const fallback = join(repo, 'arve', 'branding', 'icon.png');
  if (WIN && existsSync(ico)) return ico;
  if (existsSync(png)) return png;
  return fallback;
}

function rememberNode() {
  const cache = join(repo, '.cache');
  mkdirSync(cache, {recursive: true});
  writeFileSync(join(cache, 'node-path.txt'), process.execPath);
}

function quoteDesktop(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function writeLinuxShortcut(desktop) {
  const path = join(desktop, 'ARVE.desktop');
  const body = [
    '[Desktop Entry]',
    'Version=1.0',
    'Type=Application',
    'Name=ARVE',
    'Comment=Open the ARVE editor',
    `Exec=${quoteDesktop(process.execPath)} ${quoteDesktop(join(repo, 'pipeline', 'open-editor.mjs'))}`,
    `Path=${repo}`,
    `Icon=${iconFile()}`,
    'Terminal=false',
    'Categories=AudioVideo;',
    'StartupNotify=true',
    '',
  ].join('\n');
  writeFileSync(path, body);
  chmodSync(path, 0o755);
  if (run('gio', ['set', path, 'metadata::trusted', 'true']).status !== 0) {
    run('gio', ['set', '-t', 'string', path, 'metadata::trusted', 'true']);
  }
  return path;
}

function writeMacApp(desktop) {
  const app = join(desktop, 'ARVE.app');
  const macos = join(app, 'Contents', 'MacOS');
  const resources = join(app, 'Contents', 'Resources');
  mkdirSync(macos, {recursive: true});
  mkdirSync(resources, {recursive: true});
  const launcher = join(macos, 'ARVE');
  writeFileSync(launcher, [
    '#!/bin/bash',
    `cd ${JSON.stringify(repo)} || exit 1`,
    `NODE=${JSON.stringify(process.execPath)}`,
    'if [ ! -x "$NODE" ]; then NODE="$(command -v node)"; fi',
    `exec "$NODE" ${JSON.stringify(join(repo, 'pipeline', 'open-editor.mjs'))}`,
    '',
  ].join('\n'));
  chmodSync(launcher, 0o755);
  writeFileSync(join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>ARVE</string>
  <key>CFBundleDisplayName</key><string>ARVE</string>
  <key>CFBundleIdentifier</key><string>net.transformaiton.arve.shortcut</string>
  <key>CFBundleVersion</key><string>0.1.2</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>ARVE</string>
  <key>CFBundleIconFile</key><string>ARVE</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
</dict>
</plist>
`);
  writeMacIcon(resources);
  return app;
}

function writeMacIcon(resources) {
  const iconset = join(resources, 'ARVE.iconset');
  mkdirSync(iconset, {recursive: true});
  const sizes = [
    ['icon-16.png', 'icon_16x16.png'],
    ['icon-32.png', 'icon_32x32.png'],
    ['icon-32.png', 'icon_16x16@2x.png'],
    ['icon-64.png', 'icon_32x32@2x.png'],
    ['icon-128.png', 'icon_128x128.png'],
    ['icon-256.png', 'icon_128x128@2x.png'],
    ['icon-256.png', 'icon_256x256.png'],
    ['icon-512.png', 'icon_256x256@2x.png'],
    ['icon-512.png', 'icon_512x512.png'],
  ];
  for (const [from, to] of sizes) {
    const src = join(repo, 'arve', 'branding', from);
    if (existsSync(src)) run('cp', [src, join(iconset, to)]);
  }
  const icns = join(resources, 'ARVE.icns');
  if (run('iconutil', ['-c', 'icns', iconset, '-o', icns]).status !== 0) {
    const png = iconFile();
    if (existsSync(png)) run('cp', [png, join(resources, 'ARVE.png')]);
  }
}

function writeWindowsShortcut(desktop) {
  rememberNode();
  const script = join(repo, 'scripts', 'windows-shortcut.ps1');
  const launcher = join(repo, 'scripts', 'open-arve.vbs');
  const icon = iconFile();
  if (!existsSync(icon)) throw Error(`ARVE icon is missing: ${icon}`);
  if (!existsSync(launcher)) throw Error(`ARVE launcher is missing: ${launcher}`);
  const result = run('powershell.exe', [
    '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-Repo', repo, '-Desktop', desktop, '-Icon', icon, '-Launcher', launcher,
  ]);
  if (result.status !== 0) throw Error((result.stderr || result.stdout || 'Could not create the Windows desktop shortcut.').trim());
  return (result.stdout || '').trim() || shortcutPath(desktop);
}

/** Create or refresh the desktop shortcut. Returns {path, desktop}. */
export function createDesktopShortcut({desktop = desktopDir()} = {}) {
  mkdirSync(desktop, {recursive: true});
  rememberNode();
  let path;
  if (WIN) path = writeWindowsShortcut(desktop);
  else if (MAC) path = writeMacApp(desktop);
  else path = writeLinuxShortcut(desktop);
  if (!existsSync(path)) throw Error(`The desktop shortcut was not created at ${path}`);
  if (WIN) {
    for (const extra of [join(homedir(), 'Desktop'), join(homedir(), 'OneDrive', 'Desktop')]) {
      if (extra !== desktop && existsSync(extra)) writeWindowsShortcut(extra);
    }
  }
  return {path, desktop};
}

export function shortcutMessage(result = createDesktopShortcut()) {
  return `The ARVE shortcut is on your desktop. Double-click it to open ARVE.`;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    const result = createDesktopShortcut();
    console.log(`✓ desktop shortcut: ${result.path}`);
    console.log(shortcutMessage(result));
  } catch (error) {
    console.error('Could not create the desktop shortcut: ' + error.message);
    process.exitCode = 1;
  }
}
