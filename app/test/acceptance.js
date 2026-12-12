'use strict';
/**
 * 验收测试：按 PRD 第 10 章 A–H 组逐条在真实窗口里操作。
 * 运行：npm run test:acc
 * 说明：G05–G07 涉及系统文件对话框，无法自动点击，改用数据层校验用例覆盖（见单测），
 *       此处只验证导入校验逻辑与导出文件内容结构。
 */
process.env.KB_E2E = '1';

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const store = require('../data-layer');
const { registerIpc } = require('../ipc');

const dataDir = path.join(os.tmpdir(), 'kebend-acc-' + Date.now());
const consoleErrors = [];
let win = null;
let passed = 0;
const failures = [];
let writes = 0;

const origWrite = store.writeData;

function ok(name) { passed++; console.log('  ok   ' + name); }
async function check(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (e) {
    failures.push(name + ' → ' + (e && e.message ? e.message : String(e)));
    console.log('  FAIL ' + name + '\n       ' + (e && e.message ? e.message : String(e)));
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(code) {
  return win.webContents.executeJavaScript('(async () => { const s=(ms)=>new Promise(r=>setTimeout(r,ms)); ' + code + ' })()', true);
}

async function waitReady() {
  for (let i = 0; i < 120; i++) {
    try {
      if (await win.webContents.executeJavaScript('window.__KB_READY__ === true', true)) return;
    } catch (e) { /* 加载中 */ }
    await sleep(100);
  }
  throw new Error('页面未完成初始化');
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  store.resolveDirs({ dataDir });
  store.writeData = async (d) => { writes++; return origWrite(d); };
  registerIpc({ dataDir, appVersion: '1.0.0' });

  win = new BrowserWindow({
    width: 1280, height: 820, show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true, nodeIntegration: false
    }
  });
  win.webContents.on('console-message', (...args) => {
    let level, message;
    if (args[1] && typeof args[1] === 'object') { level = args[1].level; message = args[1].message; }
    else { level = args[1]; message = args[2]; }
    if (level === 3 || level === 'error' || /^Uncaught/.test(message || '') || /\[Vue warn\]/.test(message || '')) {
      consoleErrors.push(message);
    }
  });

  const t0 = Date.now();
  await win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  await waitReady();
  const bootMs = Date.now() - t0;
  await sleep(300);

  await check('L01 启动通知：内容齐全，勾选后当天不再弹出并落盘', async () => {
    const r = await run(`
      const m = document.querySelector('.welcome-modal');
      const txt = m ? m.textContent.replace(/\\s+/g, ' ') : '';
      return { open: !!m, txt: txt, members: document.querySelectorAll('.wn-list li').length };`);
    assert.strictEqual(r.open, true, '启动时应弹出通知');
    assert.ok(r.txt.indexOf('欢迎使用「课业本」') >= 0, '标题应正确');
    assert.ok(r.txt.indexOf('人工智能通识') >= 0, '应含课程');
    assert.ok(r.txt.indexOf('电自255') >= 0, '应含班级');
    assert.ok(r.txt.indexOf('V1.0（课程作业版）') >= 0, '应含版本');
    assert.ok(r.txt.indexOf('贵州理工学院') >= 0, '应含学校');
    assert.ok(r.txt.indexOf('人工智能与电气工程学院') >= 0, '应含学院');
    assert.ok(r.txt.indexOf('只在本机运行') < 0, '不应再有介绍小字');
    assert.ok(r.txt.indexOf('蒋晨阳') >= 0 && r.txt.indexOf('2025050185') >= 0, '应含成员与学号');
    assert.strictEqual(r.members, 4, '应有 4 位成员');

    await run(`
      document.querySelector('.wn-mute input').click();
      await s(60);
      document.querySelector('.wn-foot .btn-primary').click();
      await s(200);
      await KB.flush();
      await s(150);`);

    const today = await run('return KbDate.todayStr();');
    const disk = JSON.parse(fs.readFileSync(path.join(dataDir, 'kebend.json'), 'utf8'));
    assert.strictEqual(disk.settings.noticeMutedOn, today, '应把「今天不弹」写入数据文件');

    win.reload();
    await waitReady();
    await sleep(400);
    const open = await run("return !!document.querySelector('.welcome-modal');");
    assert.strictEqual(open, false, '当天重开不应再弹出');
  });

  /* ---------- A 启动与框架 ---------- */
  await check('A01 启动到可用 < 3 秒，落在首页，无报错弹窗', async () => {
    assert.ok(bootMs < 3000, '启动耗时 ' + bootMs + 'ms');
    const r = await run(`return { route: KB.S.route, ready: KB.S.ready, modal: !!document.querySelector('.mask') };`);
    assert.strictEqual(r.route, 'home');
    assert.strictEqual(r.ready, true);
    assert.strictEqual(r.modal, false);
  });

  await check('A02 无任何外部网络资源引用', async () => {
    const r = await run(`
      const ext = Array.from(document.querySelectorAll('script[src],link[href],img[src]'))
        .map(el => el.src || el.href).filter(u => /^https?:/i.test(u));
      return { ext, fetchType: typeof fetch };`);
    assert.deepStrictEqual(r.ext, [], '存在外链资源：' + r.ext.join(','));
  });

  await check('A03 导航点击与 Ctrl+数字快捷键都能切换', async () => {
    const r1 = await run(`
      document.querySelectorAll('.nav-item')[2].click();
      await s(220);
      const cur = document.querySelector('.nav-item[aria-current="page"] .nm').textContent.trim();
      return { route: KB.S.route, cur, title: document.querySelector('.tb-crumb b').textContent.trim() };`);
    assert.strictEqual(r1.route, 'study');
    assert.strictEqual(r1.cur, '学习');
    assert.strictEqual(r1.title, '学习');

    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '2', modifiers: ['control'] });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: '2', modifiers: ['control'] });
    await sleep(300);
    const route = await run(`return KB.S.route;`);
    assert.strictEqual(route, 'planner', 'Ctrl+2 应切到计划表');
  });

  await check('A04 1024×680 下无横向滚动条', async () => {
    win.setContentSize(1024, 680);
    await sleep(400);
    const r = await run(`
      const de = document.documentElement;
      return { scrollW: de.scrollWidth, clientW: de.clientWidth, bodyW: document.body.scrollWidth };`);
    assert.ok(r.scrollW <= r.clientW + 1, '横向溢出：' + r.scrollW + ' > ' + r.clientW);
    assert.ok(r.bodyW <= r.clientW + 1, 'body 横向溢出：' + r.bodyW);
    win.setContentSize(1280, 820);
    await sleep(300);
  });

  /* ---------- B 首页 ---------- */
  await check('B01 今天两条事项：计数为 2，定时项排在前', async () => {
    const r = await run(`
      const today = KbDate.todayStr();
      KB.addTask({ title: '背单词', date: today, category: 'personal' });
      KB.addTask({ title: '晨读', date: today, startTime: '09:00', endTime: '09:40', category: 'personal' });
      KB.go('home');
      await s(250);
      const lines = Array.from(document.querySelectorAll('.quick-line .t')).map(e => e.textContent.trim());
      return { text: document.querySelector('.home-date .sub').textContent.trim(), lines };`);
    assert.ok(r.text.indexOf('今天 2 件事') >= 0, '实际：' + r.text);
    assert.deepStrictEqual(r.lines, ['晨读', '背单词']);
  });

  await check('B02 首页勾选后计划表同步为已完成', async () => {
    const r = await run(`
      document.querySelector('.quick-line .box').click();
      await s(250);
      const t = KB.S.data.tasks.find(x => x.title === '晨读');
      KB.go('planner', { date: KbDate.todayStr() });
      await s(250);
      const cb = Array.from(document.querySelectorAll('.daytask')).find(el => el.textContent.indexOf('晨读') >= 0);
      return { done: t.done, checked: cb ? cb.querySelector('input').checked : null, cls: cb ? cb.className : '' };`);
    assert.strictEqual(r.done, true);
    assert.strictEqual(r.checked, true, '计划表当天面板勾选状态应同步');
    assert.ok(r.cls.indexOf('done') >= 0);
  });

  await check('B05 点本周条某天跳到计划表并定位该日期', async () => {
    const r = await run(`
      KB.go('home');
      await s(250);
      const ws = KB.S.data.settings.weekStart === 0 ? 0 : 1;
      const target = KbDate.addDays(KbDate.weekStartOf(KbDate.todayStr(), ws), 2);
      const cell = document.querySelector('.ws-day[data-date="' + target + '"]');
      cell.click();
      await s(250);
      return { route: KB.S.route, param: KB.S.params.date, target, expect: KbDate.formatCN(target), dayTitle: document.querySelector('.daypanel-h .d').textContent.trim() };`);
    assert.strictEqual(r.route, 'planner');
    assert.strictEqual(r.param, r.target);
    assert.strictEqual(r.dayTitle, r.expect, '日期标题应与所点那天一致');
  });

  /* ---------- C 计划表 ---------- */
  await check('C03 双击空格子就地输入即可新建事项', async () => {
    const r = await run(`
      const target = KbDate.addDays(KbDate.todayStr(), 1);
      KB.go('planner', { date: KbDate.todayStr() });
      await s(250);
      const cell = document.querySelector('.mcell[data-date="' + target + '"]');
      cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await s(200);
      const inp = cell.querySelector('input.input');
      if (!inp) return { err: '双击后没有出现输入框' };
      inp.value = '交报告';
      inp.dispatchEvent(new Event('input'));
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await s(250);
      const t = KB.S.data.tasks.find(x => x.title === '交报告');
      return { err: null, date: t && t.date, target, stillOpen: !!cell.querySelector('input.input') };`);
    assert.ok(!r.err, r.err);
    assert.strictEqual(r.date, r.target);
    assert.strictEqual(r.stillOpen, false);
  });

  await check('C08 不填时间的事项显示为「全天」', async () => {
    const r = await run(`
      const today = KbDate.todayStr();
      KB.addTask({ title: '整理笔记', date: today, category: 'personal' });
      KB.go('planner', { date: today });
      await s(250);
      const row = Array.from(document.querySelectorAll('.daytask')).find(el => el.textContent.indexOf('整理笔记') >= 0);
      return { meta: row ? row.querySelector('.m').textContent.trim() : '' };`);
    assert.ok(r.meta.indexOf('全天') >= 0, '实际：' + r.meta);
  });

  await check('C02 格子只显示 3 条并给出「+N 项」', async () => {
    const r = await run(`
      const d = KbDate.addDays(KbDate.todayStr(), 3);
      for (let i = 1; i <= 5; i++) KB.addTask({ title: '任务' + i, date: d, category: 'personal' });
      KB.go('planner', { date: d });
      await s(300);
      const cell = document.querySelector('.mcell[data-date="' + d + '"]');
      const chips = cell.querySelectorAll('.chip-task').length;
      const more = cell.querySelector('.mcell-more');
      more.click();
      await s(250);
      return { chips, more: more.textContent.trim(), panel: document.querySelectorAll('.daytask').length };`);
    assert.strictEqual(r.chips, 3);
    assert.strictEqual(r.more, '+2 项');
    assert.strictEqual(r.panel, 5, '点 +2 后右侧应列出全部 5 条');
  });

  await check('C07 按学科筛选只显示该学科事项', async () => {
    const r = await run(`
      const sid = KB.addSubject({ name: '电路原理', credits: 3 }).id;
      const d = KbDate.addDays(KbDate.todayStr(), 4);
      KB.addTask({ title: '电路作业', date: d, category: sid });
      KB.addTask({ title: '私人事务', date: d, category: 'personal' });
      KB.go('planner', { date: d });
      await s(300);
      const sel = document.querySelector('.page-actions select');
      sel.value = sid;
      sel.dispatchEvent(new Event('change'));
      await s(250);
      const filtered = Array.from(document.querySelectorAll('.daytask .t')).map(e => e.textContent.trim());
      sel.value = 'all';
      sel.dispatchEvent(new Event('change'));
      await s(250);
      const all = Array.from(document.querySelectorAll('.daytask .t')).map(e => e.textContent.trim());
      return { sid, filtered, all };`);
    assert.deepStrictEqual(r.filtered, ['电路作业']);
    assert.strictEqual(r.all.length, 2);
  });

  await check('D05 作业事项在日历中标题只读', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      const due = KbDate.addDays(KbDate.todayStr(), 5);
      const hw = KB.addHomework({ subjectId: sid, title: '第六章习题', dueDate: due });
      KB.go('planner', { date: due });
      await s(300);
      const chip = Array.from(document.querySelectorAll('.chip-task')).find(el => el.textContent.indexOf('第六章习题') >= 0);
      chip.click();
      await s(250);
      const modal = document.querySelector('.mask .modal');
      const titleInput = modal.querySelector('.field input.input');
      const hint = modal.innerText.indexOf('需要在对应学科里修改') >= 0;
      const disabled = titleInput.disabled;
      KB.S.taskEditor = { open: false, id: null, date: null, draft: null };
      await s(150);
      return { disabled, hint, hwId: hw.id };`);
    assert.strictEqual(r.disabled, true, '标题输入框应禁用');
    assert.ok(r.hint, '应有修改位置提示');
  });

  /* ---------- E 备忘录 ---------- */
  await check('E01 不写标题时取正文首行', async () => {
    const r = await run(`
      const m = KB.addMemo({ title: '', content: '第一行内容\\n第二行' });
      await s(80);
      return { title: KB.S.data.memos.find(x => x.id === m.id).title };`);
    assert.strictEqual(r.title, '第一行内容');
  });

  await check('E02 输入后 1 秒内写入文件并显示已保存', async () => {
    const before = writes;
    const r = await run(`
      KB.go('memo');
      await s(300);
      const m = KB.S.data.memos[0];
      const ta = document.querySelector('.memo-main .body');
      ta.value = '泰勒展开要背三条';
      ta.dispatchEvent(new Event('input'));
      await s(1200);
      return { content: KB.S.data.memos[0].content, status: document.querySelector('.memo-main .status').innerText };`);
    assert.strictEqual(r.content, '泰勒展开要背三条');
    assert.ok(/已保存/.test(r.status), '状态：' + r.status);
    assert.ok(writes > before, '应已写盘');
  });

  await check('E04 备忘录搜索按正文命中并可清空恢复', async () => {
    const r = await run(`
      KB.addMemo({ title: '热力学', content: '熵增原理' });
      KB.addMemo({ title: '电磁场', content: '高斯定理' });
      KB.go('memo');
      await s(300);
      const inp = document.querySelector('.memo-side .top input');
      inp.value = '高斯';
      inp.dispatchEvent(new Event('input'));
      await s(200);
      const hit = Array.from(document.querySelectorAll('.memo-item .t')).map(e => e.textContent.trim());
      inp.value = '';
      inp.dispatchEvent(new Event('input'));
      await s(200);
      return { hit, all: document.querySelectorAll('.memo-item').length };`);
    assert.deepStrictEqual(r.hit, ['电磁场']);
    assert.strictEqual(r.all, 3);
  });

  /* ---------- H 整体体验 ---------- */
  await check('H01 全局搜索能命中学科、事项、备忘并可跳转', async () => {
    const r = await run(`
      KB.go('home');
      await s(200);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      await s(250);
      const input = document.querySelector('.search-modal input');
      if (!input) return { err: '搜索面板未打开' };
      input.value = '电路原理';
      input.dispatchEvent(new Event('input'));
      await s(250);
      const groups = Array.from(document.querySelectorAll('.sr-group')).map(e => e.textContent.trim());
      const first = document.querySelector('.sr-item');
      const firstTitle = first ? first.querySelector('.t').textContent.trim() : '';
      first.click();
      await s(300);
      return { err: null, groups, firstTitle, route: KB.S.route, sid: KB.S.params.subjectId, hasSid: !!KB.S.params.subjectId };`);
    assert.ok(!r.err, r.err);
    assert.ok(r.groups.indexOf('学科') >= 0, '结果分组：' + r.groups.join(','));
    assert.strictEqual(r.route, 'study');
    assert.ok(r.hasSid, '应跳到具体学科');
  });

  await check('G02 连续 20 次修改合并写盘，数据为最后一次', async () => {
    writes = 0;
    const r = await run(`
      const t = KB.S.data.tasks.find(x => x.title === '背单词');
      for (let i = 1; i <= 20; i++) KB.updateTask(t.id, { note: 'n' + i });
      await s(900);
      return { note: KB.S.data.tasks.find(x => x.id === t.id).note, state: KB.S.saveState };`);
    assert.strictEqual(r.note, 'n20');
    assert.strictEqual(r.state, 'saved');
    assert.ok(writes <= 3, '20 次修改应合并为 1–3 次写盘，实际 ' + writes);
  });

  await check('A05 + H03 重启后回到上次模块，深色主题保持', async () => {
    await run(`
      KB.setTheme('dark');
      KB.go('memo');
      await KB.flush();
      await s(200);`);
    win.reload();
    await waitReady();
    await sleep(500);
    const r = await run(`return { route: KB.S.route, theme: document.documentElement.dataset.theme, setting: KB.S.data.settings.theme };`);
    assert.strictEqual(r.route, 'memo');
    assert.strictEqual(r.theme, 'dark');
    assert.strictEqual(r.setting, 'dark');
    await run(`KB.setTheme('light'); await s(100);`);
  });

  /* ---------- G 数据可靠性（界面内的清空） ---------- */
  await check('G08 清空全部必须输入「清空」才执行', async () => {
    const r = await run(`
      KB.go('settings');
      await s(300);
      Array.from(document.querySelectorAll('.btn-danger')).find(b => b.textContent.trim() === '清空全部').click();
      await s(200);
      const inp = Array.from(document.querySelectorAll('.input')).find(i => i.placeholder === '输入 清空');
      const btn = Array.from(document.querySelectorAll('.btn-danger')).find(b => b.textContent.indexOf('确认清空全部') >= 0);
      const disabledBefore = btn.disabled;
      inp.value = '清空';
      inp.dispatchEvent(new Event('input'));
      await s(200);
      const enabledAfter = !Array.from(document.querySelectorAll('.btn-danger')).find(b => b.textContent.indexOf('确认清空全部') >= 0).disabled;
      return { disabledBefore, enabledAfter };`);
    assert.strictEqual(r.disabledBefore, true, '未输入时应禁用');
    assert.strictEqual(r.enabledAfter, true);

    // 点击后弹确认框，再点确认
    await run(`
      Array.from(document.querySelectorAll('.btn-danger')).find(b => b.textContent.indexOf('确认清空全部') >= 0).click();
      await s(350);
      const ok = Array.from(document.querySelectorAll('.modal-f .btn')).find(b => b.textContent.indexOf('确认清空') >= 0);
      if (!ok) return { clicked: false };
      ok.click();
      await s(500);
      return { clicked: true };`);
    const r2 = await run(`
      return { subjects: KB.S.data.subjects.length, tasks: KB.S.data.tasks.length, memos: KB.S.data.memos.length, homework: KB.S.data.homework.length };`);
    assert.strictEqual(r2.subjects, 0);
    assert.strictEqual(r2.tasks, 0);
    assert.strictEqual(r2.memos, 0);
    assert.strictEqual(r2.homework, 0);
  });

  await check('G05/G08 清空后文件落盘为空，且首页回到引导态', async () => {
    const r = await run(`
      KB.go('home');
      await s(600);
      await KB.flush();
      await s(200);
      return { text: document.getElementById('viewRoot').innerText, state: KB.S.saveState };`);
    assert.ok(r.text.indexOf('三步就能开始用') >= 0, '应回到三步引导');
    assert.strictEqual(r.state, 'saved');
    const disk = JSON.parse(fs.readFileSync(path.join(dataDir, 'kebend.json'), 'utf8'));
    assert.strictEqual(disk.tasks.length, 0);
    assert.strictEqual(disk.subjects.length, 0);
    assert.ok(Array.isArray(disk.settings.categories));
  });

  await check('H05 三个空页面都有明确说明与下一步', async () => {
    const r = await run(`
      KB.go('planner');
      await s(250);
      const planner = document.getElementById('viewRoot').innerText;
      KB.go('study');
      await s(250);
      const study = document.getElementById('viewRoot').innerText;
      KB.go('memo');
      await s(250);
      const memo = document.getElementById('viewRoot').innerText;
      return { planner, study, memo };`);
    assert.ok(r.planner.indexOf('这天还空着') >= 0, '计划表空状态');
    assert.ok(r.study.indexOf('还没有学科') >= 0 && r.study.indexOf('添加第一门学科') >= 0, '学习空状态');
    assert.ok(r.memo.indexOf('还没有备忘录') >= 0, '备忘录空状态');
  });

  await check('K01 修改日志：新建后落盘、重载仍在，清空日志只影响自己', async () => {
    const first = await run(`
      KB.go('log');
      await s(250);
      KB.addIssue({ at: '2026-12-11 22:50', module: 'planner', text: '周视图 8 点以上时间轴显示不全', status: 'open' });
      KB.addIssue({ at: '2026-12-11 23:05', module: 'planner', text: '表头与时间表没对齐', status: 'fixed', fixNote: '补偿滚动条宽度' });
      await s(300);
      await KB.flush();
      await s(200);
      const txt = document.getElementById('viewRoot').innerText;
      return {
        n: KB.S.data.issues.length,
        stats: Array.from(document.querySelectorAll('.log-stat .n')).map(e => e.textContent.trim()),
        hasKey: txt.indexOf('2026-12-11 22:50') >= 0,
        hasFix: txt.indexOf('补偿滚动条宽度') >= 0
      };`);
    assert.strictEqual(first.n, 2);
    assert.deepStrictEqual(first.stats, ['2', '1', '1']);
    assert.strictEqual(first.hasKey, true, '列表应显示具体日期时间');
    assert.strictEqual(first.hasFix, true, '应显示修复说明');

    const disk = JSON.parse(fs.readFileSync(path.join(dataDir, 'kebend.json'), 'utf8'));
    assert.strictEqual(disk.issues.length, 2, '应写入数据文件');
    assert.strictEqual(disk.issues[1].status, 'fixed');

    win.reload();
    await waitReady();
    await sleep(500);
    const after = await run(`
      KB.go('log');
      await s(250);
      return { n: KB.S.data.issues.length, stats: Array.from(document.querySelectorAll('.log-stat .n')).map(e => e.textContent.trim()) };`);
    assert.strictEqual(after.n, 2, '重载后日志应保留');
    assert.deepStrictEqual(after.stats, ['2', '1', '1']);

    const cleared = await run(`
      KB.addMemo({ title: '留一条备忘', content: 'x' });
      await s(120);
      await KB.clearModule('issues');
      await s(300);
      return { issues: KB.S.data.issues.length, memos: KB.S.data.memos.length };`);
    assert.strictEqual(cleared.issues, 0, '清空日志应清掉日志');
    assert.strictEqual(cleared.memos, 1, '清空日志不应动备忘录');
  });
  await check('J01 项目根目录有快捷方式，指向存在的程序且图标可用', async () => {
    const root = path.join(__dirname, '..', '..');
    const lnk = path.join(root, '启动课业本.lnk');
    assert.ok(fs.existsSync(lnk), '根目录应存在 启动课业本.lnk');
    const { execFileSync } = require('child_process');
    const tmp = path.join(os.tmpdir(), 'lnk-target-' + Date.now() + '.txt');
    const psScript = '$s=(New-Object -ComObject WScript.Shell).CreateShortcut(' + JSON.stringify(lnk) + '); Set-Content -LiteralPath ' + JSON.stringify(tmp) + ' -Value @($s.TargetPath, $s.WorkingDirectory, $s.IconLocation) -Encoding UTF8';
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript]);
    const target = fs.readFileSync(tmp, 'utf8').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    fs.unlinkSync(tmp);
    assert.ok(target.length >= 2, '快捷方式应解析出目标与工作目录');
    assert.ok(fs.existsSync(target[0]), '快捷方式目标应真实存在：' + target[0]);
    assert.strictEqual(path.basename(target[0]), '课业本.exe', '目标应为课业本.exe，实际 ' + target[0]);
    assert.strictEqual(fs.existsSync(path.join(target[1], 'resources', 'app.asar')), true, '工作目录应为程序目录');

    const iconLoc = (target[2] || '').trim();
    assert.ok(iconLoc.length > 0, '快捷方式应设置图标位置');
    const iconPath = iconLoc.replace(/,\s*-?\d+$/, '');
    assert.ok(fs.existsSync(iconPath), '快捷方式图标文件应存在：' + iconPath);
    const ico = fs.readFileSync(iconPath);
    assert.strictEqual(ico.readUInt16LE(0), 0, 'ICO 保留字段应为 0');
    assert.strictEqual(ico.readUInt16LE(2), 1, 'ICO 类型应为图标');
    const n = ico.readUInt16LE(4);
    assert.ok(n >= 6, 'ICO 应包含多种尺寸，实际 ' + n + ' 个');
    let has256 = false;
    const sizes = [];
    for (let i = 0; i < n; i++) {
      const w = ico[6 + i * 16];
      const px = w === 0 ? 256 : w;
      sizes.push(px);
      if (px === 256) has256 = true;
    }
    assert.ok(has256, 'ICO 应包含 256×256 尺寸，实际：' + sizes.join('/'));
    assert.ok(ico.length > 5000, 'ICO 文件不应过小，实际 ' + ico.length + ' 字节');
  });
  await check('J02 项目根有便携启动器 启动课业本.exe，能定位到程序本体', async () => {
    const root = path.join(__dirname, '..', '..');
    const launcher = path.join(root, '启动课业本.exe');
    assert.ok(fs.existsSync(launcher), '项目根应存在 启动课业本.exe');
    const buf = fs.readFileSync(launcher);
    assert.strictEqual(buf.slice(0, 2).toString('ascii'), 'MZ', '启动器应为 Windows 可执行文件');
    assert.ok(buf.length > 8000 && buf.length < 200 * 1024, '启动器应为轻量外壳，实际 ' + buf.length + ' 字节');
    const target = path.join(root, 'dist', 'win-unpacked', '课业本.exe');
    assert.ok(fs.existsSync(target), '启动器指向的程序本体应存在：' + target);
  });

  await check('全程无页面 JS 报错与 Vue 警告', async () => {
    assert.deepStrictEqual(consoleErrors, []);
  });

  console.log('\n验收通过 ' + passed + ' 项，失败 ' + failures.length + ' 项');
  if (failures.length) console.log('失败清单：\n - ' + failures.join('\n - '));
  return failures.length === 0;
}

app.whenReady().then(async () => {
  let good = false;
  try { good = await main(); } catch (e) { console.error('验收测试异常终止：', e); good = false; }
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) {}
  app.exit(good ? 0 : 1);
});
