#!/usr/bin/env node
// Zero-dependency local server for the dashboard and the rough-draft player.
//   node dashboard/serve.mjs [port]      (default 4600)
// Serves only dashboard/, gallery/, library/, pipeline/, projects/ and style/ — never dotfiles or anything else.
// Small JSON endpoints: the draft player lists projects and saves the review of a candidate piece; the review page
// (/pipeline/review/) reads and writes a project's marks (projects/<name>/review.json) and asks for thumbnails of its video.
//   GET    /api/settings                                  the user's settings (settings/defaults.json + settings/user.json, merged)
//   GET    /api/projects                                  every project, for the lists
//   POST   /api/projects/<name>/shots/<id>/candidates/<n> {status} or {pick: true}
//   GET    /api/projects/<name>/review                    {project, marks, versions: [the videos in out/]}
//   POST   /api/projects/<name>/review/marks              {start, end, note, kind?, status?, section?, ref?, video?, shots?} -> the new mark
//   PATCH  /api/projects/<name>/review/marks/<id>         any of {note, kind, status, reply, start, end, section, ref, shots} -> the mark
//   POST   /api/projects/<name>/review/shots              {image: data URL, at: seconds} -> {path}: a screenshot saved in review-shots/
//   DELETE /api/projects/<name>/review/marks/<id>
//   POST   /api/projects/<name>/review/marks/<id>/apply   Claude applies just that note to its section and splices it in (npm run patch);
//                                                         several sections at once. GET …/review also returns {jobs, history}
//   POST   /api/projects/<name>/review/undo              {id}: undo one section change (npm run undo), in the background
//   POST   /api/projects/<name>/thumbnails                {file: "cut.mp4", times: [seconds]} -> small stills in projects/<name>/thumbnails/
// The storyboard page (/pipeline/storyboard/) is where the user signs off before the video is made:
//   GET    /api/projects/<name>/storyboard                {modified, approval, notes: open storyboard notes, make: the make run, video}
//   POST   /api/projects/<name>/approve                   record the user's approval (refused while storyboard notes are open)
//   POST   /api/projects/<name>/make                      {scale: 0.5|1} run `node pipeline/make.mjs` (needs the approval); log in out/make.log
// The review page's "Make a new version" button:
//   GET    /api/projects/<name>/apply                     {apply: the run, open: open video notes, prompt}
// Finishing a video (the review page's "Finish video"; status Final in My videos):
//   GET    /api/projects/<name>/final                     {final: {file, finished, qa} | null}
//   POST   /api/projects/<name>/final                     {file: "cut.mp4"|"cut-v<n>.mp4"} copy it to out/final.mp4 and record projects/<name>/final.json
//   DELETE /api/projects/<name>/final                     reopen: forget the final mark (out/final.mp4 is kept)
//   POST   /api/projects/<name>/apply                     run `claude -p` to apply the open notes and re-make; log in out/apply.log (501 + prompt without Claude Code)
// Everything that writes checks the request came from a page of this server, and project names are plain folder names.
import {createServer} from 'node:http';
import {execFile, spawn, spawnSync} from 'node:child_process';
import {createReadStream, statSync, readdirSync, existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, appendFileSync, copyFileSync, rmSync, watch} from 'node:fs';
import {dirname, extname, join, normalize, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {linkProjectsDir, projectsDir} from '../pipeline/projects-dir.mjs';
import {readReview, writeReview, addMark, updateMark, removeMark, saveShot} from '../pipeline/review-store.mjs';
import {busy, history, readJobs, setJob} from '../pipeline/segments.mjs';
import {onCurrentTimeline, trimRounds} from '../pipeline/trim.mjs';
import {readStoryboard, readProjectJson} from '../pipeline/check.mjs';
import {sectionsOf} from '../pipeline/sections.js';
import {approvalStatus, approve} from '../pipeline/approve.mjs'; // sign-off before a render
import {readSettingsSafe} from '../pipeline/settings.mjs';
import {browserBinary, themeFile, effectsPython} from '../pipeline/tools.mjs';
import {fillProjectFootage} from '../pipeline/fill-footage.mjs';
import {renderBusy} from '../pipeline/lock.mjs';
import {brandHtml} from '../arve/server/brand-html.mjs';      // ARVE: product shell injected into every page
import {handleArveApi} from '../arve/server/routes.mjs';      // ARVE: /api/arve/* (chat, settings, updates metadata)
import {narrateEditor, planEdit, spawnEditor} from '../arve/providers/edit.mjs';      // ARVE: the connected CLI, or a note the open agent applies
import {beginImport, deleteProject, importStatus, listFinished, looseVideos, prepareEdit, resumeIncompleteImports, setTheme} from '../pipeline/import-video.mjs';
import {publicEngines, readEngines} from '../arve/engines/user-keys.mjs';
import {enrichCliPath} from '../arve/providers/cli.mjs';
import {applyRuntimePath, bundledBinaries} from '../arve/runtime/binaries.mjs';
enrichCliPath();
applyRuntimePath();

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const allowed = ['dashboard', 'gallery', 'library', 'pipeline', 'projects', 'style', 'arve'];   // ARVE: logo, shell and credits assets
const statuses = ['draft', 'usable', 'rejected'];
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
const sendJson = (res, code, body) => res.writeHead(code, {'content-type': types['.json'], 'cache-control': 'no-store'}).end(JSON.stringify(body));

/** Only pages served by this server may change files (blocks requests from other sites). */
const foreign = req => { const origin = req.headers.origin; return Boolean(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin); };
/** Read a small JSON body, then call `use(data)`; whatever it throws is reported as a 400. */
function body(req, res, limit, use) {
  let text = '', over = false;
  req.on('data', chunk => { text += chunk; if (text.length > limit && !over) { over = true; sendJson(res, 413, {error: 'Request too large'}); req.destroy(); } });
  req.on('end', async () => { if (over) return; try { await use(text ? JSON.parse(text) : {}); } catch (error) { if (!res.headersSent) sendJson(res, 400, {error: error.message}); } });
}
/** The finished videos of a project the review page may show: out/cut.mp4 and its kept earlier versions out/cut-v<n>.mp4. */
const VIDEO = /^cut(-v\d+)?\.mp4$/;
function versions(project) {
  const dir = join(root, 'projects', project, 'out');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(n => VIDEO.test(n)).map(file => { const stat = statSync(join(dir, file)); return {file, size: stat.size, modified: Math.round(stat.mtimeMs)}; })
    .sort((a, b) => (a.file === 'cut.mp4' ? -1 : b.file === 'cut.mp4' ? 1 : b.file.localeCompare(a.file, 'en', {numeric: true})));
}
/** Small stills of a video at the given moments, made once with FFmpeg and kept in projects/<name>/thumbnails/ until the video changes. */
async function thumbnails(project, file, times) {
  const preview = file === 'footage.mp4' || file === 'source.mp4';
  if (!preview && !VIDEO.test(file || '')) throw Error('"file" must be cut.mp4 or cut-v<n>.mp4.');
  if (!Array.isArray(times) || times.length > 240 || times.some(t => typeof t !== 'number' || !(t >= 0 && t < 36000))) throw Error('"times" must be a list of up to 240 moments in seconds.');
  if (preview) fillProjectFootage(project);
  const video = preview ? join(root, 'projects', project, file) : join(root, 'projects', project, 'out', file);
  if (!existsSync(video)) throw Error(`No projects/${project}/${preview ? file : 'out/' + file} yet.`);
  const made = statSync(video).mtimeMs, dir = join(root, 'projects', project, 'thumbnails'), base = file.replace(/\.mp4$/, '');
  mkdirSync(dir, {recursive: true});
  const jobs = [...new Set(times.map(t => Math.round(t * 100)))].map(n => ({t: n / 100, name: `fill3-${base}-${String(n).padStart(6, '0')}.jpg`}));
  const one = job => new Promise(done => {
    const target = join(dir, job.name), result = error => done({t: job.t, url: error ? null : `/projects/${project}/thumbnails/${job.name}?v=${Math.round(made)}`});
    try { if (statSync(target).mtimeMs >= made) return result(); } catch {}
    const tmp = join(dir, `.${job.name}.${process.pid}.jpg`);          // dotfiles are never served, so a half-written still is never shown
    execFile('ffmpeg', ['-v', 'error', '-y', '-ss', String(job.t), '-i', video, '-frames:v', '1', '-vf', 'scale=360:640:force_original_aspect_ratio=increase,crop=360:640', '-q:v', '4', tmp], {timeout: 20000, windowsHide: true}, error => {
      if (error) return result(error);
      let py = 'python3';
      try { py = effectsPython(); } catch { /* system python if the effects env is missing */ }
      execFile(py, [join(root, 'pipeline', 'fill-frame.py'), 'cropjpg', tmp, tmp], {timeout: 15000, windowsHide: true}, () => {
        try { renameSync(tmp, target); result(); } catch (failed) { result(failed); }
      });
    });
  });
  const out = []; let next = 0;
  await Promise.all(Array.from({length: Math.min(4, jobs.length)}, async () => { while (next < jobs.length) { const job = jobs[next++]; out.push(await one(job)); } }));
  return out.sort((first, second) => first.t - second.t);
}

// ---------- the storyboard page: approval and making the video ----------
/** One make at a time per project, started from the storyboard page: {child, started, finished, code, scale, lines}. */
const makes = new Map();
const openNotes = project => readReview(root, project).marks.filter(m => m.stage === 'storyboard' && m.status !== 'done');
function makeState(project) {
  const m = makes.get(project), mem = m ? {running: !m.finished, started: m.started, finished: m.finished ?? null, code: m.code ?? null, scale: m.scale, qa: null, log: m.lines.slice(-60)} : null;
  // A make started from a terminal (or by Claude) is not in `makes`: pipeline/make.mjs records every full make in
  // out/make-status.json, so the page shows the latest one, wherever it was started.
  const out = join(root, 'projects', project, 'out'); let f = null;
  try { f = JSON.parse(readFileSync(join(out, 'make-status.json'), 'utf8')); } catch {}
  if (!f || (mem && f.started < mem.started - 2000)) return mem;
  if (f.running) { try { process.kill(f.pid, 0); } catch { f = {...f, running: false, finished: f.finished ?? Date.now(), code: 1}; } }      // it died without saying so
  let log = [];
  try { log = readFileSync(join(out, 'make.log'), 'utf8').split('\n').map(l => l.split('\r').filter(Boolean).at(-1)?.trimEnd()).filter(Boolean).slice(-60); } catch {}
  return {running: Boolean(f.running), started: f.started, finished: f.finished ?? null, code: f.running ? null : (f.code ?? null), scale: f.scale, qa: f.qa ?? null, log};
}
function emptyDraft() {
  return {whole: {items: []}, scenes: {}, words: {}};
}

function readEditDraft(project) {
  try { return {...emptyDraft(), ...JSON.parse(readFileSync(join(root, 'projects', project, 'edit-draft.json'), 'utf8'))}; }
  catch { return emptyDraft(); }
}

function renderPrompt(project) {
  const draft = readEditDraft(project);
  return `Render project ${project} with the editor draft the user already approved by pressing Render. `
    + `The draft is in projects/${project}/edit-draft.json and has been written into projects/${project}/storyboard.json. `
    + `Apply that style and every drafted caption, overlay, text, effect, and transition to the imported video. `
    + `A whole-video style means the entire video. A scene style or item means only that scene. `
    + `Then run \`npm run make ${project}\` and follow the quality-check skill until it passes. `
    + `Do not change anything the draft did not ask for. Draft: ${JSON.stringify(draft)}`;
}

function sceneSpan(story, sceneId) {
  const scene = (story.sections || []).find(item => item.id === sceneId);
  if (scene) return {start: Number(scene.start) || 0, end: Number(scene.end) || (Number(scene.start) || 0) + 1};
  const duration = Number(story.footage?.duration) || 1;
  return {start: 0, end: duration};
}

function pushDraftItem(story, item, start, end) {
  const theme = item.theme || story.theme;
  const piece = item.piece || '';
  const id = item.id || String(piece).split('/').pop();
  if (item.kind === 'captions') {
    story.captions = id;
    return;
  }
  if (item.kind === 'effects' || piece.startsWith('effects/')) {
    const seconds = Math.max(0.3, end - start);
    if ((story.effects || []).some(entry => entry.name === id && Number(entry.at) === Number(start))) return;
    story.effects = [...(story.effects || []), {name: id, at: start, seconds, where: 'all', amount: 1, theme}];
    return;
  }
  if (item.kind === 'transitions' || piece.startsWith('transitions/')) {
    if ((story.transitions || []).some(entry => entry.name === id && Number(entry.at) === Number(start))) return;
    story.transitions = [...(story.transitions || []), {name: id, at: start, seconds: Math.min(0.8, Math.max(0.3, end - start)), theme}];
    return;
  }
  if (!piece) return;
  const exists = (story.overlays || []).some(entry => entry.piece === piece && Number(entry.start) === Number(start) && Number(entry.end) === Number(end));
  if (exists) return;
  story.overlays = [...(story.overlays || []), {piece, theme, start, end, name: item.name || undefined, props: item.props || undefined}];
}

function applyEditDraft(project) {
  const draft = readEditDraft(project);
  const file = join(root, 'projects', project, 'storyboard.json');
  let story = JSON.parse(readFileSync(file, 'utf8'));
  const whole = draft.whole || {};
  if (whole.theme && /^[a-z0-9-]+$/.test(whole.theme)) {
    setTheme(project, whole.theme);
    story = JSON.parse(readFileSync(file, 'utf8'));
  }
  if (whole.captions && /^[a-z0-9-]+$/.test(whole.captions)) story.captions = whole.captions;
  const duration = Number(story.footage?.duration) || 1;
  for (const item of whole.items || []) pushDraftItem(story, item, 0, duration);
  story.sceneThemes = {...(story.sceneThemes || {})};
  for (const [sceneId, sceneDraft] of Object.entries(draft.scenes || {})) {
    const span = sceneSpan(story, sceneId);
    if (sceneDraft?.theme && /^[a-z0-9-]+$/.test(sceneDraft.theme)) {
      story.sceneThemes[sceneId] = sceneDraft.theme;
      story.sections = (story.sections || []).map(item => item.id === sceneId ? {...item, theme: sceneDraft.theme} : item);
      if (!whole.theme) story.theme = story.theme || sceneDraft.theme;
    }
    if (sceneDraft?.captions && /^[a-z0-9-]+$/.test(sceneDraft.captions)) {
      story.captionTrack = [...(story.captionTrack || []).filter(item => item.scene !== sceneId), {scene: sceneId, start: span.start, end: span.end, style: sceneDraft.captions}];
    }
    for (const item of sceneDraft?.items || []) pushDraftItem(story, item, span.start, span.end);
  }
  if (draft.words && typeof draft.words === 'object') {
    for (const rel of ['words.json', 'edit/words.json']) {
      const wordsFile = join(root, 'projects', project, rel);
      if (!existsSync(wordsFile)) continue;
      const data = JSON.parse(readFileSync(wordsFile, 'utf8'));
      const list = Array.isArray(data) ? data : data.words;
      if (!Array.isArray(list)) continue;
      for (const [index, text] of Object.entries(draft.words)) {
        const word = list[Number(index)];
        if (word && typeof text === 'string' && text.trim()) word.text = text.trim();
      }
      writeFileSync(wordsFile, JSON.stringify(data, null, 2) + '\n');
    }
  }
  story.styleChosen = Boolean(whole.theme || Object.keys(story.sceneThemes).length || story.styleChosen);
  writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
  return story;
}

function startMake(project, scale) {
  if (makes.get(project) && !makes.get(project).finished) throw Error('A make is already running for this project.');
  if (!approvalStatus(project).approved) throw Error('The storyboard is not approved yet.');
  const log = join(root, 'projects', project, 'out', 'make.log');
  mkdirSync(join(root, 'projects', project, 'out'), {recursive: true});
  writeFileSync(log, `# node pipeline/make.mjs ${project} --scale ${scale}   (${new Date().toISOString()}, from the storyboard page)\n`);
  const run = {started: Date.now(), scale, lines: []};
  const child = spawn(process.execPath, [join(root, 'pipeline/make.mjs'), project, '--scale', String(scale)], {cwd: root, env: enrichCliPath({...process.env}), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true});
  const take = chunk => {
    const text = String(chunk); appendFileSync(log, text);
    // progress bars rewrite one line with \r: keep only the latest state of such a line
    for (const part of text.split('\n')) { const line = part.split('\r').filter(Boolean).at(-1)?.trimEnd(); if (line) run.lines.push(line); }
    if (run.lines.length > 400) run.lines.splice(0, run.lines.length - 400);
  };
  child.stdout.on('data', take); child.stderr.on('data', take);
  child.on('close', code => { run.finished = Date.now(); run.code = code; });
  run.child = child; makes.set(project, run);
  return makeState(project);
}

// ---------- Trims from the review page (pipeline/trim.mjs, no re-make), logged to out/make.log ----------
// Trims queue per project: they can cut one scene, move on and cut another while the first runs. Each trim keeps the
// timeline it was marked on ("round"); they run one after another (each takes seconds) and pipeline/trim.mjs moves a
// later trim's times onto the timeline the earlier ones left (--round), so marking order never matters.
const trims = new Map();      // project -> [run]: every trim since the server started, oldest first
/** A note's times are on the timeline the page was loaded with ("round": trims before it); a trim since then moves them. */
const onTimeline = (project, mark, round) => { const rounds = trimRounds(project); Object.assign(mark, onCurrentTimeline({...mark, round: Number.isInteger(round) ? round : rounds.length}, rounds)); };
const trimRuns = project => trims.get(project) ?? [];
const trimActive = project => trimRuns(project).some(r => r.state === 'running' || r.state === 'queued');
function trimState(project) {
  const runs = trimRuns(project), t = runs.at(-1);
  if (!t) return null;
  const last = r => (r.lines ?? []).filter(l => !/^\s*drawing|Deprecation|trace-deprecation/.test(l)).at(-1) ?? '';
  return {running: trimActive(project), started: t.started, finished: t.finished ?? null, code: t.code ?? null, seconds: t.seconds, sections: t.sections, cut: t.cut, log: t.lines.slice(-40),
    runs: runs.slice(-30).map(r => ({id: r.id, state: r.state, cut: r.cut, round: r.round, sections: r.sections, code: r.code ?? null, finished: r.finished ?? null, last: last(r)}))};
}
// A trim belongs to the sections it cuts: only those show as busy; every other section can be noted, changed and patched
// meanwhile (pipeline/trim.mjs waits for sections mid-splice and keeps the footage and cut.mp4's record up to date).
function mergeProjects(names) {
  const files = names.map(name => {
    if (!/^[a-z0-9-]+$/.test(name)) throw Error('Unknown video.');
    const footage = join(root, 'projects', name, 'footage.mp4');
    const source = join(root, 'projects', name, 'source.mp4');
    const file = existsSync(footage) ? footage : source;
    if (!existsSync(file)) throw Error(`${name} is not ready to merge yet.`);
    return file;
  });
  const stamp = Date.now();
  const list = join(root, 'projects', `.merge-${stamp}.txt`);
  const out = join(root, 'projects', `.merge-${stamp}.mp4`);
  writeFileSync(list, files.map(file => `file '${file.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`).join('\n') + '\n');
  const run = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-c:a', 'aac', '-movflags', '+faststart', out], {windowsHide: true, encoding: 'utf8'});
  rmSync(list, {force: true});
  if (run.status !== 0 || !existsSync(out)) throw Error((run.stderr || 'Could not merge those videos.').trim().slice(0, 300));
  const job = beginImport(out, `merged-${stamp}.mp4`, 'modern', {consume: true});
  return job;
}
function snapshotTrim(project) {
  const dir = join(root, 'projects', project, 'edit', 'undo-last');
  mkdirSync(dir, {recursive: true});
  for (const rel of ['storyboard.json', 'words.json', 'faces.json', 'footage.mp4', 'edit/edl.json', 'edit/words.json', 'edit/clean.mp4', 'edit/trims.json', 'out/cut.mp4', 'review.json']) {
    const from = join(root, 'projects', project, rel);
    if (existsSync(from)) copyFileSync(from, join(dir, rel.replaceAll('/', '__')));
  }
}
function restoreTrimSnapshot(project) {
  const dir = join(root, 'projects', project, 'edit', 'undo-last');
  if (!existsSync(dir)) throw Error('Nothing to undo yet.');
  for (const rel of ['storyboard.json', 'words.json', 'faces.json', 'footage.mp4', 'edit/edl.json', 'edit/words.json', 'edit/clean.mp4', 'edit/trims.json', 'out/cut.mp4', 'review.json']) {
    const from = join(dir, rel.replaceAll('/', '__'));
    if (existsSync(from)) copyFileSync(from, join(root, 'projects', project, rel));
  }
  return {ok: true};
}
function startTrim(project, cut, round, id) {
  snapshotTrim(project);
  if ((makes.get(project) && !makes.get(project).finished) || makeState(project)?.running) throw Error('The whole video is being made again right now: wait for it to finish, then trim.');
  if (applies.get(project) && !applies.get(project).finished) throw Error('Claude is re-making the whole video with your notes right now: wait for it to finish, then trim.');
  const sb = readStoryboard(project), touched = sectionsOf(sb, {words: readProjectJson(project, 'words.json')?.words ?? []}).filter(s => cut.some(([a, b]) => Math.min(a, b) < s.end - 1e-3 && Math.max(a, b) > s.start + 1e-3)).map(s => s.id);
  const held = touched.find(sid => busy(project, sid) && readJobs(project)[sid]?.state !== 'trimming');      // another trim there is fine: it queues
  if (held) throw Error(`Section ${held} is being worked on right now: cut it when that finishes (other sections can be cut now).`);
  const spec = cut.map(([a, b]) => `${(+a).toFixed(3)}-${(+b).toFixed(3)}`).join(',');
  const run = {id: /^[\w-]{1,40}$/.test(id ?? '') ? id : `t${Date.now()}`, state: 'queued', cut, round, spec, started: Date.now(), seconds: cut.reduce((n, [a, b]) => n + Math.abs(b - a), 0), lines: [], sections: touched};
  trims.set(project, [...trimRuns(project), run].slice(-100));
  for (const sid of touched) setJob(project, sid, {state: 'trimming', note: `cut ${spec}`, step: 'waiting for the cut before it', pid: null, started: Date.now(), error: null, marks: []});
  if (!trimRuns(project).some(r => r.state === 'running')) launchTrim(project, run);
  return {...trimState(project), id: run.id, queued: run.state === 'queued'};
}
function launchTrim(project, run) {
  const out = join(root, 'projects', project, 'out'), log = join(out, 'make.log');
  mkdirSync(out, {recursive: true});
  writeFileSync(log, `# node pipeline/trim.mjs ${project} --cut ${run.spec}${Number.isInteger(run.round) ? ` --round ${run.round}` : ''}   (${new Date().toISOString()}, from the review page; no re-make)\n`);
  run.state = 'running'; run.started = Date.now();
  const child = spawn(process.execPath, [join(root, 'pipeline/trim.mjs'), project, '--cut', run.spec, ...(Number.isInteger(run.round) ? ['--round', String(run.round)] : [])], {cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true});
  for (const sid of run.sections) setJob(project, sid, {state: 'trimming', note: `cut ${run.spec}`, step: null, pid: child.pid, started: Date.now(), error: null, marks: []});
  const take = chunk => {
    const text = String(chunk); appendFileSync(log, text);
    for (const part of text.split('\n')) { const line = part.split('\r').filter(Boolean).at(-1)?.trimEnd(); if (line) run.lines.push(line); }
    if (run.lines.length > 400) run.lines.splice(0, run.lines.length - 400);
  };
  child.stdout.on('data', take); child.stderr.on('data', take);
  child.on('error', error => run.lines.push(`Could not start the trim: ${error.message}`));
  child.on('close', code => {
    run.finished = Date.now(); run.code = code; run.state = code === 0 ? 'done' : 'failed';
    const waiting = trimRuns(project).filter(r => r.state === 'queued');
    for (const sid of run.sections) if (!waiting.some(r => r.sections.includes(sid)))
      setJob(project, sid, {state: code === 0 ? 'done' : 'failed', pid: null, step: null, error: code === 0 ? null : (run.lines.at(-1) ?? 'The trim failed.')});
    console.log(`Trim ${run.spec} on ${project}: ${run.state}`);
    if (waiting.length) launchTrim(project, waiting[0]);      // the next one, on the timeline this one left
  });
  console.log(`\n\x1b[1mTrimming ${project}: ${run.spec}\x1b[0m  (log: projects/${project}/out/make.log)`);
}

// ARVE: a missing CLI or an API-key connection answers 501 with the prompt, instead of starting an edit.
function replyEditor(res, run) {
  try { return sendJson(res, 202, run()); }
  catch (error) {
    if (error.status === 501) return sendJson(res, 501, {error: error.message, prompt: error.prompt, needsCli: Boolean(error.needsCli)});
    return sendJson(res, 409, {error: error.message});
  }
}

// ---------- one note, one section: the connected CLI changes just that section and splices it into the video (npm run patch) ----------
// Several run at once, one per section; the review page and the dashboard show each section's state (out/jobs/).
const segmentPrompt = (project, mark, section) => `Apply my video note ${mark.id} on ${project}, and only that note. `
  + `It is on section "${section}" (${mark.start.toFixed(2)}–${mark.end.toFixed(2)} s): "${mark.note}". `
  + (mark.shots?.length ? `Open my screenshots first: ${mark.shots.map(x => `projects/${project}/${x}`).join(', ')}. ` : '')
  + `Run \`npm run review ${project}\` to see what is on screen there. `
  + `Change only this section's storyboard entries (an entry belongs to the section its "start" or "at" falls in). Other notes on other sections are being applied at the same time by other runs: never touch their entries, and re-read storyboard.json right before every edit. `
  + `Then run \`npm run patch ${project} ${section} -- --marks ${mark.id} --label "<a few words on what changed>"\`: it re-makes only this section and splices it into out/cut.mp4. Do not run npm run make. `
  + `Look at the result (\`npm run frames ${project} <seconds in the section> -- --sheet\`) and fix it if it is wrong. `
  + `Finish with \`npm run review ${project} -- --done ${mark.id} "<what you changed>"\`.`;
const segmentRuns = new Map();      // "<project>/<section>" -> run
function startSegmentApply(project, id) {
  const data = readReview(root, project), mark = data.marks.find(m => m.id === id);
  if (!mark) throw Error(`No note ${id}.`);
  if (mark.status === 'done') throw Error('That note is already done.');
  if (!readStoryboard(project).footage) throw Error('Per-section changes work on talking-head (footage) videos. Use "Make a new version".');
  if (applies.get(project) && !applies.get(project).finished) throw Error('Your AI is applying all the notes to this video right now.');
  const section = mark.section || `${mark.start}-${mark.end}`, key = `${project}/${section}`;
  if (busy(project, section) || (segmentRuns.get(key) && !segmentRuns.get(key).finished)) throw Error(`Section ${section} is already being worked on. Add the note and apply it when that finishes.`);
  const plan = planEdit(segmentPrompt(project, mark, section), project);
  if (plan.mode === 'queue') return {section, state: 'queued', queued: true, message: plan.message, file: plan.file};
  const launched = spawnEditor(segmentPrompt(project, mark, section));
  updateMark(data, id, {status: 'in-progress'}); writeReview(root, project, data);
  const log = join(root, 'projects', project, 'out', 'jobs', `${section}.log`);
  mkdirSync(dirname(log), {recursive: true});
  writeFileSync(log, `# ${launched.label} (apply note ${id} to section ${section})   (${new Date().toISOString()})\n`);
  const run = {started: Date.now(), lines: []}, tag = `\x1b[35m[${project} · ${section}]\x1b[0m`;
  const say = line => { run.lines.push(line); appendFileSync(log, line + '\n'); if (run.lines.length > 100) run.lines.shift(); setJob(project, section, {step: line.slice(0, 160)}); console.log(`${tag} ${line.length > 200 ? line.slice(0, 200) + '…' : line}`); };
  const {child} = launched;
  setJob(project, section, {state: 'editing', marks: [id], note: mark.note.slice(0, 200), pid: child.pid, started: Date.now(), error: null, step: null});
  narrateEditor(child, launched.format, say);
  child.stderr.on('data', chunk => say(String(chunk).trim()));
  child.on('error', error => say(`Could not start ${launched.label}: ${error.message}`));
  child.on('close', code => {
    run.finished = Date.now(); run.code = code;
    const job = readJobs(project)[section];
    if (code !== 0 || job?.state !== 'done') setJob(project, section, {state: code === 0 && job?.state === 'done' ? 'done' : 'failed', pid: null, error: code === 0 ? (job?.state === 'done' ? null : `${launched.label} finished without splicing the section in (no npm run patch).`) : `${launched.label} stopped (exit ${code}).`});
    console.log(`${tag} \x1b[1m${code === 0 ? 'finished' : `stopped (exit ${code})`}\x1b[0m after ${Math.round((run.finished - run.started) / 1000)} s`);
  });
  run.child = child; segmentRuns.set(key, run);
  return {section, state: 'editing'};
}
// Undo a section change (npm run undo), in the background; the section shows as busy meanwhile.
function startUndo(project, id) {
  const entry = history(project).find(e => e.id === id);
  if (!entry) throw Error(`No history entry ${id}.`);
  if (busy(project, entry.section)) throw Error(`Section ${entry.section} is being worked on right now.`);
  const child = spawn(process.execPath, [join(root, 'pipeline/undo.mjs'), project, id], {cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true});
  setJob(project, entry.section, {state: 'rendering', note: `undo: ${entry.label}`, pid: child.pid, started: Date.now(), error: null, marks: []});
  const log = join(root, 'projects', project, 'out', 'jobs', `${entry.section}.log`);
  writeFileSync(log, `# npm run undo ${project} ${id}\n`);
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => appendFileSync(log, chunk));
  return {section: entry.section, state: 'rendering'};
}

