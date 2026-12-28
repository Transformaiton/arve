#!/usr/bin/env node
// Start a project from recorded footage (a talking head):
//   node pipeline/footage.mjs <project> <video file> [words.json] [--theme <theme>]
// Copies the video in as 1080x1920, finds the face through it, and — if there is no storyboard
// yet — writes a starter one with the theme's base treatment so a video can be made straight away.
// Word timings: pass a words.json ({words: [{text, start, end}]}); without one the clip is transcribed
// locally (pipeline/transcribe.py). For a raw recording, tighten it first: npm run cut (pipeline/cut.mjs).
import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {themePath} from '../library/_shared/themes.js';
import {root} from './check.mjs';
import {effectsPython} from './tools.mjs';
import {DEFAULT_THEME} from './timeline.js';
import {transcribe} from './cut.mjs';

try {
  const args = process.argv.slice(2), themeFlag = args.indexOf('--theme');
  const theme = themeFlag >= 0 ? args.splice(themeFlag, 2)[1] : DEFAULT_THEME;
  const uncutFlag = args.indexOf('--uncut'), uncut = uncutFlag >= 0; if (uncut) args.splice(uncutFlag, 1);
  const [project, video, words] = args;
  if (!/^[a-z0-9-]+$/.test(project || '') || !video) throw Error('Usage: node pipeline/footage.mjs <project> <video file> [words.json] [--theme <theme>] [--uncut]');
  // The clean-up cut (silences, fillers, false starts, -14 LUFS) comes first: footage takes its clean.mp4, never a raw take.
  // --uncut is only for clips that are already edited or too short to cut; it is recorded in the storyboard.
  const clean = join(root, 'projects', project, 'edit', 'clean.mp4');
  if (!uncut && resolve(video) !== clean) throw Error(`Cut the raw take first:\n  npm run cut ${project} ${video}\nthen: npm run footage ${project} projects/${project}/edit/clean.mp4 projects/${project}/edit/words.json\n(Only for a clip that is already edited or too short to cut: add --uncut.)`);
  const dir = join(root, 'projects', project); mkdirSync(dir, {recursive: true});
  const run = (command, args, what) => { if (spawnSync(command, args, {windowsHide: true, stdio: 'inherit'}).status !== 0) throw Error(what + ' failed.'); };
  // Fill a 9:16 frame: scale up to cover, crop the overflow.
  run('ffmpeg', ['-v', 'error', '-y', '-i', resolve(video), '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', join(dir, 'footage.mp4')], 'Preparing the footage');
  fillLetterbox(join(dir, 'footage.mp4'), run);
  const faced = spawnSync(effectsPython(), [join(root, 'pipeline/faces.py'), join(dir, 'footage.mp4'), join(dir, 'faces.json'), join(root, 'library/models/yunet/face_detection_yunet_2026may.onnx')], {windowsHide: true, stdio: 'inherit'});
  if (faced.status !== 0) {
    // A folder of clips can include B-roll with no face. Keep going with an empty track so the edit can still be made.
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', join(dir, 'footage.mp4')], {windowsHide: true, encoding: 'utf8'});
    const duration = Number(JSON.parse(probe.stdout || '{}').format?.duration) || 0;
    writeFileSync(join(dir, 'faces.json'), JSON.stringify({duration, fps: 30, width: 1080, height: 1920, track: [], bounds: {x: 0.3, y: 0.22, w: 0.4, h: 0.35}, noFace: true}));
    console.log('No face found; graphics will use the middle of the frame as the keep-clear area.');
  }
  if (words) copyFileSync(resolve(words), join(dir, 'words.json'));
  else transcribe(join(dir, 'footage.mp4'), join(dir, 'words.json'), {clean: true});      // same listen the quality check uses, so captions match the words
  const faces = JSON.parse(readFileSync(join(dir, 'faces.json'), 'utf8')), file = join(dir, 'storyboard.json');
  // How bright is the picture where the captions sit (a white top, a pale wall)? White letters with no box of their own
  // need a contrast of 3:1, which fails once the background's relative luminance passes 0.3. Measured twice a second on
  // the caption band, and kept in faces.json so `npm run check` can refuse an unreadable caption style before the make.
  const band = spawnSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'footage.mp4'), '-vf', 'fps=2,crop=880:230:100:1440,scale=1:1,format=gray', '-f', 'rawvideo', '-'], {windowsHide: true, maxBuffer: 1 << 24}).stdout ?? Buffer.alloc(0);
  const luminance = [...band].map(g => { const v = g / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  faces.captionBand = {light: luminance.length ? +(luminance.filter(l => l > .3).length / luminance.length).toFixed(2) : 0, samples: luminance.length};
  writeFileSync(join(dir, 'faces.json'), JSON.stringify(faces));
  if (!existsSync(file)) {
    // A neutral starting point that exists in every theme: its first caption style and two text effects.
    const themeDir = join(root, 'library', themePath(theme));
    if (!existsSync(themeDir)) throw Error(`No such theme "${theme}".`);
    const styles = JSON.parse(readFileSync(join(themeDir, 'captions/catalog.json'), 'utf8')).items;
    const captions = (faces.captionBand.light > .15 && styles.find(i => i.backed) || styles[0]).id;      // bright behind the captions: start on a style with its own box
    const hasText = existsSync(join(themeDir, 'text/catalog.json'));
    writeFileSync(file, JSON.stringify({
      title: project, theme, captions, plan: 'plan.json',      // the visual plan comes first (AGENTS.md, "The visual plan"); check requires it
      ...(existsSync(join(root, 'style/profile.json')) ? {style: 'profile'} : {}),      // their own look, when they have one (npm run style)
      footage: {file: 'footage.mp4', duration: faces.duration},
      zooms: [], effects: [], transitions: [],
      overlays: hasText ? [{piece: 'text/corner-labels', start: 0, end: faces.duration, props: {inset: 140, size: 32, top: 248, foot: 1388, topLeft: 'EP. 12\nBEHIND', topRight: 'ONE TAKE', bottomLeft: 'KEEP', bottomRight: 'PT. 01'}}, {piece: 'text/keyword-slam', start: .3, end: Math.min(faces.duration, 2.3), props: {y: 1180, size: 160, color: 'ink'}}] : [],
    }, null, 2) + '\n');
    console.log(`Wrote a starter storyboard: projects/${project}/storyboard.json`);
  }
  if (uncut) {      // record the decision, so `npm run check` accepts a footage project without edit/edl.json
    const storyboard = JSON.parse(readFileSync(file, 'utf8'));
    storyboard.footage = {...storyboard.footage, uncut: true}; writeFileSync(file, JSON.stringify(storyboard, null, 2) + '\n');
  }
  console.log(`Ready. Preview: /pipeline/draft/?project=${project}   Make the video: npm run make ${project}`);
} catch (error) { console.error(error.message); process.exitCode = 1; }

/** A clip that is already 9:16 can still be a wide picture between blank bars. Crop those bars and fill the frame. */
function fillLetterbox(file, run) {
  const frame = file + '.bar.jpg';
  const grabbed = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', file, '-frames:v', '1', frame], {windowsHide: true});
  if (grabbed.status !== 0) return;
  const probe = spawnSync('python3', ['-c', `from PIL import Image
im = Image.open(${JSON.stringify(frame)}).convert('RGB')
w, h = im.size
def blank(y):
    px = [im.getpixel((x, y)) for x in range(0, w, 8)]
    return sum(1 for r, g, b in px if (r + g + b) / 3 > 210) > len(px) * 0.72
rows = [y for y in range(h) if not blank(y)]
if rows and rows[-1] - rows[0] < h * 0.72:
    top, bot = rows[0], rows[-1]
    def avg(y):
        px = [im.getpixel((x, y)) for x in range(0, w, 8)]
        n = len(px)
        return tuple(sum(c[i] for c in px) // n for i in range(3))
    wall = next((im.getpixel((w // 2, y)) for y in range(top + 20, min(h, top + 180)) if sum(im.getpixel((w // 2, y))) > 80), im.getpixel((w // 2, min(h - 1, top + 80))))
    print(top, bot + 1, '%02x%02x%02x' % wall)
`], {encoding: 'utf8', windowsHide: true});
  rmSync(frame, {force: true});
  const band = String(probe.stdout || '').trim().split(/\s+/);
  if (band.length !== 3) return;
  const top = Number(band[0]), height = Number(band[1]) - top;
  if (!(height > 0)) return;
  const tmp = file + '.fill.mp4';
  // Fill the 9:16 frame, then sit the picture low enough that the forehead stays below the app's top bar.
  const filled = file + '.full.mp4';
  run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `crop=iw:${height}:0:${top},scale=-2:2400,crop=1080:1920:(iw-1080)/2:0,crop=1080:1860:0:60,scale=1080:1720`, '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', filled], 'Filling the frame');
  const still = file + '.wall.jpg';
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', filled, '-frames:v', '1', still], {windowsHide: true});
  const wall = spawnSync('python3', ['-c', `from PIL import Image
im = Image.open(${JSON.stringify(still)}).convert('RGB')
print('%02x%02x%02x' % im.getpixel((im.size[0] // 2, 8)))
`], {encoding: 'utf8', windowsHide: true});
  rmSync(still, {force: true});
  const color = String(wall.stdout || '').trim() || band[2];
  run('ffmpeg', ['-v', 'error', '-y', '-i', filled, '-vf', `pad=1080:1920:0:200:0x${color}`, '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', tmp], 'Filling the frame');
  rmSync(filled, {force: true});
  renameSync(tmp, file);
}
