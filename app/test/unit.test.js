'use strict';
/**
 * 单元测试：日期工具、业务计算、数据层（原子写入 / 备份 / 损坏恢复 / 导入校验）
 * 运行：npm test
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const D = require('../src/core/date');
const C = require('../src/core/calc');
const store = require('../data-layer');
const preserve = require('../scripts/preserve-data');
const exportIssues = require('../scripts/export-issues');
const verifyZip = require('../scripts/verify-zip');

function tmpDir(tag) {
  const d = path.join(os.tmpdir(), 'kebend-test-' + tag + '-' + Date.now() + '-' + Math.random().toString(16).slice(2, 8));
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/* ================= 日期 ================= */
test('date: todayStr 是 YYYY-MM-DD', () => {
  assert.match(D.todayStr(), /^\d{4}-\d{2}-\d{2}$/);
});

test('date: addDays 跨月跨年正确', () => {
  assert.strictEqual(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(D.addDays('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(D.addDays('2024-02-28', 1), '2024-02-29');
  assert.strictEqual(D.addDays('2026-01-01', -1), '2025-12-31');
});

test('date: weekday 与 diffDays', () => {
  assert.strictEqual(D.weekday('2026-12-11'), 5); // 周五
  assert.strictEqual(D.diffDays('2026-12-11', '2026-12-01'), 10);
  assert.strictEqual(D.diffDays('2026-12-01', '2026-12-11'), -10);
});

test('date: monthGrid 固定 42 格且首格与周起始对齐', () => {
  const grid = D.monthGrid(2026, 12, 1); // 2026-12-01 是周二
  assert.strictEqual(grid.length, 42);
  assert.strictEqual(D.weekday(grid[0].date), 1); // 周一起始 → 首格是周一
  assert.strictEqual(grid.filter(c => c.inMonth).length, 31);
  assert.strictEqual(grid[0].date, '2026-11-30');
  const sun = D.monthGrid(2026, 12, 0);
  assert.strictEqual(D.weekday(sun[0].date), 0);
});

test('date: weekDays 一周七天、周一/周日起始都对', () => {
  const mon = D.weekDays('2026-12-11', 1);
  assert.strictEqual(mon.length, 7);
  assert.strictEqual(mon[0], '2026-12-07');
  assert.strictEqual(mon[6], '2026-12-13');
  const sun = D.weekDays('2026-12-11', 0);
  assert.strictEqual(sun[0], '2026-12-06');
});

test('date: timeLabel 24/12 小时与全天', () => {
  assert.strictEqual(D.timeLabel('', '', '24'), '全天');
  assert.strictEqual(D.timeLabel('14:30', '16:00', '24'), '14:30–16:00');
  assert.strictEqual(D.timeLabel('14:30', '16:00', '12'), '下午2:30–下午4:00');
  assert.strictEqual(D.timeLabel('09:05', '', '12'), '上午9:05');
  assert.strictEqual(D.timeLabel('00:10', '', 12), '上午12:10');
});

test('date: 分钟换算与 24 点截断', () => {
  assert.strictEqual(D.minutes('08:30'), 510);
  assert.strictEqual(D.hhmm(510), '08:30');
  assert.strictEqual(D.hhmm(1440), '23:59');
  assert.strictEqual(D.addMinutes('23:50', 20), '23:59');
});

test('date: formatCN', () => {
  assert.strictEqual(D.formatCN('2026-12-11'), '12月11日 星期五');
});

/* ================= 业务计算 ================= */
test('calc: 加权均分按学分/权重折算', () => {
  const r = C.weightedAverage([
    { fullScore: 100, score: 80, weight: 1 },
    { fullScore: 100, score: 100, weight: 1 }
  ]);
  assert.strictEqual(r.avg, 90);
  assert.strictEqual(r.count, 2);
});

test('calc: 不同满分折算成百分制', () => {
  const r = C.weightedAverage([
    { fullScore: 50, score: 45, weight: 1 },
    { fullScore: 20, score: 16, weight: 1 }
  ]);
  assert.strictEqual(r.avg, 85);
});

test('calc: 非法记录被跳过，全非法返回 null', () => {
  const r = C.weightedAverage([
    { fullScore: 0, score: 10, weight: 1 },
    { fullScore: 100, score: 90, weight: 0 },
    { fullScore: 100, score: 90, weight: 1 }
  ]);
  assert.strictEqual(r.avg, 90);
  assert.strictEqual(C.weightedAverage([]).avg, null);
  assert.strictEqual(C.weightedAverage([{ fullScore: 100, score: 'x', weight: 1 }]).avg, null);
});

test('calc: 绩点分段边界', () => {
  assert.strictEqual(C.gradePoint(90), 4.0);
  assert.strictEqual(C.gradePoint(89.9), 3.7);
  assert.strictEqual(C.gradePoint(85), 3.7);
  assert.strictEqual(C.gradePoint(82), 3.3);
  assert.strictEqual(C.gradePoint(78), 3.0);
  assert.strictEqual(C.gradePoint(75), 2.7);
  assert.strictEqual(C.gradePoint(72), 2.3);
  assert.strictEqual(C.gradePoint(68), 2.0);
  assert.strictEqual(C.gradePoint(64), 1.5);
  assert.strictEqual(C.gradePoint(60), 1.0);
  assert.strictEqual(C.gradePoint(59.9), 0);
  assert.strictEqual(C.gradePoint(null), null);
});

test('calc: 学期绩点按学分加权，缺学分学科不计入', () => {
  const subjects = [{ id: 'a', credits: 3 }, { id: 'b', credits: 1 }, { id: 'c', credits: 0 }];
  const grades = {
    a: [{ fullScore: 100, score: 90, weight: 1 }], // 4.0
    b: [{ fullScore: 100, score: 60, weight: 1 }], // 1.0
    c: [{ fullScore: 100, score: 100, weight: 1 }] // 无学分，忽略
  };
  assert.strictEqual(C.termGPA(subjects, grades), (4.0 * 3 + 1.0 * 1) / 4);
  assert.strictEqual(C.termGPA([{ id: 'x', credits: 0 }], { x: [] }), null);
});

test('calc: 进度在无章节时为 null，有章节四舍五入', () => {
  assert.deepStrictEqual(C.progress([]), { done: 0, total: 0, pct: null });
  assert.deepStrictEqual(C.progress([{ done: true }, { done: false }, { done: false }]), { done: 1, total: 3, pct: 33 });
});

test('calc: counts 统计各模块条数', () => {
  const c = C.counts({ subjects: [1], tasks: [1, 2], homework: [], grades: [1], subjectNotes: [1, 2, 3], chapters: [], memos: [1] });
  assert.deepStrictEqual(c, { subjects: 1, tasks: 2, homework: 0, grades: 1, subjectNotes: 3, chapters: 0, memos: 1, issues: 0 });
  assert.strictEqual(C.counts({ issues: [1, 2] }).issues, 2);
});

/* ================= 数据层 ================= */
test('data-layer: emptyData 结构完整、类型一致', () => {
  const d = store.emptyData();
  assert.strictEqual(d.schemaVersion, 1);
  ['subjects', 'tasks', 'homework', 'grades', 'subjectNotes', 'chapters', 'memos', 'issues'].forEach(k => {
    assert.ok(Array.isArray(d[k]), k + ' 应为数组');
  });
  assert.strictEqual(d.settings.timeFormat, '24');
  assert.strictEqual(d.settings.weekStart, 1);
  assert.ok(Array.isArray(d.settings.categories));
});

test('data-layer: 旧数据文件缺 issues 字段时补空数组，已有记录原样保留', () => {
  const legacy = {
    schemaVersion: 1, subjects: [], tasks: [], homework: [], grades: [],
    subjectNotes: [], chapters: [], memos: []
  };
  const v1 = store.validateData(legacy);
  assert.strictEqual(v1.ok, true, '旧文件应仍可导入');
  assert.ok(Array.isArray(v1.data.issues), 'issues 应补成数组');
  assert.strictEqual(v1.data.issues.length, 0);

  const withLogs = Object.assign({}, legacy, {
    issues: [{ id: 'g1', at: '2026-12-11 22:50', module: 'planner', text: '周视图时间轴不全', status: 'fixed', fixNote: '改成 0-24 点' }]
  });
  const v2 = store.validateData(withLogs);
  assert.strictEqual(v2.ok, true);
  assert.strictEqual(v2.data.issues.length, 1);
  assert.strictEqual(v2.data.issues[0].status, 'fixed');
});

test('data-layer: 写读往返一致，且不留下 .tmp', async () => {
  const dir = tmpDir('roundtrip');
  const ctx = store.resolveDirs({ dataDir: dir });
  const data = store.emptyData();
  data.subjects.push({ id: 's1', name: '电路原理' });
  data.tasks.push({ id: 't1', title: '第一章作业', date: '2026-12-11' });
  await store.writeData(data);

  assert.ok(fs.existsSync(ctx.dataFile));
  assert.ok(!fs.existsSync(ctx.dataFile + '.tmp'), '临时文件应已改名');
  const raw = JSON.parse(fs.readFileSync(ctx.dataFile, 'utf8'));
  assert.strictEqual(raw.subjects[0].name, '电路原理');

  const r = await store.loadData();
  assert.strictEqual(r.warning, null);
  assert.strictEqual(r.data.tasks[0].title, '第一章作业');
  assert.strictEqual(r.dataPath, ctx.dataFile);
});

test('data-layer: 首次启动无文件时自动建空数据', async () => {
  const dir = tmpDir('firstrun');
  const ctx = store.resolveDirs({ dataDir: dir });
  const r = await store.loadData();
  assert.strictEqual(r.data.subjects.length, 0);
  assert.ok(fs.existsSync(ctx.dataFile));
});

test('data-layer: 每日备份只建一份，轮转最多 10 份', async () => {
  const dir = tmpDir('backup');
  const ctx = store.resolveDirs({ dataDir: dir });
  await store.writeData(store.emptyData());
  await store.ensureDailyBackup();
  await store.ensureDailyBackup();
  const daily = fs.readdirSync(ctx.backupDir).filter(f => /^kebend-\d{8}\.json$/.test(f));
  assert.strictEqual(daily.length, 1);

  // 伪造 11 份历史日备份，再触发轮转
  for (let i = 1; i <= 11; i++) {
    fs.writeFileSync(path.join(ctx.backupDir, 'kebend-2026010' + (i % 10) + '.json'), '{}');
  }
  await store.ensureDailyBackup();
  const after = fs.readdirSync(ctx.backupDir).filter(f => /^kebend-\d{8}\.json$/.test(f));
  assert.ok(after.length <= 10, '日备份不应超过 10 份，实际 ' + after.length);
});

test('data-layer: 数据文件损坏时从最近备份恢复并保留原文件', async () => {
  const dir = tmpDir('corrupt');
  const ctx = store.resolveDirs({ dataDir: dir });
  const data = store.emptyData();
  data.memos.push({ id: 'm1', title: '重要备忘', content: '不能丢' });
  await store.writeData(data);
  await store.ensureDailyBackup();

  fs.writeFileSync(ctx.dataFile, '{ 这不是 JSON', 'utf8');
  const r = await store.loadData();

  assert.ok(r.warning && r.warning.indexOf('损坏') >= 0, '应给出恢复提示');
  assert.strictEqual(r.data.memos.length, 1);
  assert.strictEqual(r.data.memos[0].title, '重要备忘');
  const kept = fs.readdirSync(dir).filter(f => f.indexOf('.corrupt-') > 0);
  assert.strictEqual(kept.length, 1, '损坏文件应改名保留');
  // 恢复后主文件应已重写为合法 JSON
  assert.ok(JSON.parse(fs.readFileSync(ctx.dataFile, 'utf8')).memos.length === 1);
});

test('data-layer: 无备份且损坏时给出空数据与提示', async () => {
  const dir = tmpDir('corrupt2');
  store.resolveDirs({ dataDir: dir });
  fs.writeFileSync(path.join(dir, 'kebend.json'), 'not json at all');
  const r = await store.loadData();
  assert.strictEqual(r.data.subjects.length, 0);
  assert.ok(r.warning.indexOf('没有可用备份') >= 0);
});

test('data-layer: validateData 拒绝坏结构', () => {
  assert.strictEqual(store.validateData(null).ok, false);
  assert.strictEqual(store.validateData([]).ok, false);
  assert.strictEqual(store.validateData({ tasks: [] }).ok, false);
  assert.strictEqual(store.validateData({ schemaVersion: 99 }).ok, false);
  assert.strictEqual(store.validateData({ schemaVersion: 1, subjects: [], tasks: [{}] }).ok, false);
  assert.strictEqual(store.validateData({ schemaVersion: 1, subjects: [{ id: 1, name: 'x' }] }).ok, false);
});

test('data-layer: validateData 补全缺失设置并保留已有值', () => {
  const v = store.validateData({
    schemaVersion: 1,
    subjects: [{ id: 's1', name: '高数' }],
    tasks: [], homework: [], grades: [], subjectNotes: [], chapters: [], memos: [],
    settings: { theme: 'dark' }
  });
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.data.settings.theme, 'dark');
  assert.strictEqual(v.data.settings.weekStart, 1, '缺失项由默认值补齐');
  assert.ok(Array.isArray(v.data.settings.categories));
  assert.strictEqual(v.data.subjects[0].name, '高数');
});

test('data-layer: backupCopy 生成带标记的备份文件', async () => {
  const dir = tmpDir('copy');
  const ctx = store.resolveDirs({ dataDir: dir });
  await store.writeData(store.emptyData());
  const p = await store.backupCopy('before-import');
  assert.ok(p && fs.existsSync(p));
  assert.ok(path.basename(p).indexOf('-before-import-') > 0);
});

test('打包数据保护：先备份、目录被重建后能原样还原', () => {
  const dataDir = tmpDir('preserve-data');
  fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'kebend.json'), '{"schemaVersion":1,"subjects":[{"id":"s1"}]}', 'utf8');
  fs.writeFileSync(path.join(dataDir, 'backups', 'kebend-20261211.json'), '{"old":true}', 'utf8');

  const snap = path.join(tmpDir('preserve-snap'), 'snap');
  const b = preserve.backup(dataDir, snap);
  assert.strictEqual(b.ok, true);
  assert.strictEqual(b.files, 2);

  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'kebend.json'), '{"schemaVersion":1,"subjects":[]}', 'utf8');

  const r = preserve.restore(dataDir, snap);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.files, 2);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'kebend.json'), 'utf8')).subjects.length, 1);
  assert.ok(fs.existsSync(path.join(dataDir, 'backups', 'kebend-20261211.json')));
  assert.ok(!fs.existsSync(snap), '还原后临时快照应删除');
});

