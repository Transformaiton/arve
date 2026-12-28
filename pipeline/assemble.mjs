#!/usr/bin/env node
// Many clips, one video.
//   node pipeline/assemble.mjs import <folder-or-files...> [--name "My shoot"]
//   node pipeline/assemble.mjs <project> --order clip-a,clip-b
//   node pipeline/assemble.mjs <project> --scan [--length keep|30m|5m|<seconds>] [--theme modern]
//   node pipeline/assemble.mjs <project> --script
//   node pipeline/assemble.mjs <project> --prepare [--theme modern]
// Import copies the clips into projects/<name>/clips/. The user sets the order, the finished length and the style.
// Scan merges the clips into one source, transcribes it, drops duplicates, bad parts, quiet stretches and bad camera
// shots, then writes script.json for review. Prepare applies the reviewed script, cuts that one source, and writes a
// storyboard. The first full make still waits for storyboard approval.
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {basename, extname, join, resolve} from 'node:path';
import {root} from './tools.mjs';
import {projectSlug, uniqueProject} from './import-video.mjs';
import {writeVisualPlan} from './assemble-plan.mjs';

export const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
export const LENGTHS = {keep: null, '30m': 1800, '5m': 300};
const jobs = new Map();

const run = (command, args, what) => {
  const result = spawnSync(command, args, {windowsHide: true, encoding: 'utf8', maxBuffer: 1 << 28});
  if (result.status !== 0) throw Error(`${what} failed.\n${(result.stderr || result.stdout || '').slice(-1500)}`);
  return result;
};

export function assembleJob(project) {
  return jobs.get(project) || null;
}

export function projectDir(project, rootDir = root) {
  return join(rootDir, 'projects', project);
}

export function readJson(file, fallback = null) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function writeJson(file, data) {
  mkdirSync(join(file, '..'), {recursive: true});
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

export function listClipFiles(folder) {
  const dir = resolve(folder);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw Error('That folder is not on this computer.');
  const found = [];
  const walk = (current, depth) => {
    for (const name of readdirSync(current).sort((a, b) => a.localeCompare(b, 'en', {numeric: true}))) {
      if (name.startsWith('.')) continue;
      const file = join(current, name);
      const stat = statSync(file);
      if (stat.isDirectory() && depth < 2) walk(file, depth + 1);
      else if (stat.isFile() && VIDEO.test(name)) found.push(file);
    }
  };
  walk(dir, 0);
  return found;
}

export function probeMedia(file) {
  const raw = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file], 'Reading the clip').stdout;
  const info = JSON.parse(raw);
  const video = (info.streams || []).find(stream => stream.codec_type === 'video') || {};
  return {
    duration: Number(info.format?.duration) || 0,
    width: Number(video.width) || 0,
    height: Number(video.height) || 0,
    audio: (info.streams || []).some(stream => stream.codec_type === 'audio'),
  };
}

export function parseLength(choice) {
  const raw = String(choice ?? '').trim().toLowerCase();
  if (!raw || raw === 'keep' || raw === 'original' || raw === 'full' || /keep (the )?(full |original )?length/.test(raw)) return {choice: 'keep', seconds: null};
  if (LENGTHS[raw] != null) return {choice: raw, seconds: LENGTHS[raw]};
  const clock = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(raw);
  if (clock) {
    const seconds = clock[3] != null ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : Number(clock[1]) * 60 + Number(clock[2]);
    return {choice: raw, seconds};
  }
  const match = /^(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)?$/.exec(raw);
  if (!match) throw Error('Type a length such as keep, 30 minutes, 5 minutes, 12m, 90s, or 1:30.');
  const amount = Number(match[1]), unit = match[2] || 's';
  const seconds = /h/.test(unit) ? amount * 3600 : /m/.test(unit) ? amount * 60 : amount;
  if (!(seconds > 0)) throw Error('The finished length needs to be longer than zero.');
  return {choice: raw, seconds};
}

