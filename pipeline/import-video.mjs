// Copy a video into the library and prepare it so it can open in the editor.
//   node pipeline/import-video.mjs <file> [--theme modern] [--name "My take"]
import {spawn} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {basename, extname, join, relative} from 'node:path';
import {projectsDir} from './projects-dir.mjs';
import {root} from './tools.mjs';

const jobs = new Map();

export function projectSlug(name) {
  const base = String(name || 'video').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  return base || 'video';
}

export function uniqueProject(slug, rootDir = root) {
  let name = slug, n = 2;
  while (existsSync(join(rootDir, 'projects', name))) name = `${slug}-${n++}`;
  return name;
}

export function importJob(project) {
  return jobs.get(project) || null;
}

function readImport(project, rootDir = root) {
  try { return JSON.parse(readFileSync(join(rootDir, 'projects', project, 'import.json'), 'utf8')); }
  catch { return null; }
}

function readProgress(project, rootDir = root) {
  try { return JSON.parse(readFileSync(join(rootDir, 'projects', project, 'import-progress.json'), 'utf8')); }
  catch { return null; }
}

/** Same original file name already in the library: reuse that project instead of adding it twice. */
export function findExistingImport(originalName, rootDir = root) {
  const title = String(originalName || '').replace(/\.[^.]+$/, '');
  const slug = projectSlug(originalName);
  const dir = join(rootDir, 'projects');
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir)) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const saved = readImport(name, rootDir);
    if (saved?.originalName && saved.originalName === originalName) return name;
    if (saved?.title && saved.title === title) return name;
    if (name === slug) {
      if (existsSync(join(dir, name, 'source.mp4')) || existsSync(join(dir, name, 'storyboard.json'))) return name;
    }
  }
  return null;
}

export function deleteProject(project, rootDir = root) {
  if (!/^[a-z0-9-]+$/.test(project || '')) throw new Error('Unknown video.');
  const dir = join(rootDir, 'projects', project);
  if (!existsSync(dir)) throw new Error('That video is not in the library.');
  jobs.delete(project);
  rmSync(dir, {recursive: true, force: true});
  return {deleted: project};
}

export function importStatus(project, rootDir = root) {
  const live = jobs.get(project);
  const saved = live || readImport(project, rootDir) || {};
  const progress = readProgress(project, rootDir);
  const dir = join(rootDir, 'projects', project);
  let state = saved.state || (existsSync(join(dir, 'storyboard.json')) ? 'ready' : 'preparing');
  if (existsSync(join(dir, 'storyboard.json')) && state === 'preparing' && !live) state = 'ready';
  return {
    project,
    title: saved.title || project,
    originalName: saved.originalName || null,
    state,
    error: saved.error || live?.error || null,
    theme: saved.theme || 'modern',
    step: progress?.step || (state === 'preparing' ? 'Learning the video' : state === 'ready' ? 'Ready' : null),
    pct: progress?.pct ?? (state === 'ready' ? 100 : state === 'preparing' ? 8 : 0),
  };
}

