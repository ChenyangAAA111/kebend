'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kb', {
  load: () => ipcRenderer.invoke('kb:load'),
  save: (data) => ipcRenderer.invoke('kb:save', data),
  exportBackup: (data) => ipcRenderer.invoke('kb:export', data),
  pickImport: () => ipcRenderer.invoke('kb:pick-import'),
  backupNow: (tag) => ipcRenderer.invoke('kb:backup-now', tag),
  openDataFolder: () => ipcRenderer.invoke('kb:open-folder'),
  getInfo: () => ipcRenderer.invoke('kb:info'),
  quit: () => ipcRenderer.invoke('kb:quit')
});