export function lengthTarget(choice, sourceSeconds = 0) {
  const parsed = parseLength(choice);
  if (parsed.seconds == null) return null;
  return sourceSeconds > 0 ? Math.min(parsed.seconds, sourceSeconds) : parsed.seconds;
}

export function clipId(name, used) {
  let id = String(name || 'clip').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'clip';
  let next = id, n = 2;
  while (used.has(next)) next = `${id}-${n++}`;
  used.add(next);
  return next;
}

function saveState(project, patch, rootDir = root) {
  const dir = projectDir(project, rootDir);
  const current = readJson(join(dir, 'assemble.json'), {project, kind: 'assemble'});
  const next = {...current, ...patch, project, kind: 'assemble'};
  writeJson(join(dir, 'assemble.json'), next);
  writeJson(join(dir, 'import.json'), {project, title: next.title || project, state: next.state, error: next.error || null, kind: 'assemble'});
  jobs.set(project, next);
  return next;
}

export function readAssemble(project, rootDir = root) {
  return jobs.get(project) || readJson(join(projectDir(project, rootDir), 'assemble.json'));
}

export function readClips(project, rootDir = root) {
  return readJson(join(projectDir(project, rootDir), 'clips.json'), {clips: []});
}

function copyClip(source, dest) {
  mkdirSync(join(dest, '..'), {recursive: true});
  copyFileSync(source, dest);
}

/** Start a multi-clip project. `sources` is a list of file paths, already on this computer. */
export function beginAssemble(sources, title, {rootDir = root, theme = 'modern'} = {}) {
  const files = sources.map(file => resolve(file)).filter(file => existsSync(file) && VIDEO.test(file));
  if (!files.length && !title) throw Error('Pick a folder or at least one video.');
  const project = uniqueProject(projectSlug(title || basename(files[0])), rootDir);
  const dir = projectDir(project, rootDir);
  mkdirSync(join(dir, 'clips'), {recursive: true});
  const used = new Set();
  const clips = files.map((file, index) => {
    const id = clipId(basename(file), used);
    const stored = `${String(index + 1).padStart(2, '0')}-${id}${extname(file).toLowerCase() || '.mp4'}`;
    copyClip(file, join(dir, 'clips', stored));
    let media = {duration: 0, width: 0, height: 0, audio: true};
    try { media = probeMedia(join(dir, 'clips', stored)); } catch { /* duration is filled in later if ffprobe fails now */ }
    return {id, name: basename(file), file: `clips/${stored}`, order: index, duration: media.duration, width: media.width, height: media.height, audio: media.audio};
  });
  writeJson(join(dir, 'clips.json'), {clips, length: 'keep', theme});
  const state = saveState(project, {
    title: String(title || project).replace(/\.[^.]+$/, ''),
    state: 'ordering',
    theme,
    length: 'keep',
    clips: clips.length,
    duration: clips.reduce((sum, clip) => sum + (clip.duration || 0), 0),
    error: null,
  }, rootDir);
  return {...state, clips};
}

export function addAssembleClip(project, sourceFile, originalName, rootDir = root) {
  const dir = projectDir(project, rootDir);
  const data = readClips(project, rootDir);
  const used = new Set(data.clips.map(clip => clip.id));
  const id = clipId(originalName || basename(sourceFile), used);
  const stored = `${String(data.clips.length + 1).padStart(2, '0')}-${id}${extname(originalName || sourceFile).toLowerCase() || '.mp4'}`;
  mkdirSync(join(dir, 'clips'), {recursive: true});
  copyClip(sourceFile, join(dir, 'clips', stored));
  let media = {duration: 0};
  try { media = probeMedia(join(dir, 'clips', stored)); } catch { /* keep going */ }
  data.clips.push({id, name: originalName || basename(sourceFile), file: `clips/${stored}`, order: data.clips.length, duration: media.duration, width: media.width, height: media.height, audio: media.audio});
  writeJson(join(dir, 'clips.json'), data);
  return saveState(project, {clips: data.clips.length, duration: data.clips.reduce((sum, clip) => sum + (clip.duration || 0), 0), state: 'ordering'}, rootDir);
}

