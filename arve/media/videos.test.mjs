import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {foldersToScan, importVideo, insideFolders, listVideos} from './videos.mjs';

test('a video in an extra folder is listed and a file outside it is refused', () => {
  const root = mkdtempSync(join(tmpdir(), 'arve-videos-'));
  const folder = join(root, 'VIDEOS');
  mkdirSync(folder);
  writeFileSync(join(folder, 'take.mp4'), 'not a real video');
  writeFileSync(join(folder, 'notes.txt'), 'no');
  const listed = listVideos([folder]);
  assert.ok(listed.videos.some(video => video.name === 'take.mp4'));
  assert.equal(listed.videos.some(video => video.name === 'notes.txt'), false);
  assert.equal(insideFolders(join(folder, 'take.mp4'), listed.folders), true);
  assert.equal(insideFolders(join(root, 'secret.mp4'), [folder]), false);
  assert.ok(foldersToScan([folder]).includes(folder));
});

test('import rejects a file that is not a video', () => {
  const root = mkdtempSync(join(tmpdir(), 'arve-import-'));
  const file = join(root, 'notes.txt');
  writeFileSync(file, 'no');
  assert.throws(() => importVideo(file), /video file/);
});