// ---------- "Make a new version": the connected CLI applies the open video notes and re-makes, started from the review page ----------
// ARVE: Claude Code, Codex CLI, or Grok CLI, from Settings. An API key answers 501.
const applies = new Map();
const applyPrompt = project => `Apply my open video notes for ${project} and make a new version of the video. `
  + `Run \`npm run review ${project}\` to list them. Before re-making, copy projects/${project}/out/cut.mp4 to the next free out/cut-v<n>.mp4 so I keep the current version. `
  + `Change only what the notes ask (no new storyboard approval is needed at this stage), then \`npm run make ${project}\` and follow the quality-check skill until it passes. `
  + `Finish by marking each note done: \`npm run review ${project} -- --done <id> "<what you changed>"\`.`;
const openVideoNotes = project => readReview(root, project).marks.filter(m => m.stage !== 'storyboard' && m.kind !== 'keep' && m.status !== 'done');
function applyState(project) {
  const a = applies.get(project);
  return a ? {running: !a.finished, started: a.started, finished: a.finished ?? null, code: a.code ?? null, steps: a.steps, log: a.lines.slice(-40)} : null;
}
function startApply(project) {
  if (applies.get(project) && !applies.get(project).finished) throw Error('Your AI is already working on this video.');
  if (makes.get(project) && !makes.get(project).finished) throw Error('A make is already running for this project.');
  if (!openVideoNotes(project).length) throw Error('There are no open notes to apply.');
  const plan = planEdit(applyPrompt(project), project);
  if (plan.mode === 'queue') return {queued: true, message: plan.message, file: plan.file};
  const launched = spawnEditor(applyPrompt(project));
  const log = join(root, 'projects', project, 'out', 'apply.log');
  mkdirSync(join(root, 'projects', project, 'out'), {recursive: true});
  writeFileSync(log, `# ${launched.label} (apply video notes)   (${new Date().toISOString()}, from the review page)\n`);
  const run = {started: Date.now(), lines: [], steps: 0};
  const tag = `\x1b[35m[${project}]\x1b[0m`;
  const say = line => {
    run.lines.push(line); appendFileSync(log, line + '\n'); if (run.lines.length > 300) run.lines.splice(0, run.lines.length - 300);
    if (line.startsWith('→')) run.steps++;
    console.log(`${tag} ${line.length > 220 ? line.slice(0, 220) + '…' : line}`);
  };
  console.log(`\n${tag} \x1b[1m${launched.label} is applying ${openVideoNotes(project).length} note(s) from the review page\x1b[0m  (log: projects/${project}/out/apply.log)`);
  const {child} = launched;
  narrateEditor(child, launched.format, say);
  child.stderr.on('data', chunk => say(String(chunk).trim()));
  child.on('error', error => say(`Could not start ${launched.label}: ${error.message}`));
  child.on('close', code => {
    run.finished = Date.now(); run.code = code;
    console.log(`${tag} \x1b[1m${code === 0 ? 'Done: new version ready' : `Stopped (exit ${code})`}\x1b[0m after ${Math.round((run.finished - run.started) / 60000)} min\n`);
  });
  run.child = child; applies.set(project, run);
  return applyState(project);
}

