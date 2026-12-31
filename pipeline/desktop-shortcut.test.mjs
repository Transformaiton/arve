import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, existsSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDesktopShortcut, desktopDir, shortcutPath} from './desktop-shortcut.mjs';
import {root} from './tools.mjs';

test('npm install creates the desktop shortcut, so the first update from main can too', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.postinstall, 'node pipeline/desktop-shortcut.mjs');
  assert.equal(pkg.version, '0.1.2');
});

test('Windows shortcut uses the real Desktop, ARVE.lnk, the ARVE icon, and a hidden launcher', () => {
  const ps1 = readFileSync(join(root, 'scripts', 'windows-shortcut.ps1'), 'utf8');
  const vbs = readFileSync(join(root, 'scripts', 'open-arve.vbs'), 'utf8');
  const shortcut = readFileSync(join(root, 'pipeline', 'desktop-shortcut.mjs'), 'utf8');
  assert.match(shortcut, /GetFolderPath\('Desktop'\)/);
  assert.match(ps1, /ARVE\.lnk/);
  assert.match(ps1, /IconLocation/);
  assert.match(ps1, /wscript\.exe/);
  assert.match(vbs, /electron\.exe/);
  assert.match(vbs, /open-editor\.mjs/);
  assert.match(vbs, /Replace\(Replace\(node, vbCr, ""\), vbLf, ""\)/);
  assert.match(vbs, /Not fso\.FileExists\(node\)/);
  assert.match(shortcut, /writeFileSync\(join\(cache, 'node-path\.txt'\), process\.execPath\)/);
  assert.equal(existsSync(join(root, 'arve', 'branding', 'icon.ico')), true);
});

test('desktopDir honours ARVE_DESKTOP_DIR', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arve-desk-'));
  assert.equal(desktopDir({env: {ARVE_DESKTOP_DIR: dir}}), dir);
});

test('creating the shortcut writes a launcher named ARVE that does not hard-code a port', {skip: process.platform === 'win32'}, () => {
  const desktop = mkdtempSync(join(tmpdir(), 'arve-desk-'));
  const result = createDesktopShortcut({desktop});
  assert.equal(result.path, shortcutPath(desktop));
  assert.equal(existsSync(result.path), true);
  if (process.platform === 'darwin') {
    const launcher = readFileSync(join(result.path, 'Contents', 'MacOS', 'ARVE'), 'utf8');
    assert.match(launcher, /open-editor\.mjs/);
    assert.doesNotMatch(launcher, /4600/);
    assert.equal(statSync(join(result.path, 'Contents', 'MacOS', 'ARVE')).mode & 0o111, 0o111);
  } else {
    const body = readFileSync(result.path, 'utf8');
    assert.match(body, /^Name=ARVE$/m);
    assert.match(body, /open-editor\.mjs/);
    assert.match(body, /arve\/branding\/icon/);
    assert.doesNotMatch(body, /4600/);
    assert.match(body, new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(statSync(result.path).mode & 0o111, 0o111);
  }
});
