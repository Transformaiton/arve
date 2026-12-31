import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, existsSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDesktopShortcut, desktopDir, shortcutPath} from './desktop-shortcut.mjs';
import {root} from './tools.mjs';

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
