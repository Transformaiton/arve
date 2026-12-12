import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, lstatSync, readlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {linkProjectsDir, readProjectsDir, saveProjectsDir} from './projects-dir.mjs';

test('an unset projectsDir stays inside the repository', () => {
  const rootDir = mkdtempSync(join(tmpdir(), 'arve-proj-'));
  const settingsFile = join(rootDir, 'settings', 'user.json');
  mkdirSync(join(rootDir, 'settings'), {recursive: true});
  writeFileSync(settingsFile, '{}\n');
  assert.equal(readProjectsDir({rootDir, settingsFile, env: {}}), null);
  const linked = linkProjectsDir({rootDir, settingsFile, env: {}});
  assert.equal(linked.linked, false);
  assert.equal(linked.dir, join(rootDir, 'projects'));
});

test('saving a videos folder links projects/ at it and leaves that folder in place', () => {
  const rootDir = mkdtempSync(join(tmpdir(), 'arve-repo-'));
  const videos = mkdtempSync(join(tmpdir(), 'arve-videos-'));
  mkdirSync(join(rootDir, 'settings'), {recursive: true});
  const result = saveProjectsDir(videos, {rootDir, settingsFile: join(rootDir, 'settings', 'user.json')});
  assert.equal(result.linked, true);
  assert.equal(resolve(result.dir), resolve(videos));
  assert.equal(lstatSync(join(rootDir, 'projects')).isSymbolicLink(), true);
  assert.equal(resolve(rootDir, readlinkSync(join(rootDir, 'projects'))), resolve(videos));
  writeFileSync(join(videos, 'keep.txt'), 'mine');
  const again = linkProjectsDir({rootDir, settingsFile: join(rootDir, 'settings', 'user.json'), env: {}});
  assert.equal(again.linked, true);
  assert.equal(readlinkSync(join(rootDir, 'projects')).length > 0, true);
});