// ---------- finishing: the version they are happy with, frozen as out/final.mp4 so later re-makes never change it ----------
const finalFile = project => join(root, 'projects', project, 'final.json');
const finalOf = project => { try { return JSON.parse(readFileSync(finalFile(project), 'utf8')); } catch { return null; } };
function finish(project, file = 'cut.mp4') {
  if (!VIDEO.test(file)) throw Error('"file" must be cut.mp4 or cut-v<n>.mp4.');
  const out = join(root, 'projects', project, 'out'), source = join(out, file);
  if (!existsSync(source)) throw Error(`There is no ${file} to finish yet.`);
  if (renderBusy(project)) throw Error('This video is being made right now. Finish it when the make is done.');
  // The quality check counts only when it was run on these exact bytes: qa.json must be newer than the video it names.
  // An earlier version (cut-v<n>.mp4) has no check of its own, so it is recorded as "unchecked", never as a pass.
  let qa = 'unchecked';
  if (file === 'cut.mp4') {
    try {
      const report = join(out, 'qa.json');
      qa = statSync(report).mtimeMs >= statSync(source).mtimeMs ? JSON.parse(readFileSync(report, 'utf8')).status ?? 'unchecked' : 'stale';
    } catch {}
  }
  const before = statSync(source);
  copyFileSync(source, join(out, '.final.mp4.tmp'));
  const after = statSync(source);
  if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) { rmSync(join(out, '.final.mp4.tmp'), {force: true}); throw Error(`${file} changed while it was being copied. Try again.`); }
  renameSync(join(out, '.final.mp4.tmp'), join(out, 'final.mp4'));
  const record = {file, finished: new Date().toISOString(), qa, bytes: after.size};
  writeFileSync(finalFile(project), JSON.stringify(record, null, 2) + '\n');
  return record;
}

