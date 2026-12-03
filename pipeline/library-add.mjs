// Place a library piece on a storyboard at a time, from the review page.
// The dashboard used to make you copy a snippet. This writes the same entry.
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {root, libraryOf} from './check.mjs';
import {buildTimeline} from './timeline.js';
import {COMMON, themePath} from '../library/_shared/themes.js';

const round = n => Math.round(Number(n) * 1000) / 1000;
const THEME_RE = /^[a-z0-9-]+$/;
const ID_RE = /^[A-Za-z0-9_.-]+$/;
const CATEGORIES = new Set(['moments', 'effects', 'transitions', 'captions', 'voiceover', 'fonts', 'overlays', 'text', 'd3', 'three', 'lottie', 'hud']);
const SKIP_EFFECT_GROUPS = new Set(['Time', 'On footage']);

function readJson(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

function catalogFile(theme, category) {
  if (category === 'moments') return join(root, 'library', '_shared', 'signature', 'catalog.json');
  if (category === 'voiceover') return join(root, 'library', 'voiceover', 'catalog.json');
  return join(root, 'library', themePath(theme), category, 'catalog.json');
}

/** The catalog entry for this theme, or the shared one when the theme does not have its own. */
export function findCatalogItem(theme, category, id) {
  if (!THEME_RE.test(theme || '')) throw Error('Pick a look first.');
  if (!CATEGORIES.has(category)) throw Error('That library tab is not something the editor can place.');
  if (!ID_RE.test(id || '')) throw Error('That piece is not in the library.');
  const own = readJson(catalogFile(theme, category));
  const shared = category === 'moments' || category === 'voiceover' ? null : readJson(join(root, 'library', COMMON, category, 'catalog.json'));
  const items = [...(own?.items ?? []), ...(shared?.items ?? [])];
  const item = items.find(entry => entry.id === id);
  if (!item) throw Error(`"${id}" is not in the ${theme} ${category} library.`);
  if ((category === 'effects' || category === 'moments') && SKIP_EFFECT_GROUPS.has(item.group)) throw Error(`"${item.name}" is a demo, not an effect you can place.`);
  return item;
}

function lengthOf(storyboard) {
  if (storyboard.footage?.duration > 0) return storyboard.footage.duration;
  if (Array.isArray(storyboard.shots) && storyboard.shots.length) {
    try { return buildTimeline(storyboard).duration; } catch { return null; }
  }
  return null;
}

function shotAt(storyboard, at) {
  const timeline = buildTimeline(storyboard);
  const placed = timeline.shots.find(shot => at >= shot.start && at < shot.end - 1e-3) || timeline.shots.at(-1);
  if (!placed) throw Error('This video has no scene under the playhead.');
  const shot = storyboard.shots.find(item => item.id === placed.id);
  const candidate = shot?.candidates?.[placed.candidateIndex];
  if (!shot || !candidate) throw Error('That scene has no picture to attach this to.');
  return {shot, candidate};
}

function push(list, entry) {
  list.push(entry);
  return entry;
}

/**
 * Mutate `storyboard` in place.
 * `body` is `{op: 'theme', theme}` or `{op: 'add', theme, category, id, at}`.
 * Returns `{applied, summary, at, entry}`. `applied: false` leaves the file unchanged.
 */
export function applyLibraryAction(storyboard, body = {}) {
  if (!storyboard || typeof storyboard !== 'object') throw Error('This project has no storyboard.');
  if (body.op === 'theme') {
    const theme = body.theme;
    if (!THEME_RE.test(theme || '') || !existsSync(join(root, 'library', themePath(theme), 'theme.json'))) throw Error('That look is not in the library.');
    storyboard.theme = theme;
    return {applied: true, summary: `The whole video now uses the ${theme} look. Render this video to see it.`};
  }
  const at = Number(body.at);
  if (!Number.isFinite(at) || at < 0) throw Error('Park the playhead on the moment you want, then press Add.');
  const theme = body.theme || storyboard.theme || 'modern';
  const category = body.category;
  const item = findCatalogItem(theme, category, body.id);
  const duration = lengthOf(storyboard);
  if (duration != null && at >= duration) throw Error(`The playhead is past the end of the video (${round(duration)}s).`);
  const accent = theme !== (storyboard.theme || 'modern') ? {theme} : {};
  const clock = `${round(at).toFixed(2)}s`;
  const placed = name => ({applied: true, summary: `Added ${name} at ${clock}. It is on the timeline. The picture updates when this part is rendered.`, at: round(at)});

  if (category === 'fonts') {
    return {applied: false, summary: `${item.family || item.name} belongs to the ${theme} look. Press Use this look to switch the whole video.`};
  }
  if (category === 'voiceover') {
    if (!item.voice) throw Error('That voice has no id the editor can use.');
    storyboard.voice = {provider: 'kokoro', voice: item.voice, speed: /fast/i.test(item.id) ? 1.12 : 1};
    const extra = storyboard.footage ? ' A talking-head take keeps the voice that was recorded.' : ' The next render uses it.';
    return {applied: true, summary: `Voice set to ${item.name}.${extra}`, at: round(at)};
  }

  const footage = Boolean(storyboard.footage);
  if (category === 'moments' || category === 'effects') {
    const seconds = category === 'moments' ? 3 : 2;
    if (!libraryOf(accent.theme || storyboard.theme || 'modern').effects.has(item.id)) throw Error(`"${item.name}" is not an effect this look can render.`);
    const entry = {name: item.id, at: round(at), seconds, where: 'all', amount: 1, ...accent};
    if (footage) push(storyboard.effects ??= [], entry);
    else shotAt(storyboard, at).candidate.effect = {name: item.id, amount: 1, where: 'all', seconds, ...accent};
    return {...placed(item.name), entry};
  }
  if (category === 'transitions') {
    const t = at <= 0.04 ? 0.05 : at;
    if (duration != null && t >= duration) throw Error('Move the playhead in from the end before adding a transition.');
    const entry = {name: item.id, at: round(t), seconds: 0.5, ...accent};
    if (footage) push(storyboard.transitions ??= [], entry);
    else shotAt(storyboard, at).shot.transition = {name: item.id, seconds: 0.5, ...accent};
    return {...placed(item.name), entry, at: round(t)};
  }
  if (category === 'captions') {
    let end = at + 4;
    if (duration != null) end = Math.min(end, duration);
    if (!(end > at)) throw Error('Move the playhead earlier. A caption needs a little time on screen.');
    const entry = {start: round(at), end: round(end), style: item.id, ...accent};
    push(storyboard.captionTrack ??= [], entry);
    return {...placed(item.name), entry};
  }
  if (!item.piece) throw Error(`"${item.name}" has no piece to place.`);
  const entry = {piece: item.piece, start: round(at), end: round(at + 2.5), ...accent};
  if (footage) push(storyboard.overlays ??= [], entry);
  else shotAt(storyboard, at).candidate.visual = {piece: item.piece, ...(accent.theme ? {theme: accent.theme} : {})};
  return {...placed(item.name), entry};
}
