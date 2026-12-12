#!/usr/bin/env node
// Cut Royal's joined takes into themed reels and render each with the footage pipeline.
//   CONTENTSKILLS_EFFECTS_PYTHON=python3 CHROME_PATH=/usr/bin/google-chrome node arve/scripts/build-royal-reels.mjs
// Master and transcript are prepared first (see the paths below). Projects stay in projects/ (gitignored).
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';

const MASTER = '/tmp/royal-work/master.mp4';
const WORDS = '/tmp/royal-work/words.json';
const work = '/tmp/royal-work/cuts';
mkdirSync(work, {recursive: true});

const fx = (name, at, seconds, extra = {}) => {
  const {amount, where, ...props} = extra;
  return {name, at: +at.toFixed(2), seconds: +seconds.toFixed(2), where: where ?? 'all', amount: amount ?? 1, ...(Object.keys(props).length ? {props} : {})};
};

const reels = [
  {
    project: 'arve-futuristic',
    out: 'gallery/reels/arve-edited-this-video.mp4',
    start: 0, end: 46.94,
    title: 'Advertise Robot effects, futuristic',
    theme: 'futuristic', captions: 'hud-box',
    effects: (d) => [
      fx('text_behind_slice', 0.2, 3.6, {text: 'ADVERTISE|ROBOT', color: '#071018'}),
      fx('light_neon', 6.5, 4.2),
      fx('ai_prompt', 11.6, 3.5, {text: 'Edit this video for me', label: 'To ARVE', suggest: ''}),
      fx('text_behind_slice', 16.5, 3.6, {text: 'TOO BIG|FOR THE FRAME', color: '#041820'}),
      fx('zoom_blur', 21.0, 2.6, {amount: 0.85}),
      fx('cop_lights', 28.9, 3.4),
      fx('color_grade', 38.0, 4.4, {grade: 'cool', style: 'fade', dur: 0.45}),
      fx('light_neon', 43.2, Math.max(1.2, d - 43.4)),
    ],
  },
  {
    project: 'arve-editorial',
    out: 'gallery/reels/arve-edited-this-video-editorial.mp4',
    start: 47.44, end: 77.66,
    title: 'On screen, editorial',
    theme: 'editorial', captions: 'column',
    look: {name: 'editorial_grade', amount: 0.7},
    effects: () => [
      fx('text_behind_slice', 2.1, 3.8, {text: 'ON|SCREEN', color: '#2a1420'}),
      fx('moody_grade', 8.4, 3.2, {wipe: true}),
      fx('light_sweep', 14.2, 1.4),
      fx('moody_cover', 20.4, 4.2, {tone: 'cool', face: [0.5, 0.43]}),
      fx('soft_push', 25.6, 4.2, {face: [0.5, 0.43]}),
    ],
  },
  {
    project: 'arve-gta6',
    out: 'gallery/reels/arve-gta6.mp4',
    footageOut: 'examples/talking-head/footage.mp4',
    start: 10.68, end: 46.94,
    title: 'Chat takeover, in and out of GTA6',
    theme: 'gta6', captions: 'panel-pop',
    effects: () => [
      fx('gta6_poster', 0.05, 3.3, {text: 'CHAT|TAKEOVER', label: 'ARVE'}),
      fx('sunset_grade', 3.6, 6.5),
      fx('text_behind_slice', 12.2, 3.6, {text: 'FRAME|ESCAPE', color: '#1a1208'}),
      fx('zoom_blur', 18.4, 2.4),
      fx('cel_shade', 22.6, 5.5),
      fx('cop_lights', 30.2, 3.6),
    ],
  },
  {
    project: 'arve-modern',
    out: 'gallery/reels/arve-edited-this-video-modern.mp4',
    start: 78.26, end: 123.7,
    title: 'Meet the editor, modern',
    theme: 'modern', captions: 'ink-tab',
    effects: (d) => [
      fx('text_behind_slice', 0.3, 3.8, {text: 'FORGET|THE OLD CUT', color: '#14120e'}),
      fx('zoom_blur', 5.2, 3.2),
      fx('punch_zoom', 12.4, 2.8),
      fx('light_spotlight', 18.6, 3.2),
      fx('slot_reveal', 26.8, 3.4),
      fx('gta6_poster', 38.8, 3.6, {text: 'SIMPLE|FAST', label: 'ARVE'}),
      fx('color_grade', 43.2, Math.max(1.4, d - 43.4), {grade: 'pop', style: 'fade', dur: 0.4}),
    ],
  },
  {
    project: 'arve-howto',
    out: 'gallery/reels/arve-howto.mp4',
    start: 52.32, end: 95.68,
    title: 'Paper cutout to the checklist',
    theme: 'modern', captions: 'coal-tab',
    effects: () => [
      fx('edit_preview', 0.35, 5.2, {text: 'Editing with ARVE…', speed: 2.4}),
      fx('color_grade', 6.4, 4.2, {grade: 'warm', style: 'fade', dur: 0.4}),
      fx('text_behind_slice', 12.8, 3.6, {text: 'SIMPLE|IDEA', color: '#161410'}),
      fx('zoom_blur', 20.4, 2.6),
      fx('ai_prompt', 27.2, 3.6, {text: 'Here is everything we covered', label: 'To ARVE', suggest: ''}),
      fx('slot_reveal', 34.6, 3.4),
      fx('punch_zoom', 39.2, 2.8),
    ],
  },
  {
    project: 'arve-showcase',
    out: 'gallery/reels/arve-effects-showcase.mp4',
    start: 0, end: 72.8,
    title: 'Advertise Robot effects showcase',
    theme: 'modern', captions: 'ink-tab',
    effects: () => [
      fx('text_behind_slice', 0.15, 3.6, {text: '30 EFFECTS|BUILT IN', color: '#10141c'}),
      fx('light_neon', 5.0, 4.3),
      fx('ai_prompt', 10.7, 3.4, {text: 'Edit this video for me', label: 'To ARVE', suggest: ''}),
      fx('text_behind_slice', 14.5, 4.0, {text: 'TOO BIG|FOR THE FRAME', color: '#10141c'}),
      fx('zoom_blur', 21.0, 2.5),
      fx('slot_reveal', 25.1, 3.5),
      fx('punch_zoom', 32.0, 2.3),
      fx('zoom_blur', 35.3, 2.1),
      fx('color_grade', 38.1, 4.2, {grade: 'warm', style: 'fade', dur: 0.45}),
      fx('light_golden_hour', 42.9, 3.8),
      fx('exposure', 47.5, 3.6),
      fx('color_grade', 52.4, 3.6, {grade: 'pop', style: 'fade', dur: 0.35}),
      fx('zoom_blur', 57.6, 2.2),
      fx('gta6_poster', 61.0, 3.4, {text: 'THE AI|EXPERT', label: 'ARVE'}),
      fx('light_spotlight', 66.1, 2.5),
      fx('zoom_blur', 69.5, 3.0),
    ],
  },
];

