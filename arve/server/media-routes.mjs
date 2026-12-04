// Your videos, learned styles, "edit it for me", and export sizes.
import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';
import {bundledBinaries} from '../runtime/binaries.mjs';
import {readSettings, writeSettings} from '../providers/store.mjs';
import {editorCommand} from '../providers/edit.mjs';
import {importVideo, insideFolders, listVideos, openVideoProject} from '../media/videos.mjs';
import {jobState, startJob} from './jobs.mjs';

const PRESETS = {
  '9:16': {width: 1080, height: 1920, label: 'TikTok, Reels, Shorts'},
  '4:5': {width: 1080, height: 1350, label: 'Instagram portrait'},
  '1:1': {width: 1080, height: 1080, label: 'Square'},
  '16:9': {width: 1920, height: 1080, label: 'YouTube'},
};

function styleList() {
  const themes = JSON.parse(readFileSync(join(root, 'library', 'themes', 'index.json'), 'utf8'));
  const dir = join(root, 'style', 'references');
  const learned = [];
  if (existsSync(dir)) for (const name of readdirSync(dir)) {
    const file = join(dir, name, 'style.json');
    if (!existsSync(file)) continue;
    let title = name;
    try { title = JSON.parse(readFileSync(file, 'utf8')).name || name; } catch { /* folder name */ }
    learned.push({id: name, title, learned: true});
  }
  return {themes: themes.map(id => ({id, title: id.replaceAll('-', ' '), learned: false})), learned};
}

function allowedFile(file) {
  const {folders} = listVideos(readSettings().videoFolders);
  if (!insideFolders(file, folders)) throw new Error('That video is not in one of your video folders. Import it first.');
  return file;
}

/** Returns true when this request was answered. */
export async function handleMediaApi(req, res, path, send, readJson) {
  if (req.method === 'GET' && path === '/api/arve/videos') {
    send(res, 200, listVideos(readSettings().videoFolders));
    return true;
  }
  if (req.method === 'GET' && path === '/api/arve/styles') {
    send(res, 200, styleList());
    return true;
  }
  if (req.method === 'GET' && path === '/api/arve/jobs') {
    const id = new URL(req.url, 'http://x').searchParams.get('id') || 'edit';
    send(res, 200, jobState(id));
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/videos/import') {
    const body = await readJson(req);
    const dest = importVideo(String(body.path || ''));
    send(res, 200, {path: dest, ...listVideos(readSettings().videoFolders)});
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/videos/folders') {
    const body = await readJson(req);
    const folder = String(body.path || '');
    if (!existsSync(folder)) throw new Error('That folder does not exist.');
    const current = readSettings();
    const videoFolders = [...new Set([...(current.videoFolders ?? []), folder])];
    writeSettings({...current, videoFolders});
    send(res, 200, listVideos(videoFolders));
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/videos/open') {
    const body = await readJson(req);
    send(res, 200, openVideoProject(allowedFile(String(body.path || '')), {theme: body.theme || 'modern', style: body.style || ''}));
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/edit') {
    const body = await readJson(req);
    const theme = /^[a-z0-9-]+$/.test(body.theme || '') ? body.theme : 'modern';
    const style = /^[A-Za-z0-9_-]+$/.test(body.style || '') ? body.style : '';
    let project = /^[a-z0-9-]+$/.test(body.project || '') ? body.project : '';
    if (!project) project = openVideoProject(allowedFile(String(body.path || '')), {theme, style}).project;
    if (!existsSync(join(root, 'projects', project, 'storyboard.json'))) throw new Error('Open the video on the timeline first.');
    const where = Number.isFinite(Number(body.start)) && Number.isFinite(Number(body.end))
      ? `Change only the part from ${Number(body.start)} seconds to ${Number(body.end)} seconds.`
      : 'Edit the whole video.';
    const task = [
      'The user pressed Edit it for me. That press is their approval to make the video.',
      `Project: projects/${project}. Theme: ${theme}.`,
      style ? `Apply the learned style "${style}" (style/references/${style}/style.json) on top of that theme.` : '',
      where,
      `Follow skills/make-video/SKILL.md. If this is a raw take, cut it first. Build the storyboard in that theme from what they actually say. Then run npm run approve ${project} and npm run make ${project}.`,
      'If something you need is not in the video or the message, ask in your reply and do not invent it.',
    ].filter(Boolean).join('\n');
    let spec;
    try { spec = editorCommand(task); }
    catch (error) { send(res, 501, {error: error.message, project}); return true; }
    send(res, 202, {...startJob('edit', spec.command, spec.args, {cwd: root}), project, url: `/pipeline/review/?project=${project}`});
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/styles/import') {
    const body = await readJson(req);
    const source = String(body.url || body.path || '').trim();
    const name = String(body.name || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    if (!source) throw new Error('Paste a link or choose a video to learn from.');
    const cookies = String(body.cookies || readSettings().styleCookies || '').trim();
    if (cookies && !['chrome', 'edge', 'firefox', 'safari', 'brave'].includes(cookies)) throw new Error('The browser for the login has to be chrome, edge, firefox, safari, or brave.');
    if (cookies) writeSettings({...readSettings(), styleCookies: cookies});
    const args = [join(root, 'pipeline', 'style.mjs'), 'from', source, ...(name ? ['--name', name] : []), ...(cookies ? ['--cookies', cookies] : [])];
    send(res, 202, startJob('style', process.execPath, args, {cwd: root}));
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/providers/install') {
    const body = await readJson(req);
    if (body.id === 'grok-cli') {
      send(res, 200, {ok: false, detail: 'Grok in the browser and Grok inside Cursor do not edit videos here. Install the Grok program on this PC and sign in once. ARVE will find it. This version does not download that program for you.'});
      return true;
    }
    if (body.id !== 'codex-cli') throw new Error('That connection is installed by hand.');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    send(res, 202, startJob('install', npm, ['install', '-g', '@openai/codex'], {cwd: root, shell: process.platform === 'win32'}));
    return true;
  }
  if (req.method === 'POST' && path === '/api/arve/export') {
    const body = await readJson(req);
    const preset = PRESETS[body.preset];
    if (!preset) throw new Error('Pick a format: 9:16, 4:5, 1:1, or 16:9.');
    const project = String(body.project || '');
    if (!/^[a-z0-9-]+$/.test(project)) throw new Error('Open a project first.');
    const source = ['final.mp4', 'cut.mp4'].map(name => join(root, 'projects', project, 'out', name)).find(file => existsSync(file));
    if (!source) throw new Error('Render the video first. Export uses the finished picture.');
    const ffmpeg = bundledBinaries().ffmpeg || 'ffmpeg';
    const safe = body.preset.replace(':', 'x');
    const target = join(root, 'projects', project, 'out', `export-${safe}.mp4`);
    const filter = `scale=${preset.width}:${preset.height}:force_original_aspect_ratio=increase,crop=${preset.width}:${preset.height}`;
    const result = spawnSync(ffmpeg, ['-y', '-i', source, '-vf', filter, '-c:a', 'copy', target], {encoding: 'utf8'});
    if (result.status !== 0) throw new Error((result.stderr || 'Export failed').trim().split('\n').slice(-3).join(' ').slice(0, 400));
    send(res, 200, {file: `projects/${project}/out/export-${safe}.mp4`, preset: body.preset, label: preset.label, url: `/projects/${project}/out/export-${safe}.mp4`});
    return true;
  }
  return false;
}