const seenLoose = new Set();
function watchLibrary() {
  const dir = projectsDir();
  try { mkdirSync(dir, {recursive: true}); } catch { /* the folder is created on import */ }
  const take = name => {
    if (!name || !/\.(mp4|mov|m4v|webm|mkv)$/i.test(name)) return;
    const file = join(dir, name);
    if (seenLoose.has(file) || !existsSync(file)) return;
    seenLoose.add(file);
    try { beginImport(file, name, 'modern', {consume: true}); } catch (error) { console.error('import dropped file:', error.message); }
  };
  try { watch(dir, {persistent: false}, (_event, name) => take(name)); } catch (error) { console.error('library watch:', error.message); }
}

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { reject(new Error('That video is too large (limit 500 MB).')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendStill(res, video, target, at) {
  const made = statSync(video).mtimeMs;
  mkdirSync(dirname(target), {recursive: true});
  const send = () => {
    res.writeHead(200, {'content-type': 'image/jpeg', 'cache-control': 'no-store'});
    createReadStream(target).pipe(res);
  };
  try { if (statSync(target).mtimeMs >= made) return send(); } catch { /* make it */ }
  const tmp = `${target}.${process.pid}.jpg`;
  const grab = seconds => execFile('ffmpeg', ['-v', 'error', '-y', '-ss', String(seconds), '-i', video, '-frames:v', '1', '-vf', 'scale=360:640:force_original_aspect_ratio=increase,crop=360:640', '-q:v', '4', tmp], {timeout: 20000, windowsHide: true}, error => {
    if (error && seconds > 0.2) return grab(0.2);
    if (error) { sendJson(res, 500, {error: 'Could not make a thumbnail.'}); return; }
    let py = 'python3';
    try { py = effectsPython(); } catch { /* system python if the effects env is missing */ }
    execFile(py, [join(root, 'pipeline', 'fill-frame.py'), 'cropjpg', tmp, tmp], {timeout: 15000, windowsHide: true}, () => {
      try { renameSync(tmp, target); send(); } catch { sendJson(res, 500, {error: 'Could not save the thumbnail.'}); }
    });
  });
  grab(Math.max(0, at));
}

let pieceRunning = 0;
const pieceWait = [];
function pieceThumbPath(theme, piece) {
  return join(root, '.cache', 'piece-thumbs', 'look7', theme, piece.replaceAll('/', '-') + '.png');
}

function pieceExists(theme, piece) {
  const [category, id] = piece.split('/');
  const local = join(root, 'library', 'themes', theme, category || '', 'pieces', `${id || ''}.js`);
  const shared = join(root, 'library', '_shared', 'common', category || '', 'pieces', `${id || ''}.js`);
  const signature = join(root, 'library', '_shared', 'signature', 'pieces', `${id || piece}.js`);
  return existsSync(themeFile(local)) || existsSync(shared) || existsSync(signature) || piece === 'overlays/source-clip';
}

function drawPieceThumb(theme, piece, port) {
  const target = pieceThumbPath(theme, piece);
  if (existsSync(target) && statSync(target).size > 1000) return Promise.resolve(target);
  return new Promise((ok, bad) => {
    const run = () => new Promise(done => {
      if (existsSync(target) && statSync(target).size > 1000) { ok(target); done(); return; }
      let bin;
      try { bin = browserBinary(); } catch {
        try { bin = '/usr/bin/google-chrome'; } catch { /* fall through */ }
        if (!existsSync(bin)) { bad(Error('The headless browser is not installed. Run:  npm run setup')); done(); return; }
      }
      mkdirSync(dirname(target), {recursive: true});
      const page = `http://127.0.0.1:${port}/library/_shared/stage.html?theme=${encodeURIComponent(theme)}&piece=${encodeURIComponent(piece)}&under=1&t=1.2`;
      const shot = target.replaceAll('\\', '/');
      const draw = (attempt) => {
        execFile(bin, ['--headless', '--disable-gpu', '--no-sandbox', `--screenshot=${shot}`, '--window-size=270,480', '--virtual-time-budget=8000', page], {timeout: 40000, windowsHide: true}, (error, stdout, stderr) => {
          if (existsSync(target) && statSync(target).size > 1000) { ok(target); done(); return; }
          if (attempt < 3) { draw(attempt + 1); return; }
          bad(Error(String(stderr || error?.message || 'Could not draw that preview.').trim().slice(0, 240)));
          done();
        });
      };
      draw(1);
    });
    const start = () => {
      pieceRunning++;
      run().finally(() => {
        pieceRunning--;
        const next = pieceWait.shift();
        if (next) next();
      });
    };
    if (pieceRunning < 1) start();
    else pieceWait.push(start);
  });
}

function sendPieceThumb(req, res, theme, piece) {
  if (!/^[a-z0-9-]+$/.test(theme) || !/^[a-z0-9/_-]+$/.test(piece)) return sendJson(res, 400, {error: 'Unknown piece.'});
  if (!pieceExists(theme, piece)) return sendJson(res, 404, {error: 'No such piece.'});
  drawPieceThumb(theme, piece, req.socket.localPort).then(target => {
    res.writeHead(200, {'content-type': 'image/png', 'cache-control': 'public, max-age=86400'});
    createReadStream(target).pipe(res);
  }).catch(error => sendJson(res, error.message.includes('not installed') ? 503 : 500, {error: error.message}));
}

const STYLE_GRADE = {
  modern: 'eq=contrast=1.28:saturation=0.78:gamma=0.92,colorbalance=rs=-0.05:bs=0.08',
  minimal: 'eq=contrast=0.72:saturation=0.22:brightness=0.1:gamma=1.12',
  gta6: 'eq=contrast=1.38:saturation=1.9:gamma=1.1,hue=h=16,colorbalance=rs=0.22:gs=-0.04:bs=-0.1',
  editorial: 'eq=contrast=1.06:saturation=0.38:gamma=1.14,colorbalance=rs=0.1:gs=0.05:bs=-0.08',
  glass: 'eq=contrast=1.08:saturation=1.18:brightness=0.1,colorbalance=rs=-0.08:bs=0.18',
  fashion: 'eq=contrast=1.34:saturation=0.62:gamma=0.9',
  futuristic: 'eq=contrast=1.32:saturation=1.45,hue=h=-24,colorbalance=bs=0.24:rs=-0.12',
  comic: 'eq=contrast=1.55:saturation=1.75',
  lifestyle: 'eq=contrast=0.94:saturation=1.08:brightness=0.08,colorbalance=gs=0.1:rs=0.05',
  historical: 'hue=s=0,eq=contrast=1.18:gamma=1.12',
  grunge: 'eq=contrast=1.45:saturation=0.38:brightness=-0.08',
  horror: 'eq=contrast=1.5:saturation=0.12:brightness=-0.18:gamma=0.82,vignette=PI/3.2,colorbalance=bs=0.1:rs=-0.06',
  'lines-of-light': 'eq=contrast=1.28:saturation=1.25,hue=h=28,colorbalance=bs=0.12:rs=0.1',
  psychedelic: 'eq=contrast=1.28:saturation=1.95,hue=h=48',
  chalkboard: 'eq=contrast=1.08:saturation=0.42,colorbalance=gs=0.16:rs=-0.1:bs=-0.06',
};

function hexColor(value, fallback) {
  return '0x' + String(value || fallback).replace('#', '');
}

function ffmpegFont(file) {
  return String(file).replaceAll('\\', '/').replaceAll(':', '\\:').replaceAll("'", "\\'");
}

function drawLabel(font, text, x, y, size, color) {
  const face = font ? `fontfile='${ffmpegFont(font)}':` : '';
  return `drawtext=${face}text='${text}':x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}`;
}

function styleLookFilters(theme, look, title, font) {
  const ink = hexColor(look.ink, '#f5f5f2');
  const accent = hexColor(look.accent, '#ff5a1f');
  const surface = hexColor(look.surface, '#111111');
  const label = String(title).replace(/[:\\']/g, '').slice(0, 16);
  const light = ['editorial', 'lifestyle', 'comic', 'gta6', 'grunge', 'historical', 'glass'].includes(theme);
  const grade = STYLE_GRADE[theme] || 'eq=contrast=1.08:saturation=1.05';
  if (theme === 'editorial') {
    return [
      grade,
      `drawbox=y=0:h=92:color=${surface}@0.94:t=fill`,
      `drawbox=y=90:h=4:color=${accent}:t=fill`,
      drawLabel(font, label, 18, 28, 36, ink),
      `drawbox=y=548:h=92:color=${surface}@0.94:t=fill`,
      drawLabel(font, 'MAGAZINE', 18, 572, 22, accent),
    ];
  }
  if (theme === 'minimal') {
    return [
      grade,
      `drawbox=x=28:y=36:w=72:h=3:color=${accent}:t=fill`,
      drawLabel(font, label, 28, 52, 28, 'white'),
      `drawbox=x=28:y=560:w=304:h=2:color=white@0.55:t=fill`,
    ];
  }
  if (theme === 'horror') {
    return [
      grade,
      'drawbox=y=0:h=78:color=black@0.55:t=fill',
      drawLabel(font, label.toUpperCase(), 18, 24, 40, accent),
      `drawbox=x=24:y=548:w=312:h=8:color=${accent}:t=fill`,
    ];
  }
  if (theme === 'gta6') {
    return [
      grade,
      `drawbox=y=0:h=80:color=${surface}@0.88:t=fill`,
      drawLabel(font, label, 16, 22, 38, ink),
      `drawbox=x=18:y=538:w=324:h=62:color=${accent}:t=fill`,
      drawLabel(font, 'SUNSET', 36, 552, 30, 'white'),
    ];
  }
  return [
    grade,
    `drawbox=y=0:h=78:color=${light ? surface : 'black'}@0.72:t=fill`,
    drawLabel(font, label, 18, 22, 34, light ? ink : 'white'),
    `drawbox=x=24:y=540:w=312:h=56:color=${accent}:t=fill`,
    drawLabel(font, label, 40, 552, 28, light ? ink : 'white'),
  ];
}

function styleFont(themeDir, family) {
  const dirs = [join(themeDir, 'fonts', 'files')];
  try {
    const parent = JSON.parse(readFileSync(join(themeDir, 'theme.json'), 'utf8')).extends;
    if (parent) dirs.push(join(root, 'library', 'themes', parent, 'fonts', 'files'));
  } catch { /* no parent */ }
  const needle = String(family || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const files = readdirSync(dir).filter(name => /\.(ttf|otf)$/i.test(name));
    const hit = files.find(name => name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(needle)) || files[0];
    if (hit) return join(dir, hit);
  }
  return null;
}

function effectClip(theme, id) {
  const dirs = [theme];
  try {
    const parent = JSON.parse(readFileSync(join(root, 'library', 'themes', theme, 'theme.json'), 'utf8')).extends;
    if (parent) dirs.push(parent);
  } catch { /* no parent */ }
  for (const name of dirs) {
    const folder = join(root, 'library', 'themes', name, 'effects');
    try {
      const item = JSON.parse(readFileSync(join(folder, 'catalog.json'), 'utf8')).items?.find(entry => entry.id === id);
      if (item?.src) {
        const file = resolve(folder, item.src);
        if (file.startsWith(root + sep) && existsSync(file)) return file;
      }
    } catch { /* no catalog */ }
    const local = join(folder, 'clips', `${id}.mp4`);
    if (existsSync(local)) return local;
  }
  for (const file of [
    join(root, 'library', '_shared', 'lighting', 'clips', `${id}.mp4`),
    join(root, 'library', '_shared', 'lighting', 'clips', `light_${id}.mp4`),
    join(root, 'library', 'themes', 'lifestyle', 'effects', 'clips', `${id}.mp4`),
  ]) if (existsSync(file)) return file;
  return null;
}

function sendEffectThumb(res, theme, id) {
  if (!/^[a-z0-9-]+$/.test(theme) || !/^[a-z0-9_-]+$/.test(id)) return sendJson(res, 400, {error: 'Unknown effect.'});
  const clip = effectClip(theme, id)
    || join(root, 'library', 'themes', theme, 'effects', 'clips', 'editorial_grade.mp4')
    || join(root, 'examples', 'talking-head', 'footage.mp4');
  if (!existsSync(clip)) return sendJson(res, 404, {error: 'No preview for that effect.'});
  const target = join(root, '.cache', 'effect-thumbs', `${theme}-${id}.jpg`);
  return sendStill(res, clip, target, 0.4);
}

function sendStyleThumb(req, res, theme, project) {
  if (!/^[a-z0-9-]+$/.test(theme)) return sendJson(res, 400, {error: 'Unknown style.'});
  const themeDir = join(root, 'library', 'themes', theme);
  if (!existsSync(join(themeDir, 'theme.json'))) return sendJson(res, 404, {error: 'No such style.'});
  if (project && /^[a-z0-9-]+$/.test(project)) { try { fillProjectFootage(project); } catch { /* crop the still if the clip is still letterboxed */ } }
  const video = project && /^[a-z0-9-]+$/.test(project)
    ? ['footage.mp4', 'source.mp4'].map(name => join(root, 'projects', project, name)).find(file => existsSync(file))
    : join(root, 'examples', 'talking-head', 'footage.mp4');
  if (!video || !existsSync(video)) return sendJson(res, 404, {error: 'No picture for that style yet.'});
  const stamp = `look4-${theme}-${project || 'sample'}-${Math.round(statSync(video).mtimeMs)}.jpg`;
  const target = join(root, '.cache', 'style-thumbs', stamp);
  const send = () => {
    res.writeHead(200, {'content-type': 'image/jpeg', 'cache-control': 'no-store'});
    createReadStream(target).pipe(res);
  };
  if (existsSync(target) && statSync(target).size > 1000) return send();
  mkdirSync(dirname(target), {recursive: true});
  const frame = `${target}.frame.jpg`;
  const filled = `${target}.fill.jpg`;
  execFile('ffmpeg', ['-v', 'error', '-y', '-ss', '3', '-i', video, '-frames:v', '1', frame], {timeout: 15000, windowsHide: true}, error => {
    if (error || !existsSync(frame)) return sendJson(res, 500, {error: 'Could not grab a frame for that style.'});
    let py = 'python3';
    try { py = effectsPython(); } catch { /* crop with whatever python can run */ }
    execFile(py, [join(root, 'pipeline', 'fill-frame.py'), 'cropjpg', frame, filled], {timeout: 15000, windowsHide: true}, cropFail => {
      if (cropFail || !existsSync(filled)) return sendJson(res, 500, {error: 'Could not fill that style sample.'});
      let look = {}, title = theme;
      try { const meta = JSON.parse(readFileSync(join(themeDir, 'theme.json'), 'utf8')); look = meta.look || {}; title = meta.title || theme; } catch { /* defaults */ }
      const font = styleFont(themeDir, look.head);
      const vf = styleLookFilters(theme, look, title, font).join(',');
      execFile('ffmpeg', ['-v', 'error', '-y', '-i', filled, '-vf', vf, '-q:v', '4', target], {timeout: 15000, windowsHide: true}, fail => {
        try { rmSync(frame, {force: true}); rmSync(filled, {force: true}); } catch { /* temp frames */ }
        if (fail || !existsSync(target)) return sendJson(res, 500, {error: 'Could not draw that style sample.'});
        send();
      });
    });
  });
}

function sendVideoFile(res, file) {
  res.writeHead(200, {'content-type': 'video/mp4', 'cache-control': 'no-cache'});
  createReadStream(file).pipe(res);
}

function sampleFootage() {
  const sample = join(root, 'library', '_shared', 'sample', 'clip.mp4');
  const talking = join(root, 'examples', 'talking-head', 'footage.mp4');
  return existsSync(sample) ? sample : talking;
}

function stylePreviewPath(theme) {
  return join(root, '.cache', 'style-previews', `${theme}.mp4`);
}

function piecePreviewPath(theme, piece) {
  return join(root, '.cache', 'piece-previews', 'look7', theme, piece.replaceAll('/', '-') + '.mp4');
}

function filledStyleFilter(video, theme, look, title, font) {
  const frame = join(root, '.cache', 'style-previews', `detect-${theme}-${process.pid}-${Date.now()}.jpg`);
  mkdirSync(dirname(frame), {recursive: true});
  return new Promise(resolve => {
    execFile(ffmpegBin(), ['-v', 'error', '-y', '-ss', '1', '-i', video, '-frames:v', '1', frame], {timeout: 15000, windowsHide: true}, () => {
      let py = 'python3';
      try { py = effectsPython(); } catch { /* system python */ }
      execFile(py, [join(root, 'pipeline', 'fill-frame.py'), 'detect', frame], {timeout: 15000, windowsHide: true}, (error, stdout) => {
        try { rmSync(frame, {force: true}); } catch { /* temp frame */ }
        const crop = String(stdout || '').trim();
        const fill = crop && crop !== 'none' && /^\d+:\d+:\d+:\d+$/.test(crop)
          ? [`crop=${crop}`, 'scale=360:640:force_original_aspect_ratio=increase', 'crop=360:640']
          : ['scale=360:640:force_original_aspect_ratio=increase', 'crop=360:640'];
        resolve([...fill, 'setsar=1', ...styleLookFilters(theme, look, title, font)].join(','));
      });
    });
  });
}

function ensureStylePreview(theme) {
  const target = stylePreviewPath(theme);
  if (existsSync(target) && statSync(target).size > 1000) return Promise.resolve(target);
  return oncePreview(`style:${theme}`, () => ensureStylePreviewNow(theme));
}

function ensureStylePreviewNow(theme) {
  const target = stylePreviewPath(theme);
  if (existsSync(target) && statSync(target).size > 1000) return Promise.resolve(target);
  const themeDir = join(root, 'library', 'themes', theme);
  const video = sampleFootage();
  if (!existsSync(join(themeDir, 'theme.json')) || !existsSync(video)) return Promise.reject(Error('No style preview source.'));
  mkdirSync(dirname(target), {recursive: true});
  const tmp = `${target}.${process.pid}.${Date.now()}.mp4`;
  let look = {}, title = theme;
  try { const meta = JSON.parse(readFileSync(join(themeDir, 'theme.json'), 'utf8')); look = meta.look || {}; title = meta.title || theme; } catch { /* defaults */ }
  const font = styleFont(themeDir, look.head);
  return filledStyleFilter(video, theme, look, title, font).then(vf => new Promise((ok, bad) => {
    execFile(ffmpegBin(), ['-v', 'error', '-y', '-ss', '1', '-t', '3.2', '-i', video, '-vf', vf, '-an', '-pix_fmt', 'yuv420p', '-metadata:s:v', 'rotate=0', '-movflags', '+faststart', tmp], {timeout: 30000, windowsHide: true}, (error, stdout, stderr) => {
      if (error || !existsSync(tmp)) { bad(Error(String(stderr || error?.message || 'Could not make that style preview.').trim())); return; }
      try { renameSync(tmp, target); ok(target); } catch (renameError) { bad(renameError); }
    });
  }));
}

function captionStillPath() {
  return join(root, '.cache', 'caption-still.jpg');
}

function ensureCaptionStill() {
  const target = captionStillPath();
  if (existsSync(target) && statSync(target).size > 1000) return Promise.resolve(target);
  mkdirSync(dirname(target), {recursive: true});
  const sample = join(root, 'library', '_shared', 'sample', 'clip.mp4');
  return new Promise((ok, bad) => {
    execFile(ffmpegBin(), ['-v', 'error', '-y', '-ss', '1.6', '-i', sample, '-frames:v', '1', '-vf', 'scale=270:480:force_original_aspect_ratio=increase,crop=270:480', target], {timeout: 15000, windowsHide: true}, error => {
      if (error || !existsSync(target)) bad(error || Error('Could not grab the caption sample.'));
      else ok(target);
    });
  });
}

function captionThumbPath(theme, id) {
  return join(root, '.cache', 'piece-thumbs', 'look7', theme, `captions-${id}.png`);
}

function drawCaptionThumb(theme, id, port) {
  const target = captionThumbPath(theme, id);
  if (existsSync(target) && statSync(target).size > 1000) return Promise.resolve(target);
  return new Promise((ok, bad) => {
    const run = () => new Promise(done => {
      if (existsSync(target) && statSync(target).size > 1000) { ok(target); done(); return; }
      let bin;
      try { bin = browserBinary(); } catch {
        if (!existsSync('/usr/bin/google-chrome')) { bad(Error('The headless browser is not installed. Run:  npm run setup')); done(); return; }
        bin = '/usr/bin/google-chrome';
      }
      mkdirSync(dirname(target), {recursive: true});
      const page = `http://127.0.0.1:${port}/library/_shared/caption-stage.html?theme=${encodeURIComponent(theme)}&style=${encodeURIComponent(id)}&t=1.6`;
      ensureCaptionStill().catch(() => {});
      const shot = target.replaceAll('\\', '/');
      const draw = (attempt) => {
        execFile(bin, ['--headless', '--disable-gpu', '--no-sandbox', `--screenshot=${shot}`, '--window-size=270,480', '--virtual-time-budget=8000', page], {timeout: 40000, windowsHide: true}, () => {
          if (existsSync(target) && statSync(target).size > 1000) { ok(target); done(); return; }
          if (attempt < 3) { draw(attempt + 1); return; }
          bad(Error('Could not draw that caption preview.'));
          done();
        });
      };
      draw(1);
    });
    const start = () => {
      pieceRunning++;
      run().finally(() => {
        pieceRunning--;
        const next = pieceWait.shift();
        if (next) next();
      });
    };
    if (pieceRunning < 1) start();
    else pieceWait.push(start);
  });
}

const previewJobs = new Map();
function oncePreview(key, work) {
  if (previewJobs.has(key)) return previewJobs.get(key);
  const job = Promise.resolve().then(work).finally(() => previewJobs.delete(key));
  previewJobs.set(key, job);
  return job;
}

function ffmpegBin() {
  try {
    const bundled = bundledBinaries().ffmpeg;
    if (bundled && existsSync(bundled)) return bundled;
  } catch { /* use whatever ffmpeg is on PATH */ }
  return 'ffmpeg';
}

function stillToPreview(png, target) {
  return new Promise((ok, bad) => {
    mkdirSync(dirname(target), {recursive: true});
    const run = (attempt) => {
      const tmp = `${target}.${process.pid}.${Date.now()}.${attempt}.mp4`;
      const finish = (file) => {
        try { renameSync(file, target); } catch {
          try { copyFileSync(file, target); } catch { /* another request may have saved it */ }
        }
        if (existsSync(target) && statSync(target).size > 1000) { ok(target); return true; }
        return false;
      };
      execFile(ffmpegBin(), ['-v', 'error', '-y', '-loop', '1', '-i', png, '-t', '2.4', '-r', '12', '-vf', 'scale=270:480', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', tmp], {timeout: 20000, windowsHide: true}, (error, stdout, stderr) => {
        if (!error && existsSync(tmp) && statSync(tmp).size > 1000 && finish(tmp)) return;
        if (existsSync(target) && statSync(target).size > 1000) { ok(target); return; }
        if (attempt < 3) { setTimeout(() => run(attempt + 1), 400 * attempt); return; }
        const fallback = () => {
          const alt = `${tmp}.path.mp4`;
          execFile('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-i', png, '-t', '2.4', '-r', '12', '-vf', 'scale=270:480', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', alt], {timeout: 20000, windowsHide: true}, (fallbackError, fallbackOut, fallbackErr) => {
            if (!fallbackError && existsSync(alt) && statSync(alt).size > 1000 && finish(alt)) return;
            try { appendFileSync(join(root, '.cache', 'preview-error.log'), `${new Date().toISOString()} ${png}\n${String(stderr || '')}\n${String(fallbackErr || error?.message || fallbackError?.message || '')}\n`); } catch { /* log is optional */ }
            bad(Error(String(fallbackErr || stderr || fallbackError?.message || error?.message || 'Could not make that piece preview.').trim()));
          });
        };
        if (ffmpegBin() !== 'ffmpeg') { fallback(); return; }
        try { appendFileSync(join(root, '.cache', 'preview-error.log'), `${new Date().toISOString()} ${png} ${String(stderr || error?.message || '')}\n`); } catch { /* log is optional */ }
        bad(Error(String(stderr || error?.message || 'Could not make that piece preview.').trim()));
      });
    };
    run(1);
  });
}

function ensurePiecePreview(theme, piece, port) {
  const target = piecePreviewPath(theme, piece);
  if (existsSync(target) && statSync(target).size > 1000) return Promise.resolve(target);
  return oncePreview(`piece:${theme}:${piece}`, () => {
    if (existsSync(target) && statSync(target).size > 1000) return target;
    const [category, id] = piece.split('/');
    const drawn = ensureCaptionStill().catch(() => {}).then(() => category === 'captions' && id ? drawCaptionThumb(theme, id, port) : drawPieceThumb(theme, piece, port));
    return drawn.then(png => stillToPreview(png, target));
  });
}

function sendStylePreview(res, theme) {
  if (!/^[a-z0-9-]+$/.test(theme)) return sendJson(res, 400, {error: 'Unknown style.'});
  ensureStylePreview(theme).then(file => sendVideoFile(res, file)).catch(error => sendJson(res, 500, {error: error.message}));
}

function sendPiecePreview(req, res, theme, piece) {
  if (!/^[a-z0-9-]+$/.test(theme) || !/^[a-z0-9/_-]+$/.test(piece)) return sendJson(res, 400, {error: 'Unknown piece.'});
  const [category, id] = piece.split('/');
  if ((category === 'effects' || category === 'transitions') && id) {
    const clip = effectClip(theme, id);
    if (clip) return sendVideoFile(res, clip);
    const local = join(root, 'library', 'themes', theme, category, 'clips', `${id}.mp4`);
    if (existsSync(local)) return sendVideoFile(res, local);
  }
  if (category === 'captions' && id) {
    const catalog = join(root, 'library', 'themes', theme, 'captions', 'catalog.json');
    if (!existsSync(catalog)) return sendJson(res, 404, {error: 'No such caption.'});
  }
  ensurePiecePreview(theme, piece, req.socket.localPort).then(file => sendVideoFile(res, file)).catch(error => sendJson(res, 500, {error: error.message}));
}

async function prepareLibraryPreviews(port) {
  const themes = JSON.parse(readFileSync(join(root, 'library', 'themes', 'index.json'), 'utf8'));
  for (const theme of themes) {
    try { await ensureStylePreview(theme); } catch (error) { console.error(`style preview ${theme}: ${error.message}`); }
    const cats = new Set(['overlays', 'text', 'd3', 'three', 'lottie', 'panels']);
    try {
      const meta = JSON.parse(readFileSync(join(root, 'library', 'themes', theme, 'theme.json'), 'utf8'));
      for (const cat of meta.categories || []) cats.add(cat);
    } catch { /* theme list is enough */ }
    for (const cat of cats) {
      if (cat === 'effects' || cat === 'transitions' || cat === 'fonts' || cat === 'voiceover') continue;
      for (const folder of [join(root, 'library', 'themes', theme, cat, 'catalog.json'), join(root, 'library', '_shared', 'common', cat, 'catalog.json')]) {
        if (!existsSync(folder)) continue;
        let items = [];
        try { items = JSON.parse(readFileSync(folder, 'utf8')).items || []; } catch { continue; }
        for (const item of items) {
          const piece = item.piece || `${cat}/${item.id}`;
          try { await ensurePiecePreview(theme, piece, port); } catch (error) { console.error(`piece preview ${theme} ${piece}: ${error.message}`); }
          await new Promise(resolve => setTimeout(resolve, 120));
        }
      }
    }
  }
}

function api(req, res, path) {
  if (path === '/api/whoami') return sendJson(res, 200, {app: 'arve', root});
  if (path === '/api/library' && req.method === 'GET') {
    const dir = join(root, 'projects');
    const names = existsSync(dir) ? readdirSync(dir).filter(n => /^[a-z0-9-]+$/.test(n)) : [];
    const videos = names.map(name => {
      let title = name, theme = null;
      try {
        const story = JSON.parse(readFileSync(join(dir, name, 'storyboard.json'), 'utf8'));
        title = story.title || name; theme = story.theme || null;
      } catch { /* still preparing */ }
      const status = importStatus(name);
      if (status.title) title = status.title;
      if (status.state === 'ready') { prepareEdit(name); try { fillProjectFootage(name); } catch { /* keep the original frame if fill fails */ } }
      const source = join(dir, name, 'footage.mp4');
      return {name, title, state: status.state, theme, error: status.error, step: status.step, pct: status.pct, thumb: `/api/library-thumb?project=${name}&at=3`, hasFootage: existsSync(source) || existsSync(join(dir, name, 'storyboard.json'))};
    }).filter(video => existsSync(join(dir, video.name, 'source.mp4')) || existsSync(join(dir, video.name, 'storyboard.json')));
    const finished = listFinished().map(item => ({...item, thumb: `/api/finished-thumb?file=${encodeURIComponent(item.file)}`}));
    return sendJson(res, 200, {videos, finished});
  }
  if (req.method === 'GET' && path === '/api/library-thumb') {
    const url = new URL(req.url, 'http://localhost');
    const project = url.searchParams.get('project') || '';
    const at = Number(url.searchParams.get('at') || 3);
    if (!/^[a-z0-9-]+$/.test(project)) return sendJson(res, 400, {error: 'Unknown video.'});
    const cut = join(root, 'projects', project, 'out', 'cut.mp4');
    const fromCut = url.searchParams.get('from') === 'cut' && existsSync(cut);
    try { fillProjectFootage(project); } catch { /* the thumb can still crop the bars */ }
    const video = fromCut ? cut : ['footage.mp4', 'source.mp4'].map(name => join(root, 'projects', project, name)).find(file => existsSync(file));
    if (!video) return sendJson(res, 404, {error: 'No video yet.'});
    const stamp = `${fromCut ? 'cut-' : ''}fill4-${Math.round(at * 100)}.jpg`;
    return sendStill(res, video, join(root, 'projects', project, 'thumbnails', stamp), at);
  }
  if (req.method === 'GET' && path === '/api/finished-thumb') {
    const url = new URL(req.url, 'http://localhost');
    const file = url.searchParams.get('file') || '';
    const video = resolve(root, file);
    if (!video.startsWith(root + sep) || !existsSync(video) || !/\.(mp4|mov|webm)$/i.test(video)) return sendJson(res, 404, {error: 'No video.'});
    const at = 3;
    return sendStill(res, video, join(dirname(video), 'thumbnails', `${file.split('/').pop()}.fill4.jpg`), at);
  }
  if (req.method === 'GET' && path === '/api/arve/piece-thumb') {
    const url = new URL(req.url, 'http://localhost');
    return sendPieceThumb(req, res, url.searchParams.get('theme') || '', url.searchParams.get('piece') || '');
  }
  if (req.method === 'GET' && path === '/api/arve/style-thumb') {
    const url = new URL(req.url, 'http://localhost');
    return sendStyleThumb(req, res, url.searchParams.get('theme') || '', url.searchParams.get('project') || '');
  }
  if (req.method === 'GET' && path === '/api/arve/effect-thumb') {
    const url = new URL(req.url, 'http://localhost');
    return sendEffectThumb(res, url.searchParams.get('theme') || '', url.searchParams.get('id') || '');
  }
  if (req.method === 'GET' && path === '/api/arve/style-preview') {
    const url = new URL(req.url, 'http://localhost');
    return sendStylePreview(res, url.searchParams.get('theme') || '');
  }
  if (req.method === 'GET' && path === '/api/arve/caption-still') {
    return ensureCaptionStill().then(file => {
      res.writeHead(200, {'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400'});
      createReadStream(file).pipe(res);
    }).catch(error => sendJson(res, 500, {error: error.message}));
  }
  if (req.method === 'GET' && path === '/api/arve/piece-preview') {
    const url = new URL(req.url, 'http://localhost');
    return sendPiecePreview(req, res, url.searchParams.get('theme') || '', url.searchParams.get('piece') || '');
  }
  if (path === '/api/import' && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const headerName = String(req.headers['x-filename'] || 'video.mp4');
    return readRaw(req, 500 * 1024 * 1024).then(buffer => {
      const tmp = join(root, 'projects', `.upload-${Date.now()}.mp4`);
      mkdirSync(join(root, 'projects'), {recursive: true});
      writeFileSync(tmp, buffer);
      const job = beginImport(tmp, headerName, String(req.headers['x-theme'] || 'modern'));
      rmSync(tmp, {force: true});
      sendJson(res, 202, job);
    }).catch(error => sendJson(res, 400, {error: error.message}));
  }
  if (path === '/api/library/merge' && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    return body(req, res, 8000, ({projects} = {}) => {
      if (!Array.isArray(projects) || projects.length < 2) return sendJson(res, 400, {error: 'Pick at least two videos to merge.'});
      try { return sendJson(res, 202, mergeProjects(projects)); }
      catch (error) { return sendJson(res, 400, {error: error.message}); }
    });
  }
  if (path === '/api/import/path' && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    return body(req, res, 4000, ({path: file, theme} = {}) => {
      if (!file || !existsSync(file)) return sendJson(res, 400, {error: 'That file is not on this computer.'});
      sendJson(res, 202, beginImport(file, file.split(/[/\\]/).pop(), theme || 'modern'));
    });
  }
  const importing = /^\/api\/import\/([a-z0-9-]+)$/.exec(path);
  if (importing && req.method === 'GET') {
    const project = importing[1];
    if (!existsSync(join(root, 'projects', project))) return sendJson(res, 404, {error: 'No import with that name.'});
    return sendJson(res, 200, importStatus(project));
  }
  const libraryDelete = /^\/api\/library\/([a-z0-9-]+)$/.exec(path);
  if (libraryDelete && req.method === 'DELETE') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    try { return sendJson(res, 200, deleteProject(libraryDelete[1])); }
    catch (error) { return sendJson(res, 404, {error: error.message}); }
  }
  const overlayPath = /^\/api\/projects\/([a-z0-9-]+)\/overlay$/.exec(path);
  if (overlayPath && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const project = overlayPath[1];
    return body(req, res, 4000, ({piece, theme, start, end, kind, id, name} = {}) => {
      const file = join(root, 'projects', project, 'storyboard.json');
      const story = JSON.parse(readFileSync(file, 'utf8'));
      const from = Number(start) || 0, to = Number(end) || from + 1;
      const effectName = id || String(piece || '').split('/').pop();
      if (kind === 'effects' || String(piece || '').startsWith('effects/')) {
        if (!effectName) return sendJson(res, 400, {error: 'Pick an effect to drag.'});
        story.effects = [...(story.effects || []), {name: effectName, at: from, seconds: Math.max(0.3, to - from), where: 'all', amount: 1, theme: theme || story.theme}];
      } else if (kind === 'transitions' || String(piece || '').startsWith('transitions/')) {
        if (!effectName) return sendJson(res, 400, {error: 'Pick a transition to drag.'});
        story.transitions = [...(story.transitions || []), {name: effectName, at: from, seconds: Math.min(0.8, Math.max(0.3, to - from)), theme: theme || story.theme}];
      } else {
        if (!piece || typeof piece !== 'string') return sendJson(res, 400, {error: 'Pick an item to drag.'});
        story.overlays = [...(story.overlays || []), {piece, theme: theme || story.theme, start: from, end: to, name: name || undefined}];
      }
      writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
      sendJson(res, 200, {overlays: story.overlays, effects: story.effects, transitions: story.transitions});
    });
  }
  const overlayEditPath = /^\/api\/projects\/([a-z0-9-]+)\/overlay-edit$/.exec(path);
  if (overlayEditPath && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const project = overlayEditPath[1];
    return body(req, res, 2000, ({index, start, end, remove} = {}) => {
      const file = join(root, 'projects', project, 'storyboard.json');
      const story = JSON.parse(readFileSync(file, 'utf8'));
      const item = story.overlays?.[index];
      if (!item) return sendJson(res, 404, {error: 'That item is not on the scene.'});
      if (remove) story.overlays.splice(index, 1);
      else {
        const nextStart = Number.isFinite(Number(start)) ? Number(start) : item.start;
        const nextEnd = Number.isFinite(Number(end)) ? Number(end) : item.end;
        if (!(nextEnd > nextStart)) return sendJson(res, 400, {error: 'The end needs to be after the start.'});
        item.start = nextStart;
        item.end = nextEnd;
      }
      writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
      sendJson(res, 200, {overlays: story.overlays});
    });
  }
  const expandPath = /^\/api\/projects\/([a-z0-9-]+)\/overlay-expand$/.exec(path);
  if (expandPath && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const project = expandPath[1];
    return body(req, res, 2000, ({index, end} = {}) => {
      const file = join(root, 'projects', project, 'storyboard.json');
      const story = JSON.parse(readFileSync(file, 'utf8'));
      const item = story.overlays?.[index];
      if (!item) return sendJson(res, 404, {error: 'That item is not on the timeline.'});
      item.end = Number(end);
      writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
      sendJson(res, 200, {overlays: story.overlays});
    });
  }
  const splitPath = /^\/api\/projects\/([a-z0-9-]+)\/split$/.exec(path);
  if (splitPath && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const project = splitPath[1];
    return body(req, res, 2000, ({at} = {}) => {
      const file = join(root, 'projects', project, 'storyboard.json');
      const story = JSON.parse(readFileSync(file, 'utf8'));
      const said = readProjectJson(project, 'words.json');
      const words = Array.isArray(said) ? said : said?.words ?? [];
      const sections = sectionsOf(story, {words}).map(section => ({id: section.id, title: section.title, start: section.start, end: section.end}));
      const time = Number(at);
      const index = sections.findIndex(section => time > section.start + 0.15 && time < section.end - 0.15);
      if (index < 0) return sendJson(res, 400, {error: 'Move the playhead inside a scene, away from its edges.'});
      const section = sections[index];
      const id = `${section.id}-b`;
      sections.splice(index, 1, {...section, end: time}, {id, title: `${section.title || section.id} continued`, start: time, end: section.end});
      story.sections = sections;
      writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
      sendJson(res, 200, {sections});
    });
  }
  const draftPathMatch = /^\/api\/projects\/([a-z0-9-]+)\/draft$/.exec(path);
  if (draftPathMatch) {
    const project = draftPathMatch[1];
    const file = join(root, 'projects', project, 'edit-draft.json');
    if (!existsSync(join(root, 'projects', project, 'storyboard.json'))) return sendJson(res, 404, {error: 'No such project.'});
    if (req.method === 'GET') {
      try { return sendJson(res, 200, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : emptyDraft()); }
      catch { return sendJson(res, 200, emptyDraft()); }
    }
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    if (req.method === 'POST') return body(req, res, 20000, draft => {
      const next = {...emptyDraft(), ...(draft && typeof draft === 'object' ? draft : {})};
      writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
      sendJson(res, 200, next);
    });
    if (req.method === 'DELETE') {
      try { rmSync(file, {force: true}); } catch { /* already gone */ }
      return sendJson(res, 200, emptyDraft());
    }
    return sendJson(res, 405, {error: 'Method not allowed'});
  }
  const themeReset = /^\/api\/projects\/([a-z0-9-]+)\/theme-reset$/.exec(path);
  if (themeReset && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const file = join(root, 'projects', themeReset[1], 'storyboard.json');
    if (!existsSync(file)) return sendJson(res, 404, {error: 'No such project.'});
    const story = JSON.parse(readFileSync(file, 'utf8'));
    story.styleChosen = false;
    story.overlays = [];
    story.effects = [];
    story.transitions = [];
    delete story.sceneThemes;
    writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
    try { rmSync(join(root, 'projects', themeReset[1], 'edit-draft.json'), {force: true}); } catch { /* no draft yet */ }
    return sendJson(res, 200, {ok: true});
  }
  const undoLast = /^\/api\/projects\/([a-z0-9-]+)\/undo-last$/.exec(path);
  if (undoLast && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    try { return sendJson(res, 200, restoreTrimSnapshot(undoLast[1])); }
    catch (error) { return sendJson(res, 400, {error: error.message}); }
  }
  const themePath = /^\/api\/projects\/([a-z0-9-]+)\/theme$/.exec(path);
  if (themePath && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    return body(req, res, 2000, ({theme, scene, captions} = {}) => {
      if (!/^[a-z0-9-]+$/.test(theme || '')) return sendJson(res, 400, {error: 'Pick a style.'});
      const result = setTheme(themePath[1], theme);
      const file = join(root, 'projects', themePath[1], 'storyboard.json');
      const story = JSON.parse(readFileSync(file, 'utf8'));
      story.styleChosen = true;
      if (captions && /^[a-z0-9-]+$/.test(captions)) story.captions = captions;
      if (scene) {
        story.sections = (story.sections || []).map(item => item.id === scene ? {...item, theme} : item);
        story.sceneThemes = {...(story.sceneThemes || {}), [scene]: theme};
        result.scene = scene;
      }
      writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
      sendJson(res, 200, result);
    });
  }
  const renderPath = /^\/api\/projects\/([a-z0-9-]+)\/render$/.exec(path);
  if (renderPath && req.method === 'POST') {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    const project = renderPath[1];
    try { applyEditDraft(project); }
    catch (error) { return sendJson(res, 400, {error: error.message}); }
    try { approve(project, 'editor render'); }
    catch (error) { return sendJson(res, 400, {error: error.message}); }
    const cut = join(root, 'projects', project, 'out', 'cut.mp4');
    if (existsSync(cut)) {
      const out = join(root, 'projects', project, 'out');
      let n = 1;
      while (existsSync(join(out, `cut-v${n}.mp4`))) n++;
      try { copyFileSync(cut, join(out, `cut-v${n}.mp4`)); } catch { /* keep going even if the copy fails */ }
    }
    const started = Date.now();
    const task = renderPrompt(project);
    const plan = planEdit(task, project);
    if (plan.mode === 'cli') {
      try {
        const launched = spawnEditor(task);
        const log = join(root, 'projects', project, 'out', 'apply.log');
        mkdirSync(join(root, 'projects', project, 'out'), {recursive: true});
        writeFileSync(log, `# ${launched.label} (editor render)   (${new Date().toISOString()})\n`);
        launched.child.stdout.on('data', chunk => appendFileSync(log, chunk));
        launched.child.stderr.on('data', chunk => appendFileSync(log, chunk));
        const fallbackMake = () => {
          const fresh = existsSync(cut) && statSync(cut).mtimeMs >= started - 1000;
          const making = makeState(project)?.running;
          if (!fresh && !making) {
            try { startMake(project, 1); } catch { /* make reports its own error */ }
          }
        };
        launched.child.on('close', fallbackMake);
        return sendJson(res, 202, {project, state: 'rendering', started, engine: launched.label, make: makeState(project)});
      } catch { /* fall through to the local render */ }
    }
    try { return sendJson(res, 202, {project, state: 'rendering', started, engine: 'ARVE', make: startMake(project, 1)}); }
    catch (error) { return sendJson(res, 409, {error: error.message}); }
  }
  if (path === '/api/whoami') return sendJson(res, 200, {app: 'arve', root});
  if (path.startsWith('/api/arve')) return handleArveApi(req, res, path);      // ARVE: product API, kept out of the upstream routes
  const fin = /^\/api\/projects\/([a-z0-9-]+)\/final$/.exec(path);
  if (fin) {
    const [, project] = fin;
    if (!existsSync(join(root, 'projects', project, 'storyboard.json'))) return sendJson(res, 404, {error: `No project "${project}"`});
    if (req.method === 'GET') return sendJson(res, 200, {final: finalOf(project)});
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    if (req.method === 'POST') return body(req, res, 1000, ({file} = {}) => sendJson(res, 200, {final: finish(project, file)}));
    if (req.method === 'DELETE') { rmSync(finalFile(project), {force: true}); return sendJson(res, 200, {final: null}); }
    return sendJson(res, 405, {error: 'Method not allowed'});
  }
  const apply = /^\/api\/projects\/([a-z0-9-]+)\/apply$/.exec(path);
  if (apply) {
    const [, project] = apply;
    if (!existsSync(join(root, 'projects', project, 'storyboard.json'))) return sendJson(res, 404, {error: `No project "${project}"`});
    if (req.method === 'GET') return sendJson(res, 200, {apply: applyState(project), open: openVideoNotes(project).length, prompt: applyPrompt(project)});
    if (req.method !== 'POST') return sendJson(res, 405, {error: 'Method not allowed'});
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    return replyEditor(res, () => ({apply: startApply(project)}));
  }
  if (req.method === 'GET' && path === '/api/settings') {
    const body = readSettingsSafe();
    if (body.engines) body.engines = publicEngines(readEngines());
    return sendJson(res, 200, body);
  }
  if (req.method === 'GET' && path === '/api/projects') {
    const dir = join(root, 'projects');
    const names = existsSync(dir) ? readdirSync(dir).filter(n => /^[a-z0-9-]+$/.test(n) && existsSync(join(dir, n, 'storyboard.json'))) : [];
    const listed = names.map(name => {
      try {
        const s = JSON.parse(readFileSync(join(dir, name, 'storyboard.json'), 'utf8')), modified = statSync(join(dir, name, 'storyboard.json')).mtimeMs, video = versions(name), marks = readReview(root, name).marks;
        const archived = existsSync(join(dir, name, 'archived.json'));      // tests and theme trials: folded away in My videos
        const jobs = Object.values(readJobs(name)), review = {video: video.some(v => v.file === 'cut.mp4'), versions: video.length, marks: marks.length, open: marks.filter(m => m.status !== 'done').length, final: finalOf(name)?.finished ?? null,
          working: jobs.filter(j => j.state !== 'done' && j.state !== 'failed').map(j => ({section: j.section, state: j.state})), failed: jobs.filter(j => j.state === 'failed').length};
        if (s.footage) return {name, title: s.title, modified, archived, footage: true, duration: s.footage.duration, graphics: (s.overlays ?? []).length, shots: 0, usable: 0, review};
        return {name, title: s.title, modified, archived, shots: s.shots.length, usable: s.shots.filter(x => x.candidates?.some(c => c.status === 'usable')).length, review};
      }
      catch (error) { return {name, error: error.message}; }
    });
    const known = new Set(names);
    const generatedOnly = existsSync(dir) ? readdirSync(dir).flatMap(name => {
      if (!/^[a-z0-9-]+$/.test(name) || known.has(name)) return [];
      const folder = join(dir, name, 'generated');
      if (!existsSync(folder)) return [];
      const clips = readdirSync(folder).filter(file => file.endsWith('.mp4'));
      if (!clips.length) return [];
      const file = join(folder, clips[0]);
      return [{name, title: name, modified: statSync(file).mtimeMs, generated: true, file: file.slice(root.length + 1).split('\\').join('/'), review: {video: true, versions: clips.length, marks: 0, open: 0, final: true, working: [], failed: 0}}];
    }) : [];
    return sendJson(res, 200, [...listed, ...generatedOnly]);
  }
  // The review page: a project's marks (plain file, projects/<name>/review.json) and thumbnails of its finished video.
  const review = /^\/api\/projects\/([a-z0-9-]+)\/(review|review\/marks|review\/marks\/(m\d+)|review\/marks\/(m\d+)\/apply|review\/shots|review\/undo|thumbnails)$/.exec(path);
  if (review) {
    const [, project, what, markId, applyId] = review, id = markId, write = req.method !== 'GET';
    if (!existsSync(join(root, 'projects', project, 'storyboard.json')) && !(what === 'review' && req.method === 'GET' && existsSync(join(root, 'projects', project)))) return sendJson(res, 404, {error: `No project "${project}"`});
    if (write && foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    try {
      if (what === 'review' && req.method === 'GET') {
        const preview = versions(project);
        if (!preview.length) {
          for (const file of ['footage.mp4', 'source.mp4']) {
            const pathTo = join(root, 'projects', project, file);
            if (existsSync(pathTo)) { preview.push({file, size: statSync(pathTo).size, modified: Math.round(statSync(pathTo).mtimeMs), preview: true}); break; }
          }
        }
        return sendJson(res, 200, {...readReview(root, project), versions: preview, jobs: readJobs(project), history: history(project), import: importStatus(project)});
      }
      if (applyId && req.method === 'POST') return replyEditor(res, () => startSegmentApply(project, applyId));
      if (what === 'review/undo' && req.method === 'POST') return body(req, res, 1000, ({id: entry}) => { try { sendJson(res, 202, startUndo(project, entry)); } catch (error) { sendJson(res, 409, {error: error.message}); } });
      // A section Claude is changing is locked: no new notes there, no edits to its notes' words or range, no deletes
      // (status and reply updates still go through: that is how the run closes them).
      const lockedSection = sec => sec && busy(project, sec);
      if (what === 'review/marks' && req.method === 'POST') return body(req, res, 20000, input => { if (input.stage !== 'storyboard' && lockedSection(input.section)) return sendJson(res, 423, {error: `Your AI is changing ${input.section} right now: notes there are locked until it is done.`}); const data = readReview(root, project), mark = addMark(data, input); onTimeline(project, mark, input.round); writeReview(root, project, data); sendJson(res, 201, mark); });
      if (id && (req.method === 'PATCH' || req.method === 'POST')) return body(req, res, 20000, patch => { const data = readReview(root, project), was = data.marks.find(m => m.id === id); if (was && lockedSection(was.section) && ['note', 'start', 'end', 'section', 'kind', 'shots'].some(k => k in patch)) return sendJson(res, 423, {error: `Your AI is changing ${was.section} right now: this note is locked until it is done.`}); const mark = updateMark(data, id, patch); if (!mark) return sendJson(res, 404, {error: `No mark ${id}`}); if ('start' in patch || 'end' in patch) onTimeline(project, mark, patch.round); writeReview(root, project, data); sendJson(res, 200, mark); });
      if (id && req.method === 'DELETE') { const data = readReview(root, project), was = data.marks.find(m => m.id === id); if (was && lockedSection(was.section) && was.status !== 'done') return sendJson(res, 423, {error: `Your AI is changing ${was.section} right now: this note is locked until it is done.`}); if (!removeMark(data, id)) return sendJson(res, 404, {error: `No mark ${id}`}); writeReview(root, project, data); return sendJson(res, 200, {deleted: id}); }
      if (what === 'review/shots' && req.method === 'POST') return body(req, res, 8e6, ({image, at}) => sendJson(res, 201, {path: saveShot(root, project, image, Number(at))}));
      if (what === 'thumbnails' && req.method === 'POST') return body(req, res, 20000, async ({file, times}) => sendJson(res, 200, {file, thumbs: await thumbnails(project, file, times)}));
    } catch (error) { return sendJson(res, 400, {error: error.message}); }
    return sendJson(res, 405, {error: 'Method not allowed'});
  }
  // Trims from the review page's trim buttons: cut those stretches out of the clip and the finished video (pipeline/trim.mjs),
  // keep every graphic on its word. Seconds, not a re-make: they ask for a re-make when they want one. GET -> {trim: the run}; POST {cut: [[a, b], ...]} (video seconds).
  const trimPath = /^\/api\/projects\/([a-z0-9-]+)\/trim$/.exec(path);
  if (trimPath) {
    const project = trimPath[1];
    if (!existsSync(join(root, 'projects', project, 'edit', 'edl.json'))) return sendJson(res, 404, {error: `projects/${project} has no edit/edl.json to trim.`});
    if (req.method === 'GET') return sendJson(res, 200, {trim: trimState(project)});
    if (req.method === 'POST') {
      if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
      return body(req, res, 20000, ({cut, round, id} = {}) => {
        if (!Array.isArray(cut) || !cut.length || !cut.every(r => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite))) throw Error('"cut" must be a list of [start, end] pairs in seconds.');
        sendJson(res, 202, {trim: startTrim(project, cut, round, id)});
      });
    }
    return sendJson(res, 405, {error: 'Method not allowed'});
  }
  const board = /^\/api\/projects\/([a-z0-9-]+)\/(storyboard|approve|make)$/.exec(path);
  if (board) {
    const [, project, what] = board, file = join(root, 'projects', project, 'storyboard.json');
    if (!existsSync(file)) return sendJson(res, 404, {error: `No project "${project}"`});
    if (req.method !== 'GET' && foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    try {
      if (what === 'storyboard' && req.method === 'GET') {
        const video = versions(project).find(v => v.file === 'cut.mp4') ?? null;
        return sendJson(res, 200, {modified: Math.round(statSync(file).mtimeMs), approval: approvalStatus(project), notes: openNotes(project).length, make: makeState(project), video});
      }
      if (what === 'approve' && req.method === 'POST') {
        const open = openNotes(project).length;
        if (open) return sendJson(res, 409, {error: `${open} note(s) on the storyboard are still open. Apply them from Ask Arve, or delete them, first.`});      // ARVE
        approve(project, 'storyboard page');
        return sendJson(res, 200, {approval: approvalStatus(project)});
      }
      if (what === 'make' && req.method === 'POST') return body(req, res, 1000, ({scale = 1} = {}) => {
        if (![.5, 1].includes(scale)) throw Error('"scale" must be 0.5 or 1.');
        sendJson(res, 202, {make: startMake(project, scale)});
      });
    } catch (error) { return sendJson(res, 400, {error: error.message}); }
    return sendJson(res, 405, {error: 'Method not allowed'});
  }
  // POST {status} marks one candidate; POST {pick: true} also chooses it for the cut.
  const match = /^\/api\/projects\/([a-z0-9-]+)\/shots\/([a-z0-9-]+)\/candidates\/(\d+)$/.exec(path);
  if (req.method === 'POST' && match) {
    if (foreign(req)) return sendJson(res, 403, {error: 'Forbidden origin'});
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 1000) req.destroy(); });
    req.on('end', () => {
      try {
        const {status, pick} = JSON.parse(body), index = Number(match[3]);
        if (!pick && !statuses.includes(status)) return sendJson(res, 400, {error: `status must be one of ${statuses.join(', ')}`});
        const file = join(root, 'projects', match[1], 'storyboard.json'), storyboard = JSON.parse(readFileSync(file, 'utf8'));
        const shot = storyboard.shots.find(s => s.id === match[2]), candidate = shot?.candidates?.[index];
        if (!candidate) return sendJson(res, 404, {error: 'No such shot or candidate'});
        if (pick) { candidate.status = 'usable'; shot.pick = index; }
        else { candidate.status = status; if (status !== 'usable' && shot.pick === index) delete shot.pick; }
        writeFileSync(file, JSON.stringify(storyboard, null, 2) + '\n');
        sendJson(res, 200, {id: shot.id, candidate: index, status: candidate.status, pick: shot.pick ?? null});
      } catch (error) { sendJson(res, 400, {error: error.message}); }
    });
    return;
  }
  sendJson(res, 404, {error: 'Not found'});
}