function hideSpawn(command, args) {
  return spawn(command, args, {cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
}

function runFootage(job) {
  const dest = job.file;
  const child = hideSpawn(process.execPath, [join(root, 'pipeline/footage.mjs'), job.project, dest, '--uncut', '--theme', job.theme]);
  const dir = join(root, 'projects', job.project);
  let log = '';
  const take = chunk => { log += chunk; job.log = log.slice(-4000); };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  child.on('close', code => {
    if (code !== 0) {
      job.state = 'failed';
      job.error = (log.trim().split('\n').filter(Boolean).at(-1) || `Preparing the video stopped (exit ${code}).`);
    } else {
      try {
        const file = join(dir, 'storyboard.json');
        const story = JSON.parse(readFileSync(file, 'utf8'));
        delete story.plan;
        story.title = job.title;
        story.footage = {...story.footage, uncut: true};
        writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
        prepareEdit(job.project);
        job.state = 'ready';
        job.step = 'Ready';
        job.pct = 100;
      } catch (error) {
        job.state = 'failed';
        job.error = error.message;
      }
    }
    writeFileSync(join(dir, 'import.json'), JSON.stringify({...job, log: undefined, file: undefined}) + '\n');
  });
}

/** Start preparing a copied file. Returns immediately. */
export function beginImport(sourceFile, originalName, theme = 'modern', {consume = false} = {}) {
  const existing = findExistingImport(originalName);
  if (existing) {
    const status = importStatus(existing);
    if (consume && sourceFile !== join(root, 'projects', existing, 'source.mp4')) rmSync(sourceFile, {force: true});
    if (status.state === 'ready' || status.state === 'preparing') return {...status, reused: true};
    return resumeImport(existing);
  }
  const project = uniqueProject(projectSlug(originalName));
  const dir = join(root, 'projects', project);
  mkdirSync(dir, {recursive: true});
  const dest = join(dir, 'source.mp4');
  if (sourceFile !== dest) copyFileSync(sourceFile, dest);
  if (consume && sourceFile !== dest) rmSync(sourceFile, {force: true});
  const title = String(originalName || project).replace(/\.[^.]+$/, '');
  const job = {project, title, originalName: String(originalName || ''), state: 'preparing', error: null, theme, file: dest, step: 'Learning the video', pct: 6};
  jobs.set(project, job);
  writeFileSync(join(dir, 'import.json'), JSON.stringify({...job, file: undefined}) + '\n');
  writeFileSync(join(dir, 'import-progress.json'), JSON.stringify({step: 'Learning the video', pct: 6, at: Date.now()}) + '\n');
  runFootage(job);
  return job;
}

export function resumeImport(project) {
  const dir = join(root, 'projects', project);
  const dest = join(dir, 'source.mp4');
  if (!existsSync(dest) && !existsSync(join(dir, 'footage.mp4'))) throw new Error('That video file is missing.');
  if (existsSync(join(dir, 'storyboard.json'))) {
    prepareEdit(project);
    const saved = readImport(project) || {};
    const job = {project, title: saved.title || project, originalName: saved.originalName || '', state: 'ready', error: null, theme: saved.theme || 'modern', file: dest, step: 'Ready', pct: 100};
    jobs.set(project, job);
    writeFileSync(join(dir, 'import.json'), JSON.stringify({...job, file: undefined}) + '\n');
    return job;
  }
  if (jobs.get(project)?.state === 'preparing') return jobs.get(project);
  const saved = readImport(project) || {};
  const job = {project, title: saved.title || project, originalName: saved.originalName || '', state: 'preparing', error: null, theme: saved.theme || 'modern', file: existsSync(dest) ? dest : join(dir, 'footage.mp4'), step: 'Learning the video', pct: 8};
  jobs.set(project, job);
  writeFileSync(join(dir, 'import.json'), JSON.stringify({...job, file: undefined}) + '\n');
  runFootage(job);
  return job;
}

/** After a restart, finish or resume any import that was left on Preparing. */
export function resumeIncompleteImports(rootDir = root) {
  const dir = join(rootDir, 'projects');
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const saved = readImport(name, rootDir);
    if (!saved || saved.state !== 'preparing') continue;
    try { resumeImport(name); } catch (error) { console.error('resume import', name, error.message); }
  }
}

/** An imported clip can be cut on the timeline. Trimming needs edit/clean.mp4, words and a one-piece edit list. */
export function prepareEdit(project, rootDir = root) {
  const dir = join(rootDir, 'projects', project);
  const footage = join(dir, 'footage.mp4');
  if (!existsSync(footage)) return;
  const edit = join(dir, 'edit');
  mkdirSync(edit, {recursive: true});
  if (!existsSync(join(edit, 'clean.mp4'))) copyFileSync(footage, join(edit, 'clean.mp4'));
  const wordsSrc = join(dir, 'words.json');
  if (existsSync(wordsSrc) && !existsSync(join(edit, 'words.json'))) copyFileSync(wordsSrc, join(edit, 'words.json'));
  const edlFile = join(edit, 'edl.json');
  if (existsSync(edlFile)) return;
  let duration = 0;
  try { duration = JSON.parse(readFileSync(join(dir, 'storyboard.json'), 'utf8')).footage?.duration || 0; } catch { /* no storyboard yet */ }
  if (!(duration > 0)) return;
  writeFileSync(edlFile, JSON.stringify({
    source: 'imported clip',
    output: 'footage.mp4',
    fps: 30,
    duration: {before: duration, after: duration},
    segments: [{in: 0, out: duration, at: 0, length: duration, text: ''}],
    cuts: [],
    trims: [],
  }, null, 2) + '\n');
}

export function setTheme(project, theme) {
  const file = join(root, 'projects', project, 'storyboard.json');
  const story = JSON.parse(readFileSync(file, 'utf8'));
  story.theme = theme;
  try {
    const catalog = JSON.parse(readFileSync(join(root, 'library', 'themes', theme, 'captions', 'catalog.json'), 'utf8'));
    let light = 0;
    try { light = JSON.parse(readFileSync(join(root, 'projects', project, 'faces.json'), 'utf8')).captionBand?.light || 0; } catch { /* no face pass yet */ }
    const boxed = catalog.items?.find(item => item.backed);
    const first = (light > 0.15 && boxed ? boxed.id : null) || catalog.items?.[0]?.id;
    if (first) story.captions = first;
  } catch { /* keep the caption style if this theme has no catalog */ }
  writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
  return {project, theme, captions: story.captions};
}

const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;

export function listFinished(rootDir = root) {
  const out = [];
  const dir = join(rootDir, 'projects');
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const final = join(dir, name, 'out', 'final.mp4');
    const cut = join(dir, name, 'out', 'cut.mp4');
    const file = existsSync(final) ? final : existsSync(cut) ? cut : null;
    if (file) {
      let title = name;
      try { title = JSON.parse(readFileSync(join(dir, name, 'storyboard.json'), 'utf8')).title || name; } catch { /* keep the folder name */ }
      const stat = statSync(file);
      out.push({project: name, title, file: relative(rootDir, file).split('\\').join('/'), bytes: stat.size, modified: stat.mtimeMs, kind: file.endsWith('final.mp4') ? 'final' : 'cut'});
    }
    const generated = join(dir, name, 'generated');
    if (existsSync(generated)) {
      for (const clip of readdirSync(generated)) {
        if (!clip.endsWith('.mp4')) continue;
        const clipFile = join(generated, clip);
        const stat = statSync(clipFile);
        let title = clip.replace(/\.mp4$/, '');
        try {
          const meta = JSON.parse(readFileSync(join(generated, clip.replace(/\.mp4$/, '.json')), 'utf8'));
          title = meta.prompt ? `${meta.label || 'AI clip'}: ${String(meta.prompt).slice(0, 60)}` : (meta.label || title);
        } catch { /* the file name is enough */ }
        out.push({project: name, title, file: relative(rootDir, clipFile).split('\\').join('/'), bytes: stat.size, modified: stat.mtimeMs, kind: 'generated'});
      }
    }
  }
  const extra = join(projectsDir({rootDir}), 'finished');
  if (existsSync(extra)) {
    for (const name of readdirSync(extra)) {
      if (!VIDEO.test(name)) continue;
      const file = join(extra, name);
      const stat = statSync(file);
      out.push({project: null, title: name.replace(/\.[^.]+$/, ''), file: relative(rootDir, file).split('\\').join('/'), bytes: stat.size, modified: stat.mtimeMs, kind: 'file'});
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}

/** Videos dropped loose into the videos folder (not already inside a project). */
export function looseVideos(rootDir = root) {
  const dir = projectsDir({rootDir});
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(name => VIDEO.test(name)).map(name => join(dir, name));
}

if (process.argv[1] && process.argv[1].endsWith('import-video.mjs')) {
  const file = process.argv[2];
  if (!file) { console.error('Usage: node pipeline/import-video.mjs <video>'); process.exitCode = 1; }
  else console.log(JSON.stringify(beginImport(file, basename(file))));
}
