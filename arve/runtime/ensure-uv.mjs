// uv is the installer contentskills uses for its Python environments. The desktop
// app downloads a single uv binary into .tools/bin when it is not already on PATH,
// so the first-run "Install editing tools" button does not ask anyone to open a terminal.
import {spawnSync} from 'node:child_process';
import {chmodSync, createWriteStream, existsSync, mkdirSync, readdirSync, statSync} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {homedir, tmpdir} from 'node:os';
import {join} from 'node:path';
import {tools} from '../../pipeline/tools.mjs';

const ASSETS = {
  'win32-x64': ['uv-x86_64-pc-windows-msvc.zip', 'uv.exe'],
  'win32-arm64': ['uv-aarch64-pc-windows-msvc.zip', 'uv.exe'],
  'linux-x64': ['uv-x86_64-unknown-linux-gnu.tar.gz', 'uv'],
  'linux-arm64': ['uv-aarch64-unknown-linux-gnu.tar.gz', 'uv'],
  'darwin-x64': ['uv-x86_64-apple-darwin.tar.gz', 'uv'],
  'darwin-arm64': ['uv-aarch64-apple-darwin.tar.gz', 'uv'],
};

const has = command => spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], {windowsHide: true, stdio: 'ignore'}).status === 0;

function findBinary(dir, name) {
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { const found = findBinary(path, name); if (found) return found; }
    else if (entry.name === name) return path;
  }
  return null;
}

async function latestVersion() {
  if (process.env.ARVE_UV_VERSION) return process.env.ARVE_UV_VERSION.replace(/^v/, '');
  const response = await fetch('https://api.github.com/repos/astral-sh/uv/releases/latest', {headers: {'user-agent': 'arve', accept: 'application/vnd.github+json'}});
  if (!response.ok) throw new Error(`Could not look up the uv release (${response.status}).`);
  const body = await response.json();
  return String(body.tag_name || '').replace(/^v/, '');
}

/**
 * Make `uv` runnable from this process. Returns {command, downloaded}.
 * A uv already on PATH is kept. Otherwise the official binary is stored in .tools/bin.
 */
export async function ensureUv(env = process.env) {
  if (has('uv')) return {command: 'uv', downloaded: false};
  const key = `${process.platform}-${process.arch}`;
  const asset = ASSETS[key];
  if (!asset) throw new Error(`No uv build is mapped for ${key}. Install uv from https://docs.astral.sh/uv/ and run setup again.`);
  const [file, bin] = asset;
  const version = await latestVersion();
  const binDir = join(tools, 'bin');
  const dest = join(binDir, bin);
  mkdirSync(binDir, {recursive: true});
  if (!existsSync(dest)) {
    const url = `https://github.com/astral-sh/uv/releases/download/${version}/${file}`;
    const archive = join(tmpdir(), `arve-${file}`);
    const response = await fetch(url, {headers: {'user-agent': 'arve'}});
    if (!response.ok) throw new Error(`Could not download uv (${response.status}) from ${url}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
    const extract = join(tmpdir(), `arve-uv-${version}`);
    mkdirSync(extract, {recursive: true});
    const unpacked = spawnSync('tar', ['-xf', archive, '-C', extract], {windowsHide: true, stdio: 'inherit'});
    if (unpacked.status !== 0) throw new Error('Could not unpack the uv download. tar is required.');
    const found = findBinary(extract, bin);
    if (!found) throw new Error(`The uv archive did not contain ${bin}.`);
    const {copyFileSync} = await import('node:fs');
    copyFileSync(found, dest);
    try { chmodSync(dest, 0o755); } catch { /* Windows */ }
  }
  if (!statSync(dest).isFile()) throw new Error('uv did not land in .tools/bin.');
  const current = env.PATH || env.Path || '';
  const next = `${binDir}${process.platform === 'win32' ? ';' : ':'}${current}`;
  env.PATH = next;
  if (process.platform === 'win32') env.Path = next;
  // uv's default install location, in case a previous step put it in the home directory
  const local = join(homedir(), '.local', 'bin');
  if (existsSync(local)) env.PATH = `${local}${process.platform === 'win32' ? ';' : ':'}${env.PATH}`;
  return {command: dest, downloaded: true};
}
