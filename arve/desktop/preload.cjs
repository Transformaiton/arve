// Bridge for the page served at 127.0.0.1. The page is not given Node.
const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('arveDesktop', {
  checkForUpdates: () => ipcRenderer.invoke('arve-update-check'),
  installUpdate: () => ipcRenderer.invoke('arve-update-install'),
  pickVideo: () => ipcRenderer.invoke('arve-pick-video'),
  pickVideos: () => ipcRenderer.invoke('arve-pick-videos'),
  pickFolder: () => ipcRenderer.invoke('arve-pick-folder'),
  onUpdate: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('arve-update', listener);
    return () => ipcRenderer.removeListener('arve-update', listener);
  },
});