function handle(req, res) {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (path.startsWith('/api/')) return api(req, res, path);
  if (path === '/') { res.writeHead(302, {location: '/dashboard/'}).end(); return; }
  if (path === '/favicon.ico') {      // ARVE: the mascot, generated from arve/branding/logo-source.jpg
    try {
      const icon = join(root, 'arve', 'branding', 'icon.ico'), stat = statSync(icon);
      res.writeHead(200, {'content-type': types['.ico'], 'content-length': stat.size, 'cache-control': 'no-cache'});
      if (req.method === 'HEAD') { res.end(); return; }
      createReadStream(icon).pipe(res);
    } catch { res.writeHead(204).end(); }
    return;
  }
  if (path.endsWith('/')) path += 'index.html';
  const asked = normalize(join(root, path));
  const top = asked.slice(root.length + 1).split(sep)[0];
  const hidden = asked.slice(root.length).split(sep).some(part => part.startsWith('.'));
  if (!asked.startsWith(root + sep) || !allowed.includes(top) || hidden) { res.writeHead(403).end('Forbidden'); return; }
  const file = themeFile(asked);      // a theme that extends another serves the parent's piece at its own address (pipeline/tools.mjs)
  let stat;
  try { stat = statSync(file); } catch { res.writeHead(404).end('Not found'); return; }
  if (stat.isDirectory()) { res.writeHead(302, {location: path + '/'}).end(); return; }
  const headers = {'content-type': types[extname(file).toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache'};
  if (extname(file).toLowerCase() === '.html') {      // ARVE: one injection point, so upstream pages pick up the shell
    const branded = Buffer.from(brandHtml(readFileSync(file, 'utf8')));
    res.writeHead(200, {...headers, 'content-length': branded.length});
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(branded);
    return;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    start = Math.max(0, start); end = Math.min(end, stat.size - 1);
    if (start > end) { res.writeHead(416, {'content-range': `bytes */${stat.size}`}).end(); return; }
    res.writeHead(206, {...headers, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'content-length': end - start + 1});
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file, {start, end}).pipe(res);
    return;
  }
  res.writeHead(200, {...headers, 'content-length': stat.size});
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).pipe(res);
}