test('打包数据保护：上次打包失败留下快照时，下次备份前自动还原数据', () => {
  const base = tmpDir('preserve-recover');
  const dataDir = path.join(base, 'data');
  const snap = path.join(base, 'snap');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'kebend.json'), '{"schemaVersion":1,"issues":[{"id":"i1"},{"id":"i2"}]}', 'utf8');
  preserve.backup(dataDir, snap);

  // 模拟打包失败：目录被 electron-builder 清空，postdist 未执行
  fs.rmSync(dataDir, { recursive: true, force: true });
  assert.strictEqual(fs.existsSync(dataDir), false);

  const b = preserve.backup(dataDir, snap);
  assert.strictEqual(b.ok, true);
  assert.strictEqual(b.recovered, 1, '应从残留快照还原 1 个文件');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'kebend.json'), 'utf8')).issues.length, 2);
  assert.strictEqual(b.files, 1);
});

test('打包数据保护：没有数据目录或没有快照时安全跳过', () => {
  const empty = path.join(tmpDir('preserve-none'), 'data');
  const snap = path.join(tmpDir('preserve-none-snap'), 'snap');
  assert.deepStrictEqual(preserve.backup(empty, snap).skipped, true);
  assert.deepStrictEqual(preserve.restore(empty, snap).skipped, true);
  assert.ok(fs.existsSync(empty) === false);
});