const run = (cmd, args, what) => {
  const result = spawnSync(cmd, args, {windowsHide: true, stdio: 'inherit', cwd: root, env: process.env});
  if (result.status !== 0) throw Error(what + ' failed');
};

const probe = file => {
  const out = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {windowsHide: true, encoding: 'utf8'});
  return Number(out.stdout.trim());
};

const sourceWords = JSON.parse(readFileSync(WORDS, 'utf8')).words;

function sliceWords(start, end, duration) {
  const words = sourceWords
    .filter(word => word.start >= start - 0.02 && word.start < end - 0.04)
    .map(word => ({text: word.text, start: +(word.start - start).toFixed(3), end: +(Math.min(word.end, end) - start).toFixed(3)}))
    .filter(word => word.end > word.start);
  return {source: 'Royal Dean, joined talking-head takes, this sentence-aligned segment', transcriber: 'faster-whisper small.en (local)', duration, words};
}

function storyboardOf(reel, duration) {
  const effects = reel.effects(duration).filter(effect => effect.at >= 0 && effect.at + 0.4 < duration).map(effect => ({
    ...effect,
    seconds: Math.min(effect.seconds, +(duration - effect.at - 0.05).toFixed(2)),
  }));
  return {
    title: reel.title,
    theme: reel.theme,
    captions: reel.captions,
    footage: {file: 'footage.mp4', duration, uncut: true, ...(reel.look ? {look: reel.look} : {})},
    zooms: [{start: 0.6, end: +(duration - 0.4).toFixed(2), scale: 1.06}],
    effects,
    overlays: [],
    transitions: [],
  };
}

const report = [];
for (const reel of reels) {
  const clip = join(work, reel.project + '.mp4');
  const wordsFile = join(work, reel.project + '.json');
  try {
    console.log(`\n==== cut ${reel.project} ${reel.start}–${reel.end} ====`);
    run('ffmpeg', ['-y', '-v', 'error', '-i', MASTER, '-ss', String(reel.start), '-to', String(reel.end), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', clip], 'cut');
    const duration = probe(clip);
    writeFileSync(wordsFile, JSON.stringify(sliceWords(reel.start, reel.end, duration), null, 1) + '\n');
    console.log(`==== footage ${reel.project} (${duration.toFixed(2)}s) ====`);
    run(process.execPath, ['pipeline/footage.mjs', reel.project, clip, wordsFile, '--theme', reel.theme, '--uncut'], 'footage');
    const faces = JSON.parse(readFileSync(join(root, 'projects', reel.project, 'faces.json'), 'utf8'));
    const board = storyboardOf(reel, faces.duration);
    writeFileSync(join(root, 'projects', reel.project, 'storyboard.json'), JSON.stringify(board, null, 2) + '\n');
    run(process.execPath, ['pipeline/check.mjs', reel.project], 'check');
    run(process.execPath, ['pipeline/approve.mjs', reel.project], 'approve');
    console.log(`==== make ${reel.project} ====`);
    const made = spawnSync(process.execPath, ['pipeline/make.mjs', reel.project, '--scale', '1', '--jobs', '2'], {windowsHide: true, stdio: 'inherit', cwd: root, env: process.env});
    const cut = join(root, 'projects', reel.project, 'out', 'cut.mp4');
    copyFileSync(cut, join(root, reel.out));
    if (reel.footageOut) copyFileSync(clip, join(root, reel.footageOut));
    report.push({project: reel.project, out: reel.out, seconds: probe(cut), qa: made.status === 0 ? 'PASS' : 'FAIL', code: made.status});
  } catch (error) {
    console.error(`FAILED ${reel.project}: ${error.message}`);
    report.push({project: reel.project, out: reel.out, qa: 'ERROR', error: error.message});
  }
  writeFileSync(join(work, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.at(-1)));
}
console.log('\nALL REELS\n' + JSON.stringify(report, null, 2));
