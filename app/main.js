'use strict';
const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const fsp = require('fs').promises;
const store = require('./data-layer');
const { registerIpc } = require('./ipc');

const APP_VERSION = '1.0.0';

function dataDir() {
  if (process.env.KB_DATA_DIR) return process.env.KB_DATA_DIR;
  if (app.isPackaged) return path.join(path.dirname(app.getPath('exe')), 'data');
  return path.join(app.getAppPath(), 'data');
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#F4F2EC',
    title: '课业本',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  Menu.setApplicationMenu(null);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

const gotLock = process.env.KB_E2E ? true : app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    store.resolveDirs({ dataDir: dataDir() });
    await fsp.mkdir(dataDir(), { recursive: true });
    registerIpc({ dataDir: dataDir(), appVersion: APP_VERSION });
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}