test('交付包导出修改日志：Markdown 覆盖全部记录并统计状态', () => {
  const data = {
    issues: [
      { at: '2026-12-11 22:39', module: 'settings', text: '快捷方式找不到 | 入口', status: 'fixed', fixNote: '已创建 lnk' },
      { at: '2026-12-12 13:24', module: 'log', text: '第二行\n换行内容', status: 'open', fixNote: '' }
    ]
  };
  const md = exportIssues.toMarkdown(data);
  assert.ok(md.indexOf('# 课业本 · 修改日志') === 0, '应以标题开头');
  assert.ok(md.indexOf('- 记录总数：2 条') >= 0, '应统计总数');
  assert.ok(md.indexOf('- 已修复：1 条') >= 0, '应统计已修复');
  assert.ok(md.indexOf('- 待修复：1 条') >= 0, '应统计待修复');
  const rows = md.split('\n').filter((l) => l.indexOf('| 1 |') === 0 || l.indexOf('| 2 |') === 0);
  assert.strictEqual(rows.length, 2, '两条记录各占一行');
  assert.ok(md.indexOf('数据与设置') >= 0, '模块应翻译成中文');
  assert.ok(md.indexOf('快捷方式找不到 \\| 入口') >= 0, '竖线应转义');
  assert.ok(md.indexOf('第二行 换行内容') >= 0, '换行应压成空格');
  assert.ok(exportIssues.toMarkdown({ issues: [] }).indexOf('（暂无记录）') >= 0, '空日志也应有说明');
});