/** Start the server. Port 0 picks a free port. Resolves with {server, port}. */
export function start(port = 4600) {
  try { const linked = linkProjectsDir(); if (linked.warning) console.log(linked.warning); } catch (error) { console.error(error.message); }
  watchLibrary();
  resumeIncompleteImports();
  for (const file of looseVideos()) { try { beginImport(file, file.split(/[/\\]/).pop(), 'modern', {consume: true}); } catch (error) { console.error(error.message); } }
  return new Promise((ok, bad) => {
    // one bad request (a broken settings file, an unreadable project) answers 500; it never stops the server
    const safe = (req, res) => { const fail = error => { console.error(`${req.method} ${req.url}: ${error.stack ?? error}`); if (!res.headersSent) sendJson(res, 500, {error: String(error.message ?? error)}); else res.end(); };
      // Only this machine's own pages may talk to the server: it can start renders and an agent. A request whose Host is
      // not local (DNS rebinding) or that comes from a page on another site (Origin) is refused.
      const local = value => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(value).hostname); } catch { return false; } };
      if (!local('http://' + (req.headers.host ?? '')) || (req.headers.origin && !local(req.headers.origin))) return sendJson(res, 403, {error: 'This server only answers pages opened on this computer.'});
      try { Promise.resolve(handle(req, res)).catch(fail); } catch (error) { fail(error); } };
    const server = createServer(safe).on('error', bad);
    server.listen(port, '127.0.0.1', () => {
      const bound = server.address().port;
      // Piece previews are made when a page asks for them. Drawing every theme at startup starved Chrome and left thumbs on LOADING.
      ok({server, port: bound});
    });
  });
}

