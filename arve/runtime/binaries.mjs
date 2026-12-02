// Bundled ffmpeg and ffprobe. The desktop app puts them on PATH before the
// editor starts, so a Windows install does not need a separate ffmpeg.
// ARVE_FFMPEG / ARVE_FFPROBE replace the bundled files (a full GPL or LGPL build).
import {createRequire} from 'node:module';
import {chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, statSync, symlinkSync, unlinkSync} from 'node:fs';
import {delimiter, join} from 'node:path';
import {tmpdir} from 'node:os';

const require = createRequire(import.meta.url);

function fromPackage(name, pick) {
  try {
    const found = pick(require(name));
    return typeof found === 'string' && existsSync(found) ? found : null;
  } catch {
    return null;
  }
}

/** Absolute paths of the binaries this install can ship, or null when absent. */
export function bundledBinaries() {
  return {
    ffmpeg: process.env.ARVE_FFMPEG || fromPackage('ffmpeg-static', mod => (typeof mod === 'string' ? mod : mod?.path)),
    ffprobe: process.env.ARVE_FFPROBE || fromPackage('ffprobe-static', mod => mod?.path || (typeof mod === 'string' ? mod : null)),
  };
}

function pointAt(src, dest) {
  try {
    const current = lstatSync(dest);
    if (current.isSymbolicLink() || current.size !== statSync(src).size) unlinkSync(dest);
    else return;
  } catch { /* not there yet */ }
  try { symlinkSync(src, dest); }
  catch { copyFileSync(src, dest); }
  try { chmodSync(dest, 0o755); } catch { /* Windows */ }
}

/** A directory that contains ffmpeg(.exe) and ffprobe(.exe). */
export function runtimeBinDir() {
  const dir = join(tmpdir(), 'arve-bin');
  mkdirSync(dir, {recursive: true});
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const bins = bundledBinaries();
  for (const name of ['ffmpeg', 'ffprobe']) if (bins[name]) pointAt(bins[name], join(dir, name + suffix));
  return dir;
}

/** Prepend the bundled binaries to env.PATH. Returns what was found. */
export function applyRuntimePath(env = process.env) {
  const dir = runtimeBinDir();
  const current = env.PATH || env.Path || '';
  const next = `${dir}${delimiter}${current}`;
  env.PATH = next;
  if (process.platform === 'win32') env.Path = next;
  return {dir, ...bundledBinaries()};
}