test('交付包种子数据：只保留日志，个人学习数据全部清空', () => {
  const src = {
    subjects: [{ id: 's1', name: '高数' }],
    tasks: [{ id: 't1' }],
    homework: [{ id: 'h1' }],
    grades: [{ id: 'g1' }],
    subjectNotes: [{ id: 'n1' }],
    chapters: [{ id: 'c1' }],
    memos: [{ id: 'm1' }],
    issues: [{ id: 'i1', text: 'x', status: 'fixed' }, { id: 'i2', text: 'y', status: 'open' }],
    settings: { theme: 'dark', noticeMutedOn: '2026-12-12' }
  };
  const seed = exportIssues.seedFromData(src);
  assert.strictEqual(seed.subjects.length, 0);
  assert.strictEqual(seed.tasks.length, 0);
  assert.strictEqual(seed.homework.length, 0);
  assert.strictEqual(seed.grades.length, 0);
  assert.strictEqual(seed.subjectNotes.length, 0);
  assert.strictEqual(seed.chapters.length, 0);
  assert.strictEqual(seed.memos.length, 0);
  assert.strictEqual(seed.issues.length, 2, '日志应完整保留');
  assert.strictEqual(seed.issues[0].id, 'i1');
  assert.strictEqual(seed.settings.theme, 'system', '设置应回到默认值');
  assert.strictEqual(seed.settings.noticeMutedOn, '', '不应带走当天免打扰状态');
  assert.strictEqual(seed.settings.categories.length, 2, '应带默认分类');
  assert.strictEqual(src.memos.length, 1, '不应修改原数据');
});

