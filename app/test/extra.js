'use strict';
/**
 * 补充验收测试：覆盖 PRD 第 10 章中 acceptance.js 未自动化的条目
 * （B04 / C01 / C05 / C09 / D02 / D04 / D07 / D08 / D09 / E05 / G04 / H04）
 * 运行：npx electron test/extra.js
 */
process.env.KB_E2E = '1';

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const store = require('../data-layer');
const { registerIpc } = require('../ipc');
const verifyZip = require('../scripts/verify-zip');

const dataDir = path.join(os.tmpdir(), 'kebend-extra-' + Date.now());
const consoleErrors = [];
let win = null;
let passed = 0;
const failures = [];

function ok(name) { passed++; console.log('  ok   ' + name); }

async function check(name, fn) {
  try { await fn(); ok(name); }
  catch (e) {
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
    } catch (e) { /* loading */ }
    await sleep(100);
  }
  throw new Error('页面在 12 秒内未完成初始化');
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  store.resolveDirs({ dataDir });
  registerIpc({ dataDir, appVersion: '1.0.0' });

  win = new BrowserWindow({
    width: 1280, height: 820, show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true, nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  win.webContents.on('console-message', (...args) => {
    let level, message;
    if (args[1] && typeof args[1] === 'object') { level = args[1].level; message = args[1].message; }
    else { level = args[1]; message = args[2]; }
    const isErr = level === 3 || level === 'error' || /^Uncaught/.test(message || '');
    if (isErr || /\[Vue warn\]/.test(message || '')) consoleErrors.push(message);
  });
  win.webContents.on('preload-error', (_e, p, err) => consoleErrors.push('preload-error: ' + p + ' ' + err.message));

  await win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  await waitReady();
  await sleep(300);
  // 启动通知由 e2e / 验收覆盖，这里先关闭以免挡住界面断言
  await win.webContents.executeJavaScript('if (window.KB && KB.S.welcome.open) KB.closeWelcome(false)');

  /* ---------------- B04 ---------------- */
  await check('B04 点学科卡片进入该学科详情', async () => {
    const r = await run(`
      const s1 = KB.addSubject({ name: '电路原理', credits: 3, color: '#3F6FA8' });
      KB.go('study');
      await s(280);
      const cards = document.querySelectorAll('.subject-card');
      const before = KB.S.route;
      document.querySelector('.subject-card').click();
      await s(320);
      return {
        cards: cards.length,
        route: KB.S.route,
        sid: KB.S.params.subjectId,
        expect: KB.S.data.subjects[0].id,
        tabs: document.querySelectorAll('.tab').length,
        head: !!document.querySelector('.subj-head')
      };`);
    assert.strictEqual(r.cards, 1);
    assert.strictEqual(r.route, 'study');
    assert.strictEqual(r.sid, r.expect, '应带上该学科 id');
    assert.strictEqual(r.tabs, 4, '应进入详情页（4 个页签）');
    assert.ok(r.head, '详情头部应存在');
  });

  /* ---------------- C01 ---------------- */
  await check('C01 月视图翻上/下月与「今天」回到当月，格子恒为 42', async () => {
    const r = await run(`
      KB.go('planner', { date: '2026-12-12' });
      await s(300);
      const btns = document.querySelectorAll('.cal-toolbar .iconbtn');
      const prev = btns[0], next = btns[1];
      const title0 = document.querySelector('.cal-title').textContent.trim();
      next.click(); await s(240);
      const title1 = document.querySelector('.cal-title').textContent.trim();
      const cells1 = document.querySelectorAll('.mcell').length;
      const todayCells = document.querySelectorAll('.mcell.today').length;
      prev.click(); prev.click(); await s(240);
      const title2 = document.querySelector('.cal-title').textContent.trim();
      Array.from(document.querySelectorAll('.cal-toolbar .btn-sm')).find(b => b.textContent.trim() === '今天').click();
      await s(240);
      const title3 = document.querySelector('.cal-title').textContent.trim();
      const cells3 = document.querySelectorAll('.mcell').length;
      const today3 = document.querySelectorAll('.mcell.today').length;
      return { title0, title1, cells1, todayCells, title2, title3, cells3, today3 };`);
    assert.ok(/2026/.test(r.title0) && r.title0.indexOf('12') >= 0, '初始应为 2026 年 12 月，实际 ' + r.title0);
    assert.notStrictEqual(r.title1, r.title0, '下月标题应变化');
    assert.strictEqual(r.cells1, 42);
    assert.strictEqual(r.todayCells, 0, '非当月不应高亮今天');
    assert.notStrictEqual(r.title2, r.title0, '上月标题应变化');
    assert.strictEqual(r.title3, r.title0, '「今天」应回到 2026 年 12 月');
    assert.strictEqual(r.cells3, 42);
    assert.strictEqual(r.today3, 1, '当月应恰好高亮今天 1 格');
  });

  /* ---------------- C05 ---------------- */
  await check('C05 周视图：全天事项进顶部区，定时事项进时段网格', async () => {
    const r = await run(`
      const d = KbDate.todayStr();
      KB.addTask({ title: '全天备忘事项', date: d, category: 'personal' });
      KB.addTask({ title: '定时事项', date: d, startTime: '09:00', endTime: '10:00', category: 'personal' });
      KB.go('planner', { date: d });
      await s(280);
      Array.from(document.querySelectorAll('.seg button')).find(b => b.textContent.trim() === '周').click();
      await s(300);
      const allday = Array.from(document.querySelectorAll('.wkv-allday .chip-task')).map(e => e.innerText.trim());
      const blocks = Array.from(document.querySelectorAll('.wkv-block')).map(e => e.innerText.trim());
      return { allday, blocks };`);
    assert.ok(r.allday.some((t) => t.indexOf('全天备忘事项') >= 0), '全天事项应在顶部区，实际 ' + JSON.stringify(r.allday));
    assert.ok(r.blocks.some((t) => t.indexOf('定时事项') >= 0), '定时事项应在时段网格，实际 ' + JSON.stringify(r.blocks));
    assert.ok(!r.allday.some((t) => t.indexOf('定时事项') >= 0), '定时事项不应出现在全天区');
  });

  /* ---------------- C09 ---------------- */
  await check('C09 删除事项需二次确认：取消保留、确认才删', async () => {
    const r = await run(`
      const d = KbDate.todayStr();
      const t = KB.addTask({ title: '待删除事项', date: d, category: 'personal' });
      KB.go('planner', { date: d });
      await s(300);
      const chip = Array.from(document.querySelectorAll('.daytask')).find(e => e.innerText.indexOf('待删除事项') >= 0);
      chip.click();
      await s(300);
      const modalTitle = document.querySelector('.modal .modal-h').textContent.trim();
      const delBtn = Array.from(document.querySelectorAll('.modal-f .btn')).find(b => b.textContent.trim() === '删除');
      delBtn.click();
      await s(200);
      const confirmTitle = (document.querySelector('.mask .modal .modal-h') || {}).textContent || '';
      const confirmBtns = Array.from(document.querySelectorAll('.mask .modal-f .btn')).map(b => b.textContent.trim());
      const cancelBtn = Array.from(document.querySelectorAll('.mask .modal-f .btn')).find(b => b.textContent.trim() === '取消' || b.textContent.trim() === '返回');
      if (cancelBtn) cancelBtn.click(); else KB.answerConfirm(false);
      await s(200);
      const stillThere = KB.S.data.tasks.some(x => x.id === t.id);
      // 再删一次并确认
      const chip2 = Array.from(document.querySelectorAll('.daytask')).find(e => e.innerText.indexOf('待删除事项') >= 0);
      chip2.click();
      await s(250);
      Array.from(document.querySelectorAll('.modal-f .btn')).find(b => b.textContent.trim() === '删除').click();
      await s(200);
      const okBtn = Array.from(document.querySelectorAll('.mask .modal-f .btn')).find(b => b.textContent.trim() === '删除');
      if (okBtn) okBtn.click(); else KB.answerConfirm(true);
      await s(250);
      return {
        modalTitle, confirmTitle, confirmBtns, stillThere,
        afterDelete: KB.S.data.tasks.some(x => x.id === t.id)
      };`);
    assert.strictEqual(r.modalTitle, '编辑事项');
    assert.ok(r.confirmTitle.indexOf('删除事项') >= 0, '应弹出删除确认，实际 ' + r.confirmTitle);
    assert.ok(r.confirmBtns.indexOf('删除') >= 0);
    assert.strictEqual(r.stillThere, true, '取消后事项应保留');
    assert.strictEqual(r.afterDelete, false, '确认后事项应删除');
  });

  /* ---------------- D02 / D04 ---------------- */
  await check('D02 作业截止日当天在日历格子出现同名事项（学科色）', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      KB.addHomework({ subjectId: sid, title: '第 6 章习题', dueDate: '2026-12-20' });
      KB.go('planner', { date: '2026-12-20' });
      await s(320);
      Array.from(document.querySelectorAll('.seg button')).find(b => b.textContent.trim() === '月').click();
      await s(280);
      const cell = document.querySelector('.mcell[data-date="2026-12-20"]');
      const chip = cell ? Array.from(cell.querySelectorAll('.chip-task')).find(e => e.innerText.indexOf('第 6 章习题') >= 0) : null;
      return {
        hasCell: !!cell,
        hasChip: !!chip,
        border: chip ? chip.style.borderLeftColor : '',
        color: KB.S.data.subjects.find(x => x.id === sid).color
      };`);
    assert.ok(r.hasCell, '应存在 12 月 20 日格子');
    assert.ok(r.hasChip, '该格子应显示作业事项');
    assert.ok(r.border, '事项应有学科色左边框');
  });

  await check('D04 在日历把作业事项改到 12/22，作业截止日同步', async () => {
    const r = await run(`
      const t = KB.S.data.tasks.find(x => x.source === 'homework' && x.title === '第 6 章习题');
      KB.updateTask(t.id, { date: '2026-12-22' });
      await s(150);
      const hw = KB.S.data.homework.find(h => h.id === t.homeworkId);
      return { due: hw.dueDate, cellMove: KB.S.data.tasks.find(x => x.id === t.id).date };`);
    assert.strictEqual(r.cellMove, '2026-12-22');
    assert.strictEqual(r.due, '2026-12-22', '作业截止日应同步为 12/22');
  });

  /* ---------------- D07 ---------------- */
  await check('D07 改成绩后均分与绩点立即重算（无需刷新）', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      const g1 = KB.addGrade({ subjectId: sid, name: '期中', type: '期中', fullScore: 100, score: 90, weight: 1, date: KbDate.todayStr() });
      const g2 = KB.addGrade({ subjectId: sid, name: '期末', type: '期末', fullScore: 100, score: 80, weight: 1, date: KbDate.todayStr() });
      KB.go('study', { subjectId: sid });
      await s(320);
      Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('成绩') >= 0).click();
      await s(260);
      const k1 = document.querySelector('.subj-kpis').innerText;
      KB.updateGrade(g2.id, { score: 100 });
      await s(260);
      const k2 = document.querySelector('.subj-kpis').innerText;
      return { k1, k2 };`);
    assert.ok(r.k1.indexOf('85.0') >= 0, '均分应为 85.0，实际 ' + r.k1.replace(/\n/g, '|'));
    assert.ok(r.k1.indexOf('3.7') >= 0, '85 分绩点应为 3.7');
    assert.ok(r.k2.indexOf('95.0') >= 0, '90 与 100 二等权对应 95.0，实际 ' + r.k2.replace(/\n/g, '|'));
    assert.ok(r.k2.indexOf('4.0') >= 0, '95 分绩点应为 4.0');
  });

  /* ---------------- D08 ---------------- */
  await check('D08 5 个章节勾 3 个 → 进度 60%', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      for (let i = 1; i <= 5; i++) KB.addChapter(sid, '第 ' + i + ' 章');
      const cs = KB.S.data.chapters.filter(c => c.subjectId === sid);
      for (let i = 0; i < 3; i++) KB.updateChapter(cs[i].id, { done: true });
      KB.go('study', { subjectId: sid });
      await s(320);
      Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('进度') >= 0).click();
      await s(280);
      const txt = document.getElementById('viewRoot').innerText;
      const st = KB.subjectStats(KB.S.data.subjects[0]);
      return { txt, st };`);
    assert.ok(r.txt.indexOf('3 / 5') >= 0, '应显示 3 / 5');
    assert.ok(r.txt.indexOf('60') >= 0, '进度应显示 60%，实际片段 ' + r.txt.slice(0, 300));
    assert.strictEqual(r.st.progress.pct, 60, 'subjectStats 进度应为 60，实际 ' + JSON.stringify(r.st.progress));
  });

  /* ---------------- D09 ---------------- */
  await check('D09 删除学科：确认文案列条数，取消不删，确认级联清空', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      const before = {
        subjects: KB.S.data.subjects.length,
        homework: KB.S.data.homework.length,
        grades: KB.S.data.grades.length,
        chapters: KB.S.data.chapters.length,
        tasks: KB.S.data.tasks.filter(t => t.category === sid).length
      };
      const p = KB.removeSubject(sid);
      await s(250);
      const confirmText = (document.querySelector('.mask .modal .modal-b') || {}).innerText || '';
      KB.answerConfirm(false);
      await s(250);
      const afterCancel = KB.S.data.subjects.length;
      const p2 = KB.removeSubject(sid);
      await s(250);
      KB.answerConfirm(true);
      await p2;
      await s(250);
      return {
        before, confirmText, afterCancel,
        after: {
          subjects: KB.S.data.subjects.length,
          homework: KB.S.data.homework.length,
          grades: KB.S.data.grades.length,
          chapters: KB.S.data.chapters.length,
          tasks: KB.S.data.tasks.filter(t => t.category === sid).length
        },
        route: KB.S.route
      };`);
    assert.ok(/作业 1 条/.test(r.confirmText), '确认文案应列出作业条数，实际 ' + r.confirmText);
    assert.ok(/成绩 2 条/.test(r.confirmText), '确认文案应列出成绩条数');
    assert.ok(/章节 5 条/.test(r.confirmText), '确认文案应列出章节条数');
    assert.strictEqual(r.afterCancel, 1, '取消后学科应保留');
    assert.strictEqual(r.after.subjects, 0);
    assert.strictEqual(r.after.homework, 0, '作业应级联删除');
    assert.strictEqual(r.after.grades, 0, '成绩应级联删除');
    assert.strictEqual(r.after.chapters, 0, '章节应级联删除');
    assert.strictEqual(r.after.tasks, 0, '关联事项应级联删除');
    assert.strictEqual(r.route, 'study', '应回到学科列表');
  });

  /* ---------------- D10 ---------------- */
  await check('D10 学科笔记 200 字关闭重开仍在', async () => {
    const pre = await run(`
      const sid = KB.addSubject({ name: '持久化科目' }).id;
      const text = '笔记内容'.repeat(50);
      KB.addSubjectNote(sid, { title: '长笔记', content: text });
      await KB.flush();
      await s(150);
      return { len: text.length };`);
    assert.strictEqual(pre.len, 200);
    win.reload();
    await waitReady();
    await sleep(600);
    const post = await run(`
      const n = KB.S.data.subjectNotes.find(x => x.title === '长笔记');
      const sub = KB.S.data.subjects.find(x => x.name === '持久化科目');
      KB.go('study', { subjectId: sub.id });
      await s(320);
      Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('笔记') >= 0).click();
      await s(280);
      return {
        len: n ? n.content.length : -1,
        shown: document.getElementById('viewRoot').innerText.indexOf('长笔记') >= 0,
        tabs: document.querySelectorAll('.tab').length,
        notes: KB.S.data.subjectNotes.length,
        route: KB.S.route,
        snippet: document.getElementById('viewRoot').innerText.slice(0, 160)
      };`);
    assert.strictEqual(post.len, 200, '重开后正文长度应仍为 200');
    assert.ok(post.shown, '重开后笔记标题应出现在列表；诊断：' + JSON.stringify(post));
  });
  /* ---------------- E05 ---------------- */
  await check('E05 删除备忘录需二次确认', async () => {
    const r = await run(`
      const m = KB.addMemo({ title: '会被删的备忘', content: 'x' });
      KB.go('memo', { memoId: m.id });
      await s(320);
      Array.from(document.querySelectorAll('.memo-main .btn')).find(b => b.textContent.trim() === '删除').click();
      await s(250);
      const confirmTitle = (document.querySelector('.mask .modal .modal-h') || {}).textContent || '';
      KB.answerConfirm(false);
      await s(200);
      const afterCancel = KB.S.data.memos.length;
      Array.from(document.querySelectorAll('.memo-main .btn')).find(b => b.textContent.trim() === '删除').click();
      await s(250);
      KB.answerConfirm(true);
      await s(300);
      return { confirmTitle, afterCancel, after: KB.S.data.memos.length };`);
    assert.ok(r.confirmTitle.indexOf('删除备忘录') >= 0, '应弹确认，实际 ' + r.confirmTitle);
    assert.strictEqual(r.afterCancel, 1, '取消后应保留');
    assert.strictEqual(r.after, 0, '确认后应删除');
  });

  /* ---------------- G04 ---------------- */
  await check('G04 Ctrl+S 立即写盘并刷新已保存时间', async () => {
    const r = await run(`
      KB.addTask({ title: '触发保存', date: KbDate.todayStr(), category: 'personal' });
      const before = KB.S.saveState;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await s(500);
      return { before, state: KB.S.saveState, at: KB.S.lastSavedAt || null };`);
    assert.strictEqual(r.state, 'saved', 'Ctrl+S 后应显示已保存');
    const file = path.join(dataDir, 'kebend.json');
    assert.ok(fs.existsSync(file));
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(disk.tasks.some((t) => t.title === '触发保存'), '磁盘应含刚加的事项');
  });

  /* ---------------- H04 ---------------- */
  await check('H04 500 条事项 + 200 条备忘下切换页面 < 1 秒', async () => {
    const r = await run(`
      const today = KbDate.todayStr();
      const before = KB.S.data.tasks.length;
      for (let i = 0; i < 500; i++) {
        KB.addTask({ title: '批量事项 ' + i, date: today, category: i % 2 ? 'personal' : 'exam' });
      }
      for (let i = 0; i < 200; i++) KB.addMemo({ title: '备忘 ' + i, content: '内容 ' + i });
      await s(400);
      await KB.flush();
      await s(120);
      const measure = async (route) => {
        const t0 = performance.now();
        KB.go(route);
        await s(0);
        document.body.offsetHeight; // 强制样式与布局计算，确保计入渲染成本
        return performance.now() - t0;
      };
      const tPlanner = await measure('planner');
      await s(200);
      const tMemo = await measure('memo');
      await s(200);
      const tHome = await measure('home');
      await s(200);
      return { tPlanner, tMemo, tHome, tasks: KB.S.data.tasks.length, memos: KB.S.data.memos.length, before };`);
    assert.strictEqual(r.tasks, r.before + 500, '应新增 500 条事项');
    assert.strictEqual(r.memos, 200);
    assert.ok(r.tPlanner < 1000, '计划表切换 ' + Math.round(r.tPlanner) + 'ms');
    assert.ok(r.tMemo < 1000, '备忘录切换 ' + Math.round(r.tMemo) + 'ms');
    assert.ok(r.tHome < 1000, '首页切换 ' + Math.round(r.tHome) + 'ms');
  });

  /* ---------------- 交付包完整性 ---------------- */
  await check('交付包 zip 结构完整：可逐条解压、CRC 全部正确', async () => {
    const root = path.join(__dirname, '..', '..');
    const zips = fs.readdirSync(root).filter((f) => /^课业本-交付包-.*\.zip$/.test(f));
    assert.ok(zips.length > 0, '项目根目录应存在交付包 zip');
    const latest = zips.sort().pop();
    const r = verifyZip.validateZip(path.join(root, latest));
    assert.strictEqual(r.ok, true, r.errors.join('; '));
    assert.ok(r.entries >= 80, '条目数应包含程序与文档，实际 ' + r.entries);
  });

  /* ---------------- 收尾 ---------------- */
  await check('补充用例期间无页面 JS 报错与 Vue 警告', async () => {
    assert.deepStrictEqual(consoleErrors, []);
  });

  await sleep(200);
  console.log('\n补充验收通过 ' + passed + ' 项，失败 ' + failures.length + ' 项');
  if (failures.length) {
    failures.forEach((f) => console.log('  - ' + f));
    app.exit(1);
  } else {
    app.exit(0);
  }
}

app.whenReady().then(() => {
  main().catch((e) => {
    console.error('补充验收异常：', e);
    app.exit(2);
  });
});