/** Which server answers on a port: 'ours' (this folder's dashboard), 'other' (something else), or 'free'. */
export async function whoIsOn(port) {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/api/whoami`, {signal: AbortSignal.timeout(1500)});
    const body = answer.ok ? await answer.json().catch(() => null) : null;
    return body?.root === root ? 'ours' : 'other';
  } catch (error) { return error.cause?.code === 'ECONNREFUSED' ? 'free' : 'other'; }
}
/** Where this folder's dashboard last started ({port, pid}), for `npm run link`. */
export const serverNote = join(root, '.cache', 'dashboard.json');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The usual port is 4600. When another program (or another copy of this project) already has it, take the next free
  // one instead of failing, and say so: links must come from `npm run link`, never from a remembered port number.
  const wanted = Number(process.env.PORT || process.argv[2] || 4600);
  let port = wanted, running = false;
  for (; port < wanted + 20; port++) {
    const who = await whoIsOn(port);
    if (who === 'ours') { running = true; break; }
    if (who === 'free') break;
  }
  if (running) console.log(`Already running:   http://localhost:${port}/dashboard/`);
  else {
    ({port} = await start(port));
    mkdirSync(dirname(serverNote), {recursive: true}); writeFileSync(serverNote, JSON.stringify({port, pid: process.pid}) + '\n');
    if (port !== wanted) console.log(`Port ${wanted} is used by another program, so this dashboard is on ${port}.`);
    console.log(`Master dashboard:  http://localhost:${port}/dashboard/\nStoryboards:       http://localhost:${port}/pipeline/storyboard/\nRough drafts:      http://localhost:${port}/pipeline/draft/\nReview videos:     http://localhost:${port}/pipeline/review/`);
  }
}