test('启动通知：默认不屏蔽，旧数据文件自动补字段，已有值保留', () => {
  const empty = store.emptyData();
  assert.strictEqual(empty.settings.noticeMutedOn, '');

  const oldFile = store.emptyData();
  delete oldFile.settings.noticeMutedOn;
  oldFile.settings.theme = 'dark';
  const old = store.validateData(oldFile);
  assert.strictEqual(old.ok, true);
  assert.strictEqual(old.data.settings.noticeMutedOn, '', '旧文件应补空字符串');
  assert.strictEqual(old.data.settings.theme, 'dark', '原有设置不能被覆盖');

  const keptFile = store.emptyData();
  keptFile.settings.noticeMutedOn = '2026-12-11';
  const kept = store.validateData(keptFile);
  assert.strictEqual(kept.data.settings.noticeMutedOn, '2026-12-11', '已记录的日子应保留');

  const badFile = store.emptyData();
  badFile.settings.noticeMutedOn = 123;
  const bad = store.validateData(badFile);
  assert.strictEqual(bad.data.settings.noticeMutedOn, '', '非法类型应回退为空');
});

test('zip 校验器：CRC32 标准向量与损坏文件识别', () => {
  assert.strictEqual(verifyZip.crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.strictEqual(verifyZip.crc32(Buffer.alloc(0)), 0);

  const missing = verifyZip.validateZip(path.join(os.tmpdir(), 'kb-no-such-' + Date.now() + '.zip'));
  assert.strictEqual(missing.ok, false);
  assert.ok(missing.errors[0].indexOf('读取文件失败') >= 0);

  const junk = path.join(os.tmpdir(), 'kb-junk-' + Date.now() + '.zip');
  fs.writeFileSync(junk, Buffer.from('not a zip file at all'.repeat(20)));
  const bad = verifyZip.validateZip(junk);
  assert.strictEqual(bad.ok, false);
  assert.ok(bad.errors.length > 0);
  fs.rmSync(junk, { force: true });
});
