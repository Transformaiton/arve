import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {
  beginAssemble, buildScript, cameraWordDrops, duplicateWordDrops, lengthTarget, lineScore, listClipFiles,
  mergeClips, parseLength, probeMedia, readClips, saveScript, scanProject, setClipOrder,
} from './assemble.mjs';

function makeClip(file, color, seconds = 1) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=320x568:d=${seconds}:r=30`, '-f', 'lavfi', '-i', `sine=f=440:d=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file], {encoding: 'utf8'});
  if (result.status !== 0) throw Error(result.stderr || 'ffmpeg failed');
}

test('a folder lists its videos in name order and ignores other files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arve-clips-'));
  writeFileSync(join(dir, 'b.mp4'), 'x');
  writeFileSync(join(dir, 'a.mov'), 'x');
  writeFileSync(join(dir, 'notes.txt'), 'x');
  mkdirSync(join(dir, 'nested'));
  writeFileSync(join(dir, 'nested', 'c.webm'), 'x');
  assert.deepEqual(listClipFiles(dir).map(file => file.split('/').pop()), ['a.mov', 'b.mp4', 'c.webm']);
});

test('length choices map to seconds, and keep means no target', () => {
  assert.equal(lengthTarget('keep', 4000), null);
  assert.equal(lengthTarget('30m', 4000), 1800);
  assert.equal(lengthTarget('5m', 4000), 300);
  assert.equal(lengthTarget('90', 4000), 90);
  assert.equal(parseLength('12 minutes').seconds, 720);
  assert.equal(parseLength('1:30').seconds, 90);
  assert.equal(parseLength('keep the original length').seconds, null);
});

test('repeated sentences drop the earlier take, and camera ranges drop overlapping words', () => {
  const words = [
    {text: 'Hello', start: 0, end: 0.3}, {text: 'there', start: 0.3, end: 0.6}, {text: 'friends', start: 0.6, end: 0.9}, {text: 'today.', start: 0.9, end: 1.2},
    {text: 'Hello', start: 2, end: 2.3}, {text: 'there', start: 2.3, end: 2.6}, {text: 'friends', start: 2.6, end: 2.9}, {text: 'today.', start: 2.9, end: 3.2},
    {text: 'Keep', start: 4, end: 4.3}, {text: 'this.', start: 4.3, end: 4.6},
  ];
  assert.deepEqual([...duplicateWordDrops(words)], [0, 1, 2, 3]);
  assert.deepEqual([...cameraWordDrops(words, [{start: 4, end: 4.5, reason: 'blur'}])], [8, 9]);
});

test('a shorter target keeps the lines that carry the point', () => {
  const said = [
    'Anyway yeah okay.',
    'The first step saves sixty minutes.',
    'Um so yeah.',
    'The second step drops repeated takes.',
    'Anyway yeah okay.',
  ];
  const words = said.map((text, i) => ({text, start: i * 10, end: i * 10 + 8}));
  const script = buildScript({words, plan: {duration: {before: 50, after: 50}, allWords: words.map((word, n) => ({...word, n, dropped: null}))}, clips: [], target: 18, length: '18s'});
  const kept = script.lines.filter(line => line.keep).map(line => line.text);
  assert.ok(kept.some(text => /sixty minutes/.test(text)));
  assert.ok(kept.some(text => /repeated takes/.test(text)));
  assert.ok(script.lines.some(line => line.reason === 'length' && /Anyway|Um so/.test(line.text)));
  assert.ok(lineScore({text: 'The first step saves sixty minutes.'}, said.map(text => ({text})), 1) > lineScore({text: 'Anyway yeah okay.'}, said.map(text => ({text})), 0));
});

test('clips merge into one source, and the order can be changed first', () => {
  const rootDir = mkdtempSync(join(tmpdir(), 'arve-assemble-'));
  mkdirSync(join(rootDir, 'projects'));
  const folder = join(rootDir, 'in');
  mkdirSync(folder);
  makeClip(join(folder, 'one.mp4'), 'red', 1);
  makeClip(join(folder, 'two.mp4'), 'blue', 1.2);
  const started = beginAssemble(listClipFiles(folder), 'Two takes', {rootDir});
  assert.equal(started.clips.length, 2);
  setClipOrder(started.project, [started.clips[1].id, started.clips[0].id], rootDir);
  assert.deepEqual(readClips(started.project, rootDir).clips.map(clip => clip.id), [started.clips[1].id, started.clips[0].id]);
  const merged = mergeClips(started.project, rootDir);
  assert.equal(existsSync(merged.file), true);
  const media = probeMedia(merged.file);
  assert.ok(media.duration > 2);
  assert.equal(media.width, 1080);
  assert.equal(media.height, 1920);
});

test('scan writes a review script the user can uncheck', () => {
  const rootDir = mkdtempSync(join(tmpdir(), 'arve-scan-'));
  mkdirSync(join(rootDir, 'projects'));
  const folder = join(rootDir, 'in');
  mkdirSync(folder);
  makeClip(join(folder, 'one.mp4'), 'green', 1);
  makeClip(join(folder, 'two.mp4'), 'white', 1);
  const started = beginAssemble(listClipFiles(folder), 'Scan me', {rootDir});
  const scanned = scanProject(started.project, {length: 'keep', theme: 'modern'}, rootDir);
  assert.equal(scanned.state, 'script');
  const script = JSON.parse(readFileSync(join(rootDir, 'projects', started.project, 'script.json'), 'utf8'));
  assert.ok(script.lines.length >= 1);
  script.lines[0].keep = false;
  const saved = saveScript(started.project, script.lines, rootDir);
  assert.equal(saved.lines[0].keep, false);
});
