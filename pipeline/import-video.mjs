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

function hideSpawn(command, args) {
  return spawn(command, args, {cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
}

/** Start preparing a copied file. Returns immediately. */
export function beginImport(sourceFile, originalName, theme = 'modern', {consume = false} = {}) {
  const project = uniqueProject(projectSlug(originalName));
  const dir = join(root, 'projects', project);
  mkdirSync(dir, {recursive: true});
  const dest = join(dir, 'source.mp4');
  if (sourceFile !== dest) copyFileSync(sourceFile, dest);
  if (consume && sourceFile !== dest) rmSync(sourceFile, {force: true});
  const title = String(originalName || project).replace(/\.[^.]+$/, '');
  const job = {project, title, state: 'preparing', error: null, theme, file: dest};
  jobs.set(project, job);
  writeFileSync(join(dir, 'import.json'), JSON.stringify(job) + '\n');
  const child = hideSpawn(process.execPath, [join(root, 'pipeline/footage.mjs'), project, dest, '--uncut', '--theme', theme]);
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
        story.title = title;
        story.footage = {...story.footage, uncut: true};
        writeFileSync(file, JSON.stringify(story, null, 2) + '\n');
        prepareEdit(project);
        job.state = 'ready';
      } catch (error) {
        job.state = 'failed';
        job.error = error.message;
      }
    }
    writeFileSync(join(dir, 'import.json'), JSON.stringify({...job, log: undefined}) + '\n');
  });
  return job;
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
