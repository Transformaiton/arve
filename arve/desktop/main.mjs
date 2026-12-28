// ARVE's window. Electron starts the contentskills server as a Node child (no
// terminal) and opens it. User projects are kept outside the install folder.
import {app, BrowserWindow, dialog, ipcMain, shell} from 'electron';
import {spawn} from 'node:child_process';
import {appendFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {applyRuntimePath} from '../runtime/binaries.mjs';
import {persistUserFiles, prepareWorkspace} from './workspace.mjs';

const appRoot = app.getAppPath();
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow = null;
let server = null;
let ownServer = false;
let logFile = null;

function log(line) {
  const text = `[${new Date().toISOString()}] ${line}`;
  console.log(text);
  if (logFile) try { appendFileSync(logFile, text + '\n'); } catch { /* the window still opens */ }
}

function serverEnv() {
  const env = {...process.env};
  delete env.ELECTRON_RUN_AS_NODE;
  applyRuntimePath(env);
  env.ARVE_DESKTOP = '1';
  env.ARVE_SETTINGS = app.isPackaged
    ? join(app.getPath('userData'), 'arve.json')
    : join(appRoot, 'settings', 'arve.json');
  return env;
}

function startServer() {
  const env = serverEnv();
  env.ELECTRON_RUN_AS_NODE = '1';
  const child = spawn(process.execPath, [join(appRoot, 'dashboard', 'serve.mjs')], {
    cwd: appRoot,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  ownServer = true;
  server = child;
  let buffer = '';
  const onData = chunk => {
    const text = String(chunk);
    buffer += text;
    for (const line of text.split(/\r?\n/)) if (line.trim()) log(line.trim());
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('exit', code => { if (ownServer) log(`Editor server stopped (${code}).`); });
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const finish = port => { if (settled) return; settled = true; clearTimeout(timer); resolve(port); };
    const fail = error => { if (settled) return; settled = true; clearTimeout(timer); reject(error); };
    timer = setTimeout(() => fail(new Error('The editor did not start. See the log in the app data folder.')), 30000);
    const look = () => {
      const found = buffer.match(/http:\/\/localhost:(\d+)\//);
      if (!found) return;
      if (/Already running/.test(buffer)) ownServer = false;
      finish(Number(found[1]));
    };
    child.stdout.on('data', look);
    child.stderr.on('data', look);
    child.on('exit', code => {
      look();
      fail(new Error(`The editor stopped before it opened (exit ${code}).`));
    });
  });
}

async function createWindow(port) {
  const icon = join(appRoot, 'arve', 'branding', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'ARVE',
    icon,
    backgroundColor: '#0c0820',
    autoHideMenuBar: true,
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.on('page-title-updated', (event, title) => {
    event.preventDefault();
    mainWindow.setTitle(title.startsWith('ARVE') ? title : `ARVE — ${title}`);
  });
  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    shell.openExternal(url);
    return {action: 'deny'};
  });
  await mainWindow.loadURL(`http://127.0.0.1:${port}/dashboard/`);
}

function sendUpdate(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('arve-update', payload);
}

let updater = null;
async function updaterClient() {
  if (updater) return updater;
  const {autoUpdater} = await import('electron-updater');
  autoUpdater.autoDownload = false;
  autoUpdater.on('update-available', info => sendUpdate({state: 'available', version: info.version}));
  autoUpdater.on('update-not-available', () => sendUpdate({state: 'current', version: app.getVersion()}));
  autoUpdater.on('download-progress', progress => sendUpdate({state: 'downloading', percent: Math.round(progress.percent)}));
  autoUpdater.on('update-downloaded', info => sendUpdate({state: 'ready', version: info.version}));
  autoUpdater.on('error', error => sendUpdate({state: 'error', message: error?.message || 'Update check failed.'}));
  updater = autoUpdater;
  return updater;
}

function wireUpdates() {
  ipcMain.handle('arve-update-check', async () => {
    if (!app.isPackaged) return {state: 'dev'};
    try {
      const client = await updaterClient();
      const result = await client.checkForUpdates();
      const version = result?.updateInfo?.version;
      if (version && version !== app.getVersion()) return {state: 'available', version};
      return {state: 'current', version: app.getVersion()};
    } catch (error) {
      log(`Update check: ${error.message}`);
      return {state: 'error', message: error.message};
    }
  });
  ipcMain.handle('arve-update-install', async () => {
    if (!app.isPackaged) return {ok: false, reason: 'dev'};
    const client = await updaterClient();
    sendUpdate({state: 'downloading', percent: 0});
    await client.downloadUpdate();
    setImmediate(() => client.quitAndInstall(false, true));
    return {ok: true};
  });
}

function wireFiles() {
  ipcMain.handle('arve-pick-video', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import a video',
      properties: ['openFile'],
      filters: [{name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v']}],
    });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle('arve-pick-videos', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import clips',
      properties: ['openFile', 'multiSelections'],
      filters: [{name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v']}],
    });
    return result.canceled ? [] : result.filePaths;
  });
  ipcMain.handle('arve-pick-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import a folder of clips',
      properties: ['openDirectory'],
    });
    return result.canceled ? null : result.filePaths[0];
  });
}

app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } });

app.whenReady().then(async () => {
  mkdirSync(app.getPath('userData'), {recursive: true});
  logFile = join(app.getPath('userData'), 'desktop.log');
  log(`ARVE ${app.getVersion()} ${app.isPackaged ? 'installed' : 'dev'}`);
  if (app.isPackaged) prepareWorkspace(appRoot, app.getPath('userData'));
  wireUpdates();
  wireFiles();
  try {
    const port = await startServer();
    log(`Editor at http://127.0.0.1:${port}/dashboard/`);
    await createWindow(port);
  } catch (error) {
    log(error.stack || error.message);
    dialog.showErrorBox('ARVE could not start', error.message);
    app.quit();
  }
});

app.on('before-quit', () => {
  if (app.isPackaged) { try { persistUserFiles(appRoot, app.getPath('userData')); } catch { /* keep quitting */ } }
  if (ownServer && server && !server.killed) server.kill();
});

app.on('window-all-closed', () => app.quit());
