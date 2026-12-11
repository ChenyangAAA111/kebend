'use strict';
/**
 * 数据层：负责数据目录解析、原子写入、每日自动备份、导入导出校验。
 * 不依赖 Electron，除对话框外全部是纯 Node 逻辑，便于测试。
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const SCHEMA_VERSION = 1;

let ctx = { dataDir: '', dataFile: '', backupDir: '' };

function resolveDirs(opts) {
  const base = opts && opts.dataDir;
  ctx.dataDir = base;
  ctx.dataFile = path.join(base, 'kebend.json');
  ctx.backupDir = path.join(base, 'backups');
  return ctx;
}

function dirs() { return ctx; }

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function stamp(d) {
  return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
}

function emptyData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    appVersion: '1.0.0',
    updatedAt: new Date().toISOString(),
    subjects: [],
    tasks: [],
    homework: [],
    grades: [],
    subjectNotes: [],
    chapters: [],
    memos: [],
    issues: [],
    settings: {
      theme: 'system',
      weekStart: 1,
      timeFormat: '24',
      showWeekStrip: true,
      gpaScheme: null,
      lastView: 'home',
      noticeMutedOn: '',
      categories: [
        { id: 'personal', name: '个人', color: '#5AA9BE' },
        { id: 'exam', name: '考试', color: '#E0554C' }
      ]
    }
  };
}

/** 校验导入文件的结构，返回 {ok, error, data} */
function validateData(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: '文件内容不是一个对象' };
  }
  if (typeof obj.schemaVersion !== 'number') {
    return { ok: false, error: '缺少 schemaVersion 字段' };
  }
  if (obj.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: '备份来自更高版本（schemaVersion ' + obj.schemaVersion + '），请升级程序后再导入' };
  }
  const arrays = ['subjects', 'tasks', 'homework', 'grades', 'subjectNotes', 'chapters', 'memos'];
  for (const k of arrays) {
    if (!Array.isArray(obj[k])) return { ok: false, error: k + ' 字段不是数组' };
  }
  for (const s of obj.subjects) {
    if (!s || typeof s.id !== 'string' || typeof s.name !== 'string') {
      return { ok: false, error: 'subjects 中存在缺少 id 或 name 的记录' };
    }
  }
  for (const t of obj.tasks) {
    if (!t || typeof t.id !== 'string' || typeof t.title !== 'string' || typeof t.date !== 'string') {
      return { ok: false, error: 'tasks 中存在缺少 id、title 或 date 的记录' };
    }
  }
  const base = emptyData();
  const merged = Object.assign({}, base, obj);
  merged.settings = Object.assign({}, base.settings, obj.settings || {});
  if (!Array.isArray(merged.settings.categories) || !merged.settings.categories.length) {
    merged.settings.categories = base.settings.categories;
  }
  if (!Array.isArray(merged.issues)) merged.issues = [];
  if (typeof merged.settings.noticeMutedOn !== 'string') merged.settings.noticeMutedOn = '';
  merged.schemaVersion = SCHEMA_VERSION;
  return { ok: true, data: merged };
}

async function writeData(data) {
  await fsp.mkdir(ctx.dataDir, { recursive: true });
  const tmp = ctx.dataFile + '.tmp';
  const text = JSON.stringify(data, null, 2);
  await fsp.writeFile(tmp, text, 'utf8');
  JSON.parse(await fsp.readFile(tmp, 'utf8')); // 写后立刻校验，防止写出半个文件
  await fsp.rename(tmp, ctx.dataFile);
  return new Date().toISOString();
}

/** 手动备份：把当前数据文件复制进 backups，供导入前留档 */
async function backupCopy(tag) {
  try {
    await fsp.mkdir(ctx.backupDir, { recursive: true });
    if (!fs.existsSync(ctx.dataFile)) return null;
    const d = new Date();
    const name = 'kebend-' + stamp(d) + '-' + (tag || 'copy') + '-' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + '.json';
    const dest = path.join(ctx.backupDir, name);
    await fsp.copyFile(ctx.dataFile, dest);
    const files = (await fsp.readdir(ctx.backupDir))
      .filter(f => f.indexOf('-before-import-') >= 0)
      .sort();
    while (files.length > 5) await fsp.unlink(path.join(ctx.backupDir, files.shift()));
    return dest;
  } catch (e) { return null; }
}

async function latestBackup() {
  try {
    const files = (await fsp.readdir(ctx.backupDir))
      .filter(f => /^kebend-\d{8}\.json$/.test(f))
      .sort();
    if (!files.length) return null;
    return path.join(ctx.backupDir, files[files.length - 1]);
  } catch (e) {
    return null;
  }
}

async function rotateBackups() {
  try {
    const files = (await fsp.readdir(ctx.backupDir))
      .filter(f => /^kebend-\d{8}\.json$/.test(f))
      .sort();
    while (files.length > 10) {
      const rm = files.shift();
      await fsp.unlink(path.join(ctx.backupDir, rm));
    }
  } catch (e) { /* 目录不存在时忽略 */ }
}

/** 每天第一份写入前，把现有数据复制进 backups */
async function ensureDailyBackup() {
  try {
    await fsp.mkdir(ctx.backupDir, { recursive: true });
    const file = path.join(ctx.backupDir, 'kebend-' + stamp(new Date()) + '.json');
    if (!fs.existsSync(file) && fs.existsSync(ctx.dataFile)) {
      await fsp.copyFile(ctx.dataFile, file);
    }
    await rotateBackups();
  } catch (e) { /* 备份失败不影响主流程 */ }
}

async function loadData() {
  await fsp.mkdir(ctx.dataDir, { recursive: true });
  try {
    const raw = await fsp.readFile(ctx.dataFile, 'utf8');
    const data = JSON.parse(raw);
    const v = validateData(data);
    if (!v.ok) throw new Error(v.error);
    return { data: v.data, dataPath: ctx.dataFile, warning: null };
  } catch (e) {
    if (e.code === 'ENOENT') {
      const data = emptyData();
      await writeData(data);
      return { data, dataPath: ctx.dataFile, warning: null };
    }
    // 文件存在但读不出来：保留原文件、尝试用最近备份
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const corrupt = ctx.dataFile + '.corrupt-' + ts;
    try { await fsp.rename(ctx.dataFile, corrupt); } catch (_) {}
    const backup = await latestBackup();
    if (backup) {
      try {
        const data = JSON.parse(await fsp.readFile(backup, 'utf8'));
        const v = validateData(data);
        if (v.ok) {
          await writeData(v.data);
          return {
            data: v.data, dataPath: ctx.dataFile,
            warning: '数据文件损坏，已从备份 ' + path.basename(backup) + ' 恢复；原文件已保留为 ' + path.basename(corrupt)
          };
        }
      } catch (_) {}
    }
    const data = emptyData();
    await writeData(data);
    return {
      data, dataPath: ctx.dataFile,
      warning: '数据文件损坏且没有可用备份，已新建空数据；原文件已保留为 ' + path.basename(corrupt)
    };
  }
}

async function fileInfo() {
  let sizeKB = 0;
  try {
    const st = await fsp.stat(ctx.dataFile);
    sizeKB = Math.round(st.size / 1024 * 10) / 10;
  } catch (e) { sizeKB = 0; }
  return { dataPath: ctx.dataFile, sizeKB };
}

module.exports = {
  SCHEMA_VERSION,
  resolveDirs,
  dirs,
  emptyData,
  validateData,
  writeData,
  loadData,
  backupCopy,
  ensureDailyBackup,
  latestBackup,
  fileInfo
};