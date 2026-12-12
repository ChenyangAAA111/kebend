'use strict';
/**
 * 打包前后保护「程序旁的数据目录」。
 * electron-builder 每次打包都会重建 dist\win-unpacked，会把 data\kebend.json 一起删掉。
 * 打包前把 data 目录整份复制到 .data-preserve，打包后再复制回去。
 * 若上一次打包中途失败（快照还在、data 已被清空），下次备份前会自动用快照还原。
 *
 * 用法：node scripts/preserve-data.js backup|restore [dataDir] [snapshotDir]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEFAULT_DATA = path.join(ROOT, '..', 'dist', 'win-unpacked', 'data');
const DEFAULT_SNAPSHOT = path.join(ROOT, '.data-preserve');

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const item of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, item.name);
    const dst = path.join(to, item.name);
    if (item.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

function countFiles(dir) {
  let n = 0;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, item.name);
    if (item.isDirectory()) n += countFiles(p);
    else n += 1;
  }
  return n;
}

function backup(dataDir = DEFAULT_DATA, snapshotDir = DEFAULT_SNAPSHOT) {
  // 上次打包中途失败时，目录已被清空但 postdist 没机会还原：先把残留快照救回来
  let recovered = 0;
  if (!fs.existsSync(dataDir) && fs.existsSync(snapshotDir)) {
    copyDir(snapshotDir, dataDir);
    recovered = countFiles(dataDir);
  }
  if (!fs.existsSync(dataDir)) return { ok: true, skipped: true, reason: 'no-data' };
  fs.rmSync(snapshotDir, { recursive: true, force: true });
  copyDir(dataDir, snapshotDir);
  return { ok: true, files: countFiles(snapshotDir), snapshotDir, recovered };
}

function restore(dataDir = DEFAULT_DATA, snapshotDir = DEFAULT_SNAPSHOT) {
  if (!fs.existsSync(snapshotDir)) return { ok: true, skipped: true, reason: 'no-snapshot' };
  copyDir(snapshotDir, dataDir);
  const files = countFiles(snapshotDir);
  fs.rmSync(snapshotDir, { recursive: true, force: true });
  return { ok: true, files, dataDir };
}

if (require.main === module) {
  const mode = process.argv[2];
  const dataDir = process.argv[3] ? path.resolve(process.argv[3]) : DEFAULT_DATA;
  const snapshotDir = process.argv[4] ? path.resolve(process.argv[4]) : DEFAULT_SNAPSHOT;
  const fn = mode === 'restore' ? restore : backup;
  const r = fn(dataDir, snapshotDir);
  console.log('[preserve-data] ' + mode + ' ' + JSON.stringify(r));
}

module.exports = { backup, restore, DEFAULT_DATA, DEFAULT_SNAPSHOT };