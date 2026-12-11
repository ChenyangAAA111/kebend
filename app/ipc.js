'use strict';
/**
 * IPC 注册：主进程与端到端测试共用同一套实现，避免测试走另一条假路径。
 */
const { ipcMain, dialog, shell } = require('electron');
const fsp = require('fs').promises;
const fs = require('fs');
const store = require('./data-layer');

function pad(n) { return n < 10 ? '0' + n : '' + n; }

function registerIpc(opts) {
  const dataDir = opts && opts.dataDir;
  const appVersion = (opts && opts.appVersion) || '1.0.0';

  ipcMain.handle('kb:load', async () => {
    store.resolveDirs({ dataDir: dataDir });
    return store.loadData();
  });

  ipcMain.handle('kb:save', async (_e, data) => {
    try {
      const savedAt = await store.writeData(data);
      await store.ensureDailyBackup();
      return { ok: true, savedAt };
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  });

  ipcMain.handle('kb:export', async (_e, data) => {
    try {
      const d = new Date();
      const name = '课业本备份-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
      const r = await dialog.showSaveDialog({
        title: '导出备份',
        defaultPath: name,
        filters: [{ name: 'JSON 备份', extensions: ['json'] }]
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      await fsp.writeFile(r.filePath, JSON.stringify(data, null, 2), 'utf8');
      return { ok: true, path: r.filePath };
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  });

  ipcMain.handle('kb:pick-import', async () => {
    try {
      const r = await dialog.showOpenDialog({
        title: '选择备份文件',
        properties: ['openFile'],
        filters: [{ name: 'JSON 备份', extensions: ['json'] }]
      });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      const raw = await fsp.readFile(r.filePaths[0], 'utf8');
      let obj;
      try {
        obj = JSON.parse(raw);
      } catch (e) {
        return { ok: false, error: '文件不是合法的 JSON，无法解析' };
      }
      const v = store.validateData(obj);
      if (!v.ok) return { ok: false, error: v.error };
      return { ok: true, data: v.data, path: r.filePaths[0] };
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  });

  ipcMain.handle('kb:backup-now', async (_e, tag) => {
    const p = await store.backupCopy(tag || 'manual');
    return { ok: !!p, path: p || '' };
  });

  ipcMain.handle('kb:open-folder', async () => {
    const d = store.dirs();
    await fsp.mkdir(d.dataDir, { recursive: true });
    await shell.openPath(d.dataDir);
    return { ok: true, path: d.dataDir };
  });

  ipcMain.handle('kb:info', async () => {
    const info = await store.fileInfo();
    const d = store.dirs();
    return {
      appVersion: appVersion,
      dataDir: d.dataDir,
      dataFile: d.dataFile,
      dataPath: info.dataPath,
      sizeKB: info.sizeKB,
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome
    };
  });

  ipcMain.handle('kb:quit', () => {
    const { app } = require('electron');
    app.quit();
  });
}

module.exports = { registerIpc };