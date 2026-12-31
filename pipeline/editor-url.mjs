// Finds this folder's dashboard address, starting the dashboard when it is not running.
// The dashboard is usually on port 4600, but it moves to the next free port when another
// program has that one, so callers must use this helper instead of a remembered port.
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {root} from './tools.mjs';
import {serverNote, whoIsOn} from '../dashboard/serve.mjs';

const noted = () => { try { return JSON.parse(readFileSync(serverNote, 'utf8')).port; } catch { return null; } };

export async function findDashboardPort() {
  const first = noted();
  for (const port of [first, ...Array.from({length: 20}, (_, i) => 4600 + i)]) if (port && await whoIsOn(port) === 'ours') return port;
  return null;
}

/** Start the dashboard if needed and return its port. */
export async function ensureDashboard() {
  let port = await findDashboardPort();
  if (port) return port;
  spawn(process.execPath, [join(root, 'dashboard/serve.mjs')], {windowsHide: true, cwd: root, detached: true, stdio: 'ignore'}).unref();
  for (let tries = 0; tries < 40 && !port; tries++) {
    await new Promise(done => setTimeout(done, 250));
    port = await findDashboardPort();
  }
  if (!port) throw Error('The dashboard did not start. Run it to see why: npm run dashboard');
  return port;
}

/** Same address `npm run link` prints for the editor home page. */
export async function editorUrl() {
  const port = await ensureDashboard();
  return `http://localhost:${port}/dashboard/`;
}