export function setClipOrder(project, order, rootDir = root) {
  const data = readClips(project, rootDir);
  const byId = new Map(data.clips.map(clip => [clip.id, clip]));
  const next = [];
  for (const id of order) {
    const clip = byId.get(id);
    if (!clip) throw Error(`No clip "${id}" in this project.`);
    next.push(clip);
    byId.delete(id);
  }
  for (const clip of byId.values()) next.push(clip);
  data.clips = next.map((clip, index) => ({...clip, order: index}));
  writeJson(join(projectDir(project, rootDir), 'clips.json'), data);
  return saveState(project, {state: 'ordering'}, rootDir);
}

export function setAssembleChoices(project, {length, theme} = {}, rootDir = root) {
  const data = readClips(project, rootDir);
  if (length != null) {
    const parsed = parseLength(length);
    lengthTarget(parsed.choice, data.clips.reduce((sum, clip) => sum + (clip.duration || 0), 0));
    data.length = parsed.choice;
  }
  if (theme) data.theme = theme;
  writeJson(join(projectDir(project, rootDir), 'clips.json'), data);
  return saveState(project, {length: data.length, theme: data.theme}, rootDir);
}

function normalizeClip(source, dest, hasAudio) {
  const args = ['-v', 'error', '-y', '-i', source];
  if (!hasAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
  args.push(
    '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
    '-shortest', '-movflags', '+faststart', dest,
  );
  if (!hasAudio) args.splice(args.indexOf('-shortest'), 0, '-map', '0:v:0', '-map', '1:a:0');
  run('ffmpeg', args, 'Preparing a clip');
}

/** Join the ordered clips into one source video. Editing happens on this file, not clip by clip. */
export function mergeClips(project, rootDir = root) {
  const dir = projectDir(project, rootDir);
  const data = readClips(project, rootDir);
  if (!data.clips.length) throw Error('This project has no clips.');
  const work = join(dir, '.merge');
  mkdirSync(work, {recursive: true});
  const parts = [];
  data.clips.forEach((clip, index) => {
    const source = join(dir, clip.file);
    const part = join(work, `${String(index).padStart(3, '0')}.mp4`);
    const media = probeMedia(source);
    clip.duration = media.duration;
    clip.audio = media.audio;
    normalizeClip(source, part, media.audio);
    parts.push(part);
  });
  const list = join(work, 'concat.txt');
  writeFileSync(list, parts.map(file => `file '${file.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const dest = join(dir, 'source.mp4');
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', dest], 'Merging the clips');
  writeJson(join(dir, 'clips.json'), data);
  const media = probeMedia(dest);
  saveState(project, {merged: true, duration: media.duration, state: 'merged'}, rootDir);
  return {file: dest, duration: media.duration, clips: data.clips};
}

const normWord = text => String(text || '').toLowerCase().replace(/[^a-z0-9']+/g, '');

/** Drop an earlier copy of a sentence that is said again later. The last take stays. */
export function duplicateWordDrops(words) {
  const drop = new Set();
  const sentences = [];
  let start = 0;
  words.forEach((word, index) => {
    if (/[.!?]$/.test(word.text) || index === words.length - 1) {
      sentences.push({start, end: index, key: words.slice(start, index + 1).map(item => normWord(item.text)).filter(Boolean).join(' ')});
      start = index + 1;
    }
  });
  const seen = new Map();
  for (let i = sentences.length - 1; i >= 0; i--) {
    const sentence = sentences[i];
    if (sentence.key.split(' ').length < 4) continue;
    if (seen.has(sentence.key)) {
      for (let w = sentence.start; w <= sentence.end; w++) drop.add(w);
    } else seen.set(sentence.key, i);
  }
  return drop;
}

export function cameraWordDrops(words, ranges) {
  const drop = new Set();
  words.forEach((word, index) => {
    if (ranges.some(range => word.start < range.end && word.end > range.start)) drop.add(index);
  });
  return drop;
}

export function wordsInRange(words, start, end) {
  return words.map((word, index) => ({word, index})).filter(({word}) => word.start < end && word.end > start);
}

/** Build the review script from the transcript and the cut plan. */
export function buildScript({words, plan, clips, ranges = [], target = null, length = 'keep'}) {
  const dropped = new Map();
  for (const item of plan?.allWords || []) if (item.dropped) dropped.set(item.n, item.dropped);
  const lines = [];
  const sourceWords = words || [];
  if (!sourceWords.length) {
    let at = 0;
    for (const clip of clips || []) {
      const start = at, end = at + (clip.duration || 0);
      const hit = ranges.find(range => start < range.end && end > range.start && Math.min(end, range.end) - Math.max(start, range.start) > (end - start) * 0.6);
      lines.push({
        id: `clip-${clip.id}`,
        start,
        end,
        text: clip.name,
        keep: !hit,
        reason: hit?.reason || null,
        clip: clip.name,
      });
      at += clip.duration || 0;
    }
  } else {
    let cursor = [];
    const flush = () => {
      if (!cursor.length) return;
      const first = cursor[0], last = cursor.at(-1);
      const reasons = [...new Set(cursor.map(item => dropped.get(item.index)).filter(Boolean))];
      lines.push({
        id: `l${lines.length + 1}`,
        start: first.word.start,
        end: last.word.end,
        text: cursor.map(item => item.word.text).join(' '),
        keep: reasons.length === 0,
        reason: reasons[0] || null,
        words: cursor.map(item => item.index),
      });
      cursor = [];
    };
    sourceWords.forEach((word, index) => {
      cursor.push({word, index});
      if (/[.!?]$/.test(word.text) || cursor.length >= 28) flush();
    });
    flush();
  }
  const kept = lines.filter(line => line.keep);
  let keptSeconds = kept.reduce((sum, line) => sum + Math.max(0, line.end - line.start), 0);
  if (target && keptSeconds > target + 0.4) {
    const ranked = kept.map((line, index) => ({line, index, score: lineScore(line, kept, index)})).sort((a, b) => a.score - b.score || b.index - a.index);
    for (const item of ranked) {
      if (keptSeconds <= target) break;
      if (kept.filter(line => line.keep).length <= 1) break;
      item.line.keep = false;
      item.line.reason = 'length';
      keptSeconds -= Math.max(0, item.line.end - item.line.start);
    }
  }
  const keptLines = lines.filter(line => line.keep);
  return {
    length,
    target,
    duration: {
      source: plan?.duration?.before ?? sourceWords.at(-1)?.end ?? keptSeconds,
      tight: plan?.duration?.after ?? keptLines.reduce((sum, line) => sum + Math.max(0, line.end - line.start), 0),
      kept: keptLines.reduce((sum, line) => sum + Math.max(0, line.end - line.start), 0),
    },
    lines,
    removed: [
      ...(plan?.removed || []),
      ...ranges.map(range => ({reason: range.reason, from: range.start, to: range.end, text: range.reason})),
    ],
  };
}

const STOP = new Set('a an the of to in on at by for from with as and or but so if than then that this these those it its i you we they he she my your our their is are was were be been am do does did have has had will would can could not no just really very um uh yeah okay ok so anyway like'.split(' '));
const POINT = /\b(step|first|second|third|because|means|never|always|save|saves|need|must|how|why|comment|follow)\b/i;

function contentWords(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(word => word && !STOP.has(word));
}

/** How much a line carries the point: unique content, numbers, steps, and how different it is from the other lines. */
export function lineScore(line, lines, index) {
  const words = contentWords(line.text);
  const others = lines.filter((_, i) => i !== index).flatMap(item => contentWords(item.text));
  const unique = words.filter(word => !others.includes(word)).length;
  const overlap = words.length ? words.filter(word => others.includes(word)).length / words.length : 1;
  let score = words.length * 1.4 + unique * 3 - overlap * 4;
  if (/\d/.test(line.text)) score += 10;
  if (POINT.test(line.text)) score += 6;
  if (/\?$/.test(line.text.trim())) score += 3;
  if (words.length < 3) score -= 6;
  if (/^(so|yeah|anyway|okay|ok|um|uh)\b/i.test(line.text.trim())) score -= 8;
  if (index === 0) score += 2;
  if (index === lines.length - 1) score += 2;
  return score;
}

export function dropListFromScript(script) {
  const drop = new Set();
  for (const line of script.lines || []) {
    if (line.keep) continue;
    for (const index of line.words || []) drop.add(index);
  }
  return [...drop].sort((a, b) => a - b);
}

function pythonBin(kind) {
  const tools = join(root, '.tools', process.platform === 'win32'
    ? (kind === 'effects' ? 'venv-effects/Scripts/python.exe' : 'venv-transcribe/Scripts/python.exe')
    : (kind === 'effects' ? 'venv-effects/bin/python' : 'venv-transcribe/bin/python'));
  return existsSync(tools) ? tools : 'python3';
}

function transcribeIfPossible(video, output) {
  const result = spawnSync(process.execPath, [join(root, 'pipeline/transcribe.mjs'), video, output], {windowsHide: true, encoding: 'utf8'});
  if (result.status === 0 && existsSync(output)) return true;
  writeJson(output, {source: basename(video), transcriber: 'none', duration: probeMedia(video).duration, words: [], error: (result.stderr || result.stdout || 'Transcribing is not available.').trim().split('\n').at(-1)});
  return false;
}

function scanCamera(video, output) {
  const model = join(root, 'library/models/yunet/face_detection_yunet_2026may.onnx');
  const result = spawnSync(pythonBin('effects'), [join(root, 'pipeline/assemble-scan.py'), video, output, model], {windowsHide: true, encoding: 'utf8'});
  if (result.status !== 0) {
    writeJson(output, {duration: probeMedia(video).duration, ranges: [], error: (result.stderr || '').slice(-400)});
  }
  return readJson(output, {ranges: []});
}

function planCut(project, source, wordsFile, extraDrop, rootDir = root) {
  const dir = join(projectDir(project, rootDir), 'edit');
  mkdirSync(dir, {recursive: true});
  const planFile = join(dir, '.plan.json');
  const args = [join(root, 'pipeline/cut.py'), source, wordsFile, planFile];
  if (extraDrop.length) args.push('--drop', extraDrop.join(','));
  const result = spawnSync(pythonBin('effects'), args, {windowsHide: true, encoding: 'utf8'});
  if (result.status !== 0) return {error: (result.stderr || result.stdout || 'Planning the cut failed.').trim(), plan: null};
  const plan = readJson(planFile);
  rmSync(planFile, {force: true});
  return {plan};
}

export function scanProject(project, {length, theme} = {}, rootDir = root) {
  if (length || theme) setAssembleChoices(project, {length, theme}, rootDir);
  const data = readClips(project, rootDir);
  saveState(project, {state: 'scanning', error: null, log: 'Merging the clips into one video…'}, rootDir);
  const merged = mergeClips(project, rootDir);
  saveState(project, {state: 'scanning', log: 'Scanning the picture and writing the script…'}, rootDir);
  const dir = projectDir(project, rootDir);
  const wordsFile = join(dir, 'raw-words.json');
  transcribeIfPossible(merged.file, wordsFile);
  const words = readJson(wordsFile, {words: []}).words || [];
  const camera = scanCamera(merged.file, join(dir, 'camera.json'));
  const extra = new Set([...duplicateWordDrops(words), ...cameraWordDrops(words, camera.ranges || [])]);
  let plan = null;
  if (words.length) {
    const planned = planCut(project, merged.file, wordsFile, [...extra], rootDir);
    plan = planned.plan;
    if (!plan) saveState(project, {log: planned.error}, rootDir);
  }
  const target = lengthTarget(data.length, merged.duration);
  const script = buildScript({words, plan, clips: data.clips, ranges: camera.ranges || [], target, length: data.length || 'keep'});
  writeJson(join(dir, 'script.json'), script);
  return saveState(project, {
    state: 'script',
    log: null,
    duration: merged.duration,
    tight: script.duration.kept,
    lines: script.lines.length,
    kept: script.lines.filter(line => line.keep).length,
  }, rootDir);
}

export function saveScript(project, lines, rootDir = root) {
  const file = join(projectDir(project, rootDir), 'script.json');
  const script = readJson(file);
  if (!script) throw Error('Scan the clips first.');
  const byId = new Map((lines || []).map(line => [line.id, line]));
  script.lines = script.lines.map(line => {
    const next = byId.get(line.id);
    if (!next) return line;
    return {...line, keep: next.keep !== false, text: next.text != null ? String(next.text) : line.text};
  });
  script.duration.kept = script.lines.filter(line => line.keep).reduce((sum, line) => sum + Math.max(0, line.end - line.start), 0);
  writeJson(file, script);
  return script;
}

function runNode(script, args) {
  const result = spawnSync(process.execPath, [join(root, 'pipeline', script), ...args], {windowsHide: true, encoding: 'utf8', cwd: root});
  if (result.status !== 0) throw Error((result.stderr || result.stdout || `${script} failed`).trim().split('\n').filter(Boolean).at(-1));
  return result.stdout;
}

function writeStarterStoryboard(project, theme, rootDir = root) {
  return writeVisualPlan(project, theme, rootDir);
}

function ensureFaces(project) {
  const dir = projectDir(project);
  const faces = join(dir, 'faces.json');
  if (existsSync(faces)) return;
  const duration = probeMedia(join(dir, 'footage.mp4')).duration;
  writeJson(faces, {duration, fps: 30, width: 1080, height: 1920, track: [], bounds: {x: 0.3, y: 0.2, w: 0.4, h: 0.4}, noFace: true});
}

/** Apply the reviewed script to the merged source, then write a storyboard. Does not approve or make the video. */
export function prepareProject(project, {theme} = {}, rootDir = root) {
  const dir = projectDir(project, rootDir);
  const data = readClips(project, rootDir);
  const script = readJson(join(dir, 'script.json'));
  if (!script) throw Error('Review the script first.');
  if (theme) setAssembleChoices(project, {theme}, rootDir);
  const chosen = theme || data.theme || 'modern';
  saveState(project, {state: 'preparing', error: null, theme: chosen, log: 'Cutting the reviewed script…'}, rootDir);
  if (!existsSync(join(dir, 'source.mp4'))) mergeClips(project, rootDir);
  const words = readJson(join(dir, 'raw-words.json'), {words: []}).words || [];
  mkdirSync(join(dir, 'edit'), {recursive: true});
  if (words.length) {
    const drop = dropListFromScript(script);
    const args = [project, join(dir, 'source.mp4'), join(dir, 'raw-words.json')];
    if (drop.length) args.push('--drop', drop.join(','));
    runNode('cut.mjs', args);
    runNode('footage.mjs', [project, join(dir, 'edit', 'clean.mp4'), join(dir, 'edit', 'words.json'), '--theme', chosen]);
  } else {
    const keep = (script.lines || []).filter(line => line.keep);
    if (keep.length && keep.length < (script.lines || []).length) {
      const parts = [];
      const work = join(dir, '.keep');
      mkdirSync(work, {recursive: true});
      keep.forEach((line, index) => {
        const part = join(work, `${String(index).padStart(3, '0')}.mp4`);
        run('ffmpeg', ['-v', 'error', '-y', '-ss', String(line.start), '-to', String(line.end), '-i', join(dir, 'source.mp4'), '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', part], 'Keeping a clip');
        parts.push(part);
      });
      const list = join(work, 'concat.txt');
      writeFileSync(list, parts.map(file => `file '${file.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
      run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', join(dir, 'edit', 'clean.mp4')], 'Joining the kept stretches');
    } else {
      copyFileSync(join(dir, 'source.mp4'), join(dir, 'edit', 'clean.mp4'));
    }
    writeJson(join(dir, 'edit', 'words.json'), {words: []});
    const duration = probeMedia(join(dir, 'edit', 'clean.mp4')).duration;
    writeJson(join(dir, 'edit', 'edl.json'), {
      source: 'assembled clips', output: 'clean.mp4', fps: 30,
      duration: {before: probeMedia(join(dir, 'source.mp4')).duration, after: duration},
      segments: [{in: 0, out: duration, at: 0, length: duration, text: ''}], cuts: [], trims: [],
    });
    try { runNode('footage.mjs', [project, join(dir, 'edit', 'clean.mp4'), join(dir, 'edit', 'words.json'), '--theme', chosen]); }
    catch {
      run('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, 'edit', 'clean.mp4'), '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30', '-c:v', 'libx264', '-crf', '17', '-c:a', 'aac', join(dir, 'footage.mp4')], 'Preparing the footage');
      ensureFaces(project);
      writeJson(join(dir, 'words.json'), {words: []});
    }
  }
  ensureFaces(project);
  writeStarterStoryboard(project, chosen, rootDir);
  return saveState(project, {state: 'storyboard', log: null, theme: chosen}, rootDir);
}

export function startScan(project, choices = {}) {
  const current = readAssemble(project);
  if (current?.state === 'scanning' || current?.state === 'preparing') return current;
  saveState(project, {state: 'scanning', error: null});
  setImmediate(() => {
    try { scanProject(project, choices); }
    catch (error) { saveState(project, {state: 'failed', error: error.message}); }
  });
  return readAssemble(project);
}

export function startPrepare(project, choices = {}) {
  const current = readAssemble(project);
  if (current?.state === 'preparing') return current;
  saveState(project, {state: 'preparing', error: null});
  setImmediate(() => {
    try { prepareProject(project, choices); }
    catch (error) { saveState(project, {state: 'failed', error: error.message}); }
  });
  return readAssemble(project);
}

function usage() {
  console.error('Usage: node pipeline/assemble.mjs import <folder-or-files...> [--name title]\n       node pipeline/assemble.mjs <project> --order id,id --scan --script --prepare [--length keep|30m|5m] [--theme modern]');
}

if (process.argv[1] && process.argv[1].endsWith('assemble.mjs')) {
  try {
    const argv = process.argv.slice(2);
    if (!argv.length) { usage(); process.exitCode = 1; }
    else if (argv[0] === 'import') {
      const nameFlag = argv.indexOf('--name');
      const title = nameFlag >= 0 ? argv[nameFlag + 1] : null;
      const inputs = argv.slice(1).filter((item, index, all) => item !== '--name' && all[index - 1] !== '--name' && !item.startsWith('--'));
      const files = inputs.flatMap(item => existsSync(item) && statSync(item).isDirectory() ? listClipFiles(item) : [item]);
      console.log(JSON.stringify(beginAssemble(files, title || basename(inputs[0] || 'clips'))));
    } else {
      const project = argv[0];
      if (!/^[a-z0-9-]+$/.test(project || '')) throw Error('Unknown project.');
      const length = argv.includes('--length') ? argv[argv.indexOf('--length') + 1] : undefined;
      const theme = argv.includes('--theme') ? argv[argv.indexOf('--theme') + 1] : undefined;
      if (argv.includes('--order')) setClipOrder(project, argv[argv.indexOf('--order') + 1].split(',').filter(Boolean));
      if (length || theme) setAssembleChoices(project, {length, theme});
      if (argv.includes('--scan')) console.log(JSON.stringify(scanProject(project, {length, theme})));
      else if (argv.includes('--prepare')) console.log(JSON.stringify(prepareProject(project, {theme})));
      else if (argv.includes('--script')) console.log(JSON.stringify(readJson(join(projectDir(project), 'script.json')), null, 2));
      else console.log(JSON.stringify(readAssemble(project), null, 2));
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
