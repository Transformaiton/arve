// Visual plan and footage storyboard for an assembled clip project.
// After the user confirms the tightened script, this writes plan.json and a storyboard of the same kind
// the footage path uses: mixed talk, big text, and picture beats, with zooms, timed to the cut words.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {root} from './tools.mjs';
import {setTheme} from './import-video.mjs';

const readJson = (file, fallback = null) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
};

function hasPiece(theme, piece) {
  const [category, name] = piece.split('/');
  return existsSync(join(root, 'library/themes', theme, category, 'pieces', `${name}.js`))
    || existsSync(join(root, 'library/_shared/common', category, 'pieces', `${name}.js`));
}

function pickPiece(theme, options) {
  return options.find(piece => hasPiece(theme, piece)) || options[0];
}

function keyword(text) {
  const words = String(text || '').replace(/[^A-Za-z0-9'\s]/g, ' ').split(/\s+/).filter(word => word.length > 3);
  return (words.sort((a, b) => b.length - a.length)[0] || 'NOW').toUpperCase().slice(0, 14);
}

function numberIn(text) {
  const match = String(text || '').match(/(\d+(?:\.\d+)?)\s*(%|percent|minutes?|seconds?|hours?|x)?/i);
  if (!match) return null;
  return {value: match[1] + (match[2] ? match[2].replace(/percent/i, '%') : ''), label: String(text).replace(match[0], '').trim().slice(0, 28) || 'FROM THE TALK'};
}

function listItems(text) {
  const parts = String(text || '').split(/,| and | then /i).map(part => part.trim()).filter(part => part.length > 2);
  const words = String(text || '').replace(/[^A-Za-z0-9'\s]/g, ' ').split(/\s+/).filter(word => word.length > 3);
  const items = (parts.length >= 2 ? parts : words).slice(0, 4);
  return (items.length ? items : ['POINT']).map(item => item.toUpperCase().slice(0, 18));
}

function phrases(words, duration) {
  if (!words.length) {
    const beats = [];
    for (let at = 0; at < duration; at += 2.4) beats.push({at, end: Math.min(duration, at + 2.4), said: 'On screen'});
    return beats;
  }
  const beats = [];
  let group = [];
  const flush = () => {
    if (!group.length) return;
    beats.push({at: group[0].start, end: group.at(-1).end, said: group.map(word => word.text).join(' ')});
    group = [];
  };
  for (const word of words) {
    group.push(word);
    const long = group.at(-1).end - group[0].start >= 2.2;
    if (/[.!?]$/.test(word.text) || group.length >= 12 || long) flush();
  }
  flush();
  return beats;
}

function assignKinds(beats) {
  const cycle = ['text', 'talk', 'chart', 'talk', 'diagram', 'text', 'ui', 'talk'];
  beats.forEach((beat, index) => {
    if (numberIn(beat.said)) beat.kind = 'chart';
    else if (/\b(step|first|second|third|then)\b/i.test(beat.said)) beat.kind = 'diagram';
    else beat.kind = cycle[index % cycle.length];
  });
  for (let i = 2; i < beats.length; i++) {
    if (beats[i].kind === beats[i - 1].kind && beats[i].kind === beats[i - 2].kind) beats[i].kind = beats[i].kind === 'talk' ? 'text' : 'talk';
  }
  if (beats.length >= 6) {
    const kinds = new Set(beats.map(beat => beat.kind));
    if (kinds.size < 3) {
      beats[1].kind = 'talk';
      beats[2].kind = 'text';
      beats[3].kind = 'chart';
    }
    const pictures = () => beats.filter(beat => ['ui', 'diagram', 'chart', 'object', 'demo'].includes(beat.kind)).length;
    for (let i = 0; i < beats.length && pictures() < Math.ceil(beats.length / 4); i++) {
      if (beats[i].kind === 'talk' || beats[i].kind === 'text') beats[i].kind = numberIn(beats[i].said) ? 'chart' : 'diagram';
    }
  }
  return beats;
}

function overlayFor(theme, beat, nextAt, duration) {
  const end = Math.min(duration, Math.max(beat.at + 1.4, Math.min(nextAt ?? duration, beat.at + 3.2)));
  const start = Math.max(0, beat.at);
  if (beat.kind === 'talk') return null;
  if (beat.kind === 'text') {
    const piece = pickPiece(theme, ['overlays/big-word', 'overlays/keyword-slam', 'text/keyword-slam', 'overlays/slot-word']);
    return {piece, start, end, props: {word: keyword(beat.said), y: 1240, size: 140, color: 'white'}};
  }
  const figure = numberIn(beat.said);
  if (beat.kind === 'chart' && figure) {
    const piece = pickPiece(theme, ['overlays/stat', 'overlays/stat-card', 'd3/big-number']);
    const props = piece === 'overlays/stat-card'
      ? {value: Number(figure.value) || 0, suffix: /%/.test(figure.value) ? '%' : '', label: figure.label, x: 140, y: 1180, w: 800}
      : {value: figure.value, label: figure.label.toUpperCase(), note: 'FROM THE TALK', y: 1240, size: 180};
    return {piece, start, end, props};
  }
  const piece = pickPiece(theme, ['overlays/list', 'overlays/stat-card', 'overlays/beat-bars']);
  if (piece === 'overlays/list') return {piece, start, end, props: {items: listItems(beat.said), x: 72, y: 1180, size: 64, numbered: true}};
  return {piece, start, end, props: {n: 3, width: 80}};
}

export function writeVisualPlan(project, theme, rootDir = root) {
  const dir = join(rootDir, 'projects', project);
  const wordsFile = readJson(join(dir, 'words.json'), {words: []});
  const words = Array.isArray(wordsFile) ? wordsFile : wordsFile.words ?? [];
  const faces = readJson(join(dir, 'faces.json'), {});
  const duration = faces.duration || words.at(-1)?.end || 0;
  const script = readJson(join(dir, 'script.json'), {lines: []});
  const beats = assignKinds(phrases(words, duration));
  const overlays = [];
  const zooms = [];
  const planBeats = beats.map((beat, index) => {
    const next = beats[index + 1]?.at ?? duration;
    const overlay = overlayFor(theme, beat, next, duration);
    if (overlay) overlays.push(overlay);
    if (beat.kind !== 'talk') zooms.push({start: beat.at, end: Math.min(duration, beat.at + 1.6), scale: 1.12, rampIn: 0.2, rampOut: 0.2});
    const picture = ['ui', 'diagram', 'chart', 'object', 'demo'].includes(beat.kind);
    return {
      at: Number(beat.at.toFixed(2)),
      said: beat.said,
      idea: beat.said,
      visual: beat.kind === 'talk' ? 'the speaker, no graphic' : beat.kind === 'text' ? `big type: ${keyword(beat.said)}` : `a picture of: ${beat.said}`,
      kind: beat.kind === 'chart' && !numberIn(beat.said) ? 'diagram' : beat.kind,
      ...(beat.kind === 'talk' ? {} : {piece: overlay?.piece}),
      ...(picture || beat.kind === 'text' ? {moments: [{at: Number(beat.at.toFixed(2)), what: overlay?.piece || 'graphic lands'}]} : {}),
    };
  });
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({beats: planBeats}, null, 2) + '\n');

  const kept = (script.lines || []).filter(line => line.keep);
  const sections = [];
  if (kept.length && words.length) {
    const span = duration / kept.length;
    kept.forEach((line, index) => {
      sections.push({
        id: `s${index + 1}`,
        title: (line.text || `Scene ${index + 1}`).slice(0, 48),
        start: Number((index * span).toFixed(2)),
        end: Number((index === kept.length - 1 ? duration : (index + 1) * span).toFixed(2)),
        job: index === 0 ? 'hook' : index === kept.length - 1 ? 'payoff' : 'beat',
      });
    });
  } else if (duration) {
    sections.push({id: 's1', title: script.lines?.[0]?.text || project, start: 0, end: duration, job: 'hook'});
  }

  const storyFile = join(dir, 'storyboard.json');
  const story = readJson(storyFile, {});
  story.title = readJson(join(dir, 'assemble.json'), {}).title || story.title || project;
  story.theme = theme || story.theme || 'modern';
  story.plan = 'plan.json';
  story.footage = {...story.footage, file: 'footage.mp4', duration};
  story.overlays = overlays;
  story.zooms = zooms;
  story.effects = story.effects || [];
  story.transitions = story.transitions || [];
  if (sections.length) story.sections = sections;
  writeFileSync(storyFile, JSON.stringify(story, null, 2) + '\n');
  setTheme(project, story.theme);
  return {plan: planBeats, overlays: overlays.length, sections: sections.length};
}
