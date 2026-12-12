'use strict';
/**
 * 把「修改日志」导出成可随交付包分发的 Markdown，
 * 并生成一个只保留日志、不含个人学习数据的种子数据文件。
 * 用法：node scripts/export-issues.js [数据文件] [输出目录]
 */
const fs = require('fs');
const path = require('path');

const MODULE_NAMES = {
  home: '首页总览',
  planner: '计划表',
  study: '学习',
  memo: '备忘录',
  log: '修改日志',
  settings: '数据与设置',
  all: '全局'
};

function emptySeed() {
  return {
    schemaVersion: 1,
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
        { id: 'exam', name: '考试', color: '#B4463C' }
      ]
    }
  };
}

/** 只带走 logs：清空个人数据，保留 issues 与基础设置 */
function seedFromData(data, updatedAt) {
  const seed = emptySeed();
  seed.issues = Array.isArray(data.issues) ? JSON.parse(JSON.stringify(data.issues)) : [];
  seed.updatedAt = updatedAt || new Date().toISOString();
  return seed;
}

/** 生成 Markdown 表格；空日志也返回一段可读说明 */
function toMarkdown(data) {
  const issues = Array.isArray(data.issues) ? data.issues.slice() : [];
  issues.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const open = issues.filter((x) => x.status !== 'fixed').length;
  const lines = [];
  lines.push('# 课业本 · 修改日志');
  lines.push('');
  lines.push('开发过程中记录的问题与修复情况，与程序内「05 修改日志」页面内容一致。');
  lines.push('');
  lines.push('- 记录总数：' + issues.length + ' 条');
  lines.push('- 已修复：' + (issues.length - open) + ' 条');
  lines.push('- 待修复：' + open + ' 条');
  lines.push('');
  if (issues.length === 0) {
    lines.push('（暂无记录）');
    lines.push('');
    return lines.join('\n');
  }
  lines.push('| # | 时间 | 模块 | 问题 | 状态 | 修复说明 |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  issues.forEach((it, i) => {
    const mod = MODULE_NAMES[it.module] || it.module || '';
    const status = it.status === 'fixed' ? '已修复' : '待修复';
    lines.push(
      '| ' + (i + 1) + ' | ' + cell(it.at) + ' | ' + cell(mod) + ' | ' + cell(it.text) + ' | ' + status + ' | ' + cell(it.fixNote) + ' |'
    );
  });
  lines.push('');
  return lines.join('\n');
}

function cell(v) {
  return String(v == null ? '' : v)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

function run(dataFile, outDir) {
  const raw = fs.readFileSync(dataFile, 'utf8');
  const data = JSON.parse(raw);
  const md = toMarkdown(data);
  const seed = seedFromData(data);
  fs.mkdirSync(outDir, { recursive: true });
  const mdPath = path.join(outDir, '修改日志.md');
  const seedPath = path.join(outDir, 'kebend.json');
  fs.writeFileSync(mdPath, md, 'utf8');
  fs.writeFileSync(seedPath, JSON.stringify(seed, null, 2), 'utf8');
  return { mdPath, seedPath, count: seed.issues.length };
}

if (require.main === module) {
  const dataFile = process.argv[2] || path.join(__dirname, '..', '..', 'dist', 'win-unpacked', 'data', 'kebend.json');
  const outDir = process.argv[3] || path.join(__dirname, '..', '.issues-export');
  const r = run(dataFile, outDir);
  console.log('[export-issues] ' + JSON.stringify(r));
}

module.exports = { toMarkdown, seedFromData, emptySeed, run, MODULE_NAMES };