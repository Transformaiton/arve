// Start the dashboard again after an update, then stop the old process.
//   node pipeline/relaunch.mjs <port> <pid>
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {root} from './tools.mjs';

const port = process.argv[2] || '4600';
const pid = Number(process.argv[3]);
await sleep(800);
const child = spawn(process.execPath, ['dashboard/serve.mjs', port], {windowsHide: true, cwd: root, detached: true, stdio: 'ignore'});
child.unref();
if (pid) { try { process.kill(pid); } catch { /* already gone */ } }
