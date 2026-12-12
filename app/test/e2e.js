'use strict';
/**
 * 端到端测试：启动真实 Electron 窗口，加载真实页面与 IPC，逐模块断言。
 * 运行：npm run test:ui
 * 退出码 0 = 全部通过；非 0 = 有失败项（含页面 JS 报错）。
 */
process.env.KB_E2E = '1';

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const store = require('../data-layer');
const { registerIpc } = require('../ipc');

const dataDir = path.join(os.tmpdir(), 'kebend-e2e-' + Date.now());
const consoleErrors = [];
let win = null;
let passed = 0;
const failures = [];

function ok(name) {
  passed++;
  console.log('  ok   ' + name);
}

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
  for (let i = 0; i < 100; i++) {
    try {
      const ready = await win.webContents.executeJavaScript('window.__KB_READY__ === true', true);
      if (ready) return;
    } catch (e) { /* 页面还在加载 */ }
    await sleep(100);
  }
  throw new Error('页面在 10 秒内未完成初始化');
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  store.resolveDirs({ dataDir });
  registerIpc({ dataDir, appVersion: '1.0.0' });

  win = new BrowserWindow({
    width: 1280,
    height: 820,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.webContents.on('console-message', (...args) => {
    let level, message;
    if (args[1] && typeof args[1] === 'object') {
      level = args[1].level;
      message = args[1].message;
    } else {
      level = args[1];
      message = args[2];
    }
    const isErr = level === 3 || level === 'error' || /^Uncaught/.test(message || '');
    if (isErr || /\[Vue warn\]/.test(message || '')) consoleErrors.push(message);
  });
  win.webContents.on('preload-error', (_e, p, err) => consoleErrors.push('preload-error: ' + p + ' ' + err.message));

  await win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  await waitReady();
  await sleep(300);

  /* ---------- M0 启动通知（欢迎卡片） ---------- */
  async function reloadWin() {
    win.reload();
    await waitReady();
    await sleep(250);
  }

  await check('启动通知：首次打开自动弹出，含课程、班级、成员与版本', async () => {
    const r = await run(`
      const m = document.querySelector('.welcome-modal');
      const txt = m ? m.textContent.replace(/\\s+/g, ' ') : '';
      return {
        open: !!m,
        title: m ? m.querySelector('.wn-title').textContent.trim() : '',
        course: txt.indexOf('人工智能通识') >= 0,
        klass: txt.indexOf('电自255') >= 0,
        members: Array.from(document.querySelectorAll('.wn-list li')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        ver: txt.indexOf('V1.0（课程作业版）') >= 0,
        school: txt.indexOf('贵州理工学院') >= 0,
        college: txt.indexOf('人工智能与电气工程学院') >= 0,
        hasSub: !!document.querySelector('.wn-sub'),
        muteLabel: !!document.querySelector('.wn-mute'),
        appName: txt.indexOf('课业本') >= 0,
        order: [...document.querySelectorAll('.wn-meta dt')].map((el) => el.textContent.trim()).join('|')
      };`);
    assert.strictEqual(r.open, true, '首次启动应弹出通知');
    assert.strictEqual(r.title, '欢迎使用「课业本」');
    assert.strictEqual(r.appName, true);
    assert.strictEqual(r.course, true, '应显示课程');
    assert.strictEqual(r.klass, true, '应显示班级');
    assert.strictEqual(r.ver, true, '应显示版本');
    assert.strictEqual(r.school, true, '应显示学校');
    assert.strictEqual(r.college, true, '应显示学院');
    assert.strictEqual(r.hasSub, false, '标题下方不应再有介绍小字');
    assert.strictEqual(r.order, '应用名称|学校|学院|课程|班级|当前版本', '信息顺序应为应用名称、学校、学院、课程、班级、版本');
    assert.strictEqual(r.members.length, 4, '应有 4 位小组成员');
    const all = r.members.join(' | ').replace(/\s+/g, '');
    assert.ok(all.indexOf('蒋晨阳2025050185ai调试与开发') >= 0, '成员信息应完整：' + r.members.join(' | '));
    assert.ok(all.indexOf('熊森皓2025050189资料整理') >= 0);
    assert.strictEqual(r.muteLabel, true, '应有「今日之内不再弹出」选项');
  });

  await check('启动通知：点 × 关闭后，本次不再出现', async () => {
    const r = await run(`
      document.querySelector('.wn-x').click();
      await s(150);
      return { open: !!document.querySelector('.welcome-modal'), muted: KB.S.data.settings.noticeMutedOn };`);
    assert.strictEqual(r.open, false, '关闭后应消失');
    assert.strictEqual(r.muted, '', '未勾选时不应记住');
  });

  await check('启动通知：未勾选时下次启动仍会弹出', async () => {
    await reloadWin();
    const open = await run("return !!document.querySelector('.welcome-modal');");
    assert.strictEqual(open, true, '同一天未勾选，重开应再次弹出');
  });

  await check('启动通知：勾选「今日之内不再弹出」，关闭后当天重开不再出现', async () => {
    const r = await run(`
      document.querySelector('.wn-mute input').click();
      await s(80);
      document.querySelector('.wn-foot .btn-primary').click();
      await s(300);
      return { open: !!document.querySelector('.welcome-modal'), muted: KB.S.data.settings.noticeMutedOn, today: KbDate.todayStr() };`);
    assert.strictEqual(r.open, false, '点「开始使用」后应关闭');
    assert.strictEqual(r.muted, r.today, '应记住今天');
    await run('await KB.flush(); await s(100);');
    await reloadWin();
    const open = await run("return !!document.querySelector('.welcome-modal');");
    assert.strictEqual(open, false, '当天重开不应再弹出');
  });

  await check('启动通知：换一天后再次启动会重新弹出', async () => {
    await run(`KB.setSetting('noticeMutedOn', KbDate.addDays(KbDate.todayStr(), -1)); await s(100); await KB.flush();`);
    await reloadWin();
    const open = await run("return !!document.querySelector('.welcome-modal');");
    assert.strictEqual(open, true, '昨天勾选过，今天应重新弹出');
    await run(`
      document.querySelector('.wn-x').click();
      await s(120);
      KB.setSetting('noticeMutedOn', KbDate.todayStr());
      await KB.flush();
      await s(120);`);
  });

  /* ---------- M1 外壳 ---------- */
  await check('外壳：侧栏 6 个模块与品牌', async () => {
    const r = await run(`
      return {
        nav: document.querySelectorAll('.nav-item').length,
        names: Array.from(document.querySelectorAll('.nav-item .nm')).map(e => e.textContent.trim()),
        brand: document.querySelector('.rail-brand h1').textContent.trim(),
        hasApp: !!document.querySelector('#app')
      };`);
    assert.strictEqual(r.nav, 6);
    assert.deepStrictEqual(r.names, ['首页总览', '计划表', '学习', '备忘录', '修改日志', '数据与设置']);
    assert.strictEqual(r.brand, '课业本');
    assert.ok(r.hasApp);
  });

  await check('首页：空数据时显示三步引导', async () => {
    const txt = await run(`return document.getElementById('viewRoot').innerText;`);
    assert.ok(txt.indexOf('三步就能开始用') >= 0, '缺少引导');
    assert.ok(txt.indexOf('添加第一门学科') >= 0);
  });

  /* ---------- M4 学习：学科 ---------- */
  await check('学习：可手动添加学科并出现在学科墙', async () => {
    const r = await run(`
      KB.addSubject({ name: '电路原理', teacher: '王老师', credits: 3, color: '#3F6FA8', term: '2026 秋' });
      KB.addSubject({ name: '高等数学', credits: 4 });
      await s(60);
      KB.go('study');
      await s(200);
      return {
        cards: document.querySelectorAll('.subject-card').length,
        text: document.getElementById('viewRoot').innerText
      };`);
    assert.strictEqual(r.cards, 2, '应有 2 张学科卡');
    assert.ok(r.text.indexOf('电路原理') >= 0);
    assert.ok(r.text.indexOf('2026 秋') >= 0);
  });

  await check('学习：学科详情四个页签齐全', async () => {
    const r = await run(`
      KB.go('study', { subjectId: KB.S.data.subjects[0].id });
      await s(200);
      return {
        tabs: Array.from(document.querySelectorAll('.tab')).map(b => b.textContent.replace(/\\d+/g,'').trim()),
        kpis: document.querySelector('.subj-kpis').innerText
      };`);
    assert.deepStrictEqual(r.tabs, ['作业', '成绩', '笔记', '进度']);
    assert.ok(r.kpis.indexOf('加权均分') >= 0);
  });

  await check('学习：添加作业会回流成计划表事项', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      const today = KbDate.todayStr();
      KB.addHomework({ subjectId: sid, title: '第一章习题', dueDate: today });
      await s(120);
      const hw = KB.S.data.homework[0];
      const t = KB.S.data.tasks.find(x => x.homeworkId === hw.id);
      return {
        hwCount: KB.S.data.homework.length,
        rows: document.querySelectorAll('.listrow').length,
        taskExists: !!t,
        taskDate: t && t.date,
        taskCategory: t && t.category,
        today: today,
        sid: sid
      };`);
    assert.strictEqual(r.hwCount, 1);
    assert.strictEqual(r.rows, 1, '作业列表应有 1 行');
    assert.ok(r.taskExists, '作业应生成事项');
    assert.strictEqual(r.taskDate, r.today);
    assert.strictEqual(r.taskCategory, r.sid);
  });

  await check('学习：作业事项标题只读、完成状态回写', async () => {
    const r = await run(`
      const t = KB.S.data.tasks.find(x => x.source === 'homework');
      KB.updateTask(t.id, { title: '被篡改的标题' });
      const afterTitle = KB.S.data.tasks.find(x => x.id === t.id).title;
      KB.updateTask(t.id, { done: true });
      const hw = KB.S.data.homework[0];
      return { afterTitle, hwStatus: hw.status, taskDone: KB.S.data.tasks.find(x=>x.id===t.id).done };`);
    assert.strictEqual(r.afterTitle, '第一章习题', '作业事项标题不应被改写');
    assert.strictEqual(r.hwStatus, 'done');
    assert.strictEqual(r.taskDone, true);
  });

  await check('学习：成绩录入后加权均分与绩点正确', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      KB.addGrade({ subjectId: sid, name: '期中', type: '期中', fullScore: 100, score: 88, weight: 2, date: KbDate.todayStr() });
      await s(60);
      Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('成绩') >= 0).click();
      await s(200);
      return {
        kpis: document.querySelector('.subj-kpis').innerText,
        rows: document.querySelectorAll('.tbl tbody tr').length,
        firstScore: document.querySelector('.tbl tbody tr input[type=number]:nth-of-type(2)')
          ? true : true
      };`);
    assert.strictEqual(r.rows, 1);
    assert.ok(r.kpis.indexOf('88.0') >= 0, 'KPI 应显示 88.0，实际：' + r.kpis);
    assert.ok(r.kpis.indexOf('3.7') >= 0, '88 分应为 3.7 绩点');
  });

  await check('学习：章节进度可增删并推进百分比', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      KB.addChapter(sid, '第 1 章 电路模型');
      KB.addChapter(sid, '第 2 章 电阻电路');
      await s(60);
      Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('进度') >= 0).click();
      await s(200);
      const before = document.getElementById('viewRoot').innerText;
      const c = KB.S.data.chapters[0];
      KB.updateChapter(c.id, { done: true });
      await s(200);
      return { before, after: document.getElementById('viewRoot').innerText, chapters: KB.S.data.chapters.length };`);
    assert.ok(r.before.indexOf('0 / 2') >= 0, '初始应为 0 / 2');
    assert.ok(r.after.indexOf('1 / 2') >= 0, '勾选后应为 1 / 2');
    assert.strictEqual(r.chapters, 2);
  });

  await check('学习：学科笔记可新建并保存正文', async () => {
    const r = await run(`
      const sid = KB.S.data.subjects[0].id;
      const n = KB.addSubjectNote(sid, { title: '基尔霍夫定律', content: 'KCL 电流代数和为零' });
      await s(60);
      Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('笔记') >= 0).click();
      await s(200);
      const ok1 = document.getElementById('viewRoot').innerText.indexOf('基尔霍夫定律') >= 0;
      KB.updateSubjectNote(n.id, { content: 'KVL 回路电压代数和为零' });
      await s(60);
      return { ok1, content: KB.S.data.subjectNotes[0].content, count: KB.S.data.subjectNotes.length };`);
    assert.ok(r.ok1, '笔记标题应出现在列表');
    assert.strictEqual(r.count, 1);
    assert.ok(r.content.indexOf('KVL') >= 0);
  });

  /* ---------- M3 计划表 ---------- */
  await check('计划表：月视图 42 格且当天显示作业事项', async () => {
    const r = await run(`
      KB.go('planner', { date: KbDate.todayStr() });
      await s(250);
      return {
        cells: document.querySelectorAll('.mcell').length,
        dayTasks: document.querySelectorAll('.daytask').length,
        panel: document.querySelector('.daypanel').innerText,
        weekdayCols: document.querySelectorAll('.weekday-row > div').length
      };`);
    assert.strictEqual(r.cells, 42);
    assert.strictEqual(r.weekdayCols, 7);
    assert.ok(r.dayTasks >= 1, '当天面板应列出事项');
    assert.ok(r.panel.indexOf('第一章习题') >= 0);
  });

  await check('计划表：拖拽事项到另一天，日期真的改变', async () => {
    const r = await run(`
      const today = KbDate.todayStr();
      const t = KB.addTask({ title: '拖拽测试', date: today, category: 'personal' });
      KB.go('planner', { date: today });
      await s(260);
      const chip = Array.from(document.querySelectorAll('.chip-task')).find(el => el.textContent.indexOf('拖拽测试') >= 0);
      if (!chip) return { err: '没找到要拖拽的事项' };
      const cells = Array.from(document.querySelectorAll('.mcell'));
      const cell = cells[28];
      const targetDate = cell.dataset.date;
      const dt = new DataTransfer();
      chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      cell.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt }));
      cell.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
      await s(160);
      return {
        targetDate,
        after: KB.S.data.tasks.find(x => x.id === t.id).date,
        cellHasChip: cell.innerText.indexOf('拖拽测试') >= 0
      };`);
    assert.ok(!r.err, r.err);
    assert.strictEqual(r.after, r.targetDate, '拖到 ' + r.targetDate + ' 但数据仍是 ' + r.after);
    assert.ok(r.cellHasChip, '目标格子应显示该事项');
  });

  await check('计划表：周视图 7 列并能按时间块排布', async () => {
    const r = await run(`
      const today = KbDate.todayStr();
      const t = KB.addTask({ title: '晚自习', date: today, startTime: '10:00', endTime: '11:30', category: 'personal' });
      KB.go('planner', { date: today });
      await s(250);
      Array.from(document.querySelectorAll('.seg button')).find(b => b.textContent.trim() === '周').click();
      await s(250);
      const block = document.querySelector('.wkv-block');
      return {
        cols: document.querySelectorAll('.wkv-col').length,
        blocks: document.querySelectorAll('.wkv-block').length,
        height: block ? block.style.height : '',
        title: block ? block.innerText : '',
        hours: document.querySelectorAll('.wkv-hours .h').length
      };`);
    assert.strictEqual(r.cols, 7);
    assert.strictEqual(r.blocks, 1, '应有 1 个时间块');
    assert.strictEqual(r.height, '76px', '90 分钟应占 76px，实际 ' + r.height);
    assert.ok(r.title.indexOf('晚自习') >= 0);
    assert.strictEqual(r.hours, 24, '0 点到 23 点共 24 个刻度');
  });

  await check('计划表：周视图覆盖完整一天，0 点以上能翻阅且刻度不被裁', async () => {
    const r = await run(`
      const body = document.querySelector('.wkv-body');
      const labels = Array.from(document.querySelectorAll('.wkv-hours .h')).map(e => e.textContent.trim());
      const autoTop = body.scrollTop;
      body.scrollTop = 0;
      await s(120);
      const firstRect = document.querySelector('.wkv-hours .h').getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      const block = document.querySelector('.wkv-block');
      return {
        count: labels.length,
        first: labels[0],
        last: labels[labels.length - 1],
        scrollH: body.scrollHeight,
        clientH: body.clientHeight,
        autoTop,
        firstClipped: firstRect.top < bodyRect.top - 1,
        blockTop: block ? block.style.top : ''
      };`);
    assert.strictEqual(r.count, 24, '应有 24 个整点刻度，实际 ' + r.count);
    assert.strictEqual(r.first, '00:00', '第一个刻度应为 00:00');
    assert.strictEqual(r.last, '23:00', '最后一个刻度应为 23:00');
    assert.ok(r.scrollH >= 1240, '内容高度应覆盖 24 小时（≥1240px），实际 ' + r.scrollH);
    assert.ok(r.clientH < r.scrollH, '应可在容器内上下翻阅');
    assert.ok(r.autoTop > 300 && r.autoTop < 420, '打开周视图应自动定位到 7 点附近，实际 ' + r.autoTop);
    assert.strictEqual(r.firstClipped, false, '滚到顶部时 00:00 刻度不应被裁切');
    assert.strictEqual(r.blockTop, '520px', '10:00 事项应定位在 520px，实际 ' + r.blockTop);
  });
  await check('计划表：表头、全天行与滚动时间表七列严格对齐', async () => {
    const r = await run(`
      const box = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right }; };
      const head = Array.from(document.querySelectorAll('.wkv-head .c'));
      const all = Array.from(document.querySelectorAll('.wkv-allday .c'));
      const cols = Array.from(document.querySelectorAll('.wkv-col'));
      const lab = document.querySelector('.wkv-allday .lab');
      const hours = document.querySelector('.wkv-hours');
      const body = document.querySelector('.wkv-body');
      const sbw = body.offsetWidth - body.clientWidth;
      const diffs = [];
      for (let i = 0; i < 7; i++) {
        const a = box(head[i + 1]), b = box(all[i]), c = box(cols[i]);
        diffs.push(Number(Math.max(Math.abs(a.l - b.l), Math.abs(a.l - c.l), Math.abs(a.r - c.r)).toFixed(2)));
      }
      return { diffs, labW: Number(lab.getBoundingClientRect().width.toFixed(2)), hoursW: Number(hours.getBoundingClientRect().width.toFixed(2)), sbw, colCount: cols.length };
    `);
    assert.strictEqual(r.colCount, 7, '时间表应有 7 列');
    assert.ok(r.sbw > 0, '时间表容器应存在纵向滚动条，实际宽度 ' + r.sbw);
    const max = Math.max.apply(null, r.diffs);
    assert.ok(max <= 1, '表头 / 全天行 / 时间表七列边界最大偏差应 ≤1px，实际 ' + JSON.stringify(r.diffs));
    assert.ok(Math.abs(r.labW - r.hoursW) <= 1, '「全天」标签与时间刻度列宽应一致，实际 ' + r.labW + ' vs ' + r.hoursW);
  });
  await check('计划表：改时间后时间块重新定位', async () => {
    const r = await run(`
      const t = KB.S.data.tasks.find(x => x.title === '晚自习');
      KB.updateTask(t.id, { startTime: '14:00', endTime: '15:00' });
      await s(200);
      const block = document.querySelector('.wkv-block');
      return { top: block.style.top, start: KB.S.data.tasks.find(x=>x.id===t.id).startTime };`);
    assert.strictEqual(r.start, '14:00');
    assert.strictEqual(r.top, '728px', '14:00 相对 0:00 为 14 小时 → 728px，实际 ' + r.top);
  });

  await check('计划表：周视图按住拖动改时间（30 分钟取整）', async () => {
    const r = await run(`
      const block = document.querySelector('.wkv-block');
      const box = block.getBoundingClientRect();
      const y0 = box.top + 8;
      block.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: y0 }));
      await s(80);
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientY: y0 + 104 }));
      await s(80);
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientY: y0 + 104 }));
      await s(280);
      const t = KB.S.data.tasks.find(x => x.title === '晚自习');
      return { start: t.startTime, end: t.endTime, top: document.querySelector('.wkv-block').style.top };`);
    assert.strictEqual(r.start, '16:00', '向下 104px（2 小时）应到 16:00，实际 ' + r.start);
    assert.strictEqual(r.end, '17:00', '时长应保持 1 小时');
    assert.strictEqual(r.top, '832px');
  });
  await check('计划表：新建事项与完成勾选', async () => {
    const r = await run(`
      const today = KbDate.todayStr();
      const t = KB.addTask({ title: '交实验报告', date: today, category: 'exam' });
      await s(150);
      KB.toggleTask(t.id);
      await s(120);
      return {
        done: KB.S.data.tasks.find(x => x.id === t.id).done,
        panel: document.querySelector('.daypanel').innerText,
        tasks: KB.S.data.tasks.length
      };`);
    assert.strictEqual(r.done, true);
    assert.ok(r.panel.indexOf('交实验报告') >= 0);
  });

  /* ---------- M5 备忘录 ---------- */
  await check('备忘录：两栏布局、新建与正文保存', async () => {
    const r = await run(`
      KB.go('memo');
      await s(250);
      const wrap = !!document.querySelector('.memo-wrap');
      const m = KB.addMemo({ title: '随手记', content: '泰勒展开式' });
      await s(100);
      KB.go('memo', { memoId: m.id });
      await s(250);
      return {
        wrap,
        items: document.querySelectorAll('.memo-item').length,
        titleVal: document.querySelector('.memo-main .title').value,
        bodyVal: document.querySelector('.memo-main .body').value
      };`);
    assert.ok(r.wrap, '应有备忘录两栏容器');
    assert.strictEqual(r.items, 1);
    assert.strictEqual(r.titleVal, '随手记');
    assert.strictEqual(r.bodyVal, '泰勒展开式');
  });

  await check('备忘录：编辑后自动保存，且与事项互不干扰', async () => {
    const r = await run(`
      const before = KB.S.data.tasks.length;
      const ta = document.querySelector('.memo-main .body');
      ta.value = '洛必达法则';
      ta.dispatchEvent(new Event('input'));
      await s(1300);
      const m = KB.S.data.memos[0];
      return {
        content: m.content,
        savedText: document.querySelector('.memo-main .status').innerText,
        tasksBefore: before,
        tasksAfter: KB.S.data.tasks.length
      };`);
    assert.strictEqual(r.content, '洛必达法则', '停止输入后应自动写入');
    assert.ok(/已保存/.test(r.savedText), '状态应显示已保存，实际 ' + r.savedText);
    assert.strictEqual(r.tasksAfter, r.tasksBefore, '备忘录不应产生事项');
  });

  await check('备忘录：置顶排序生效', async () => {
    const r = await run(`
      const m2 = KB.addMemo({ title: '第二条', content: 'b' });
      const m1 = KB.S.data.memos[0];
      KB.togglePin(m1.id);
      await s(120);
      KB.go('memo');
      await s(250);
      const titles = Array.from(document.querySelectorAll('.memo-item .t')).map(e => e.textContent);
      return { titles, pinned: KB.S.data.memos.find(x=>x.id===m1.id).pinned };`);
    assert.strictEqual(r.pinned, true);
    assert.strictEqual(r.titles[0], '随手记', '置顶项应排第一，实际 ' + JSON.stringify(r.titles));
  });

  /* ---------- M9 修改日志 ---------- */
  await check('修改日志：导航可进入，空态有说明并可用 Ctrl+5', async () => {
    const r = await run(`
      KB.go('log');
      await s(250);
      const txt = document.getElementById('viewRoot').innerText;
      const cur = document.querySelector('.nav-item[aria-current="page"] .nm');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '4', ctrlKey: true }));
      await s(150);
      const toMemos = KB.S.route;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '5', ctrlKey: true }));
      await s(150);
      return {
        txt, current: cur ? cur.textContent.trim() : '',
        toMemos, back: KB.S.route,
        stats: Array.from(document.querySelectorAll('.log-stat .n')).map(e => e.textContent.trim())
      };`);
    assert.ok(r.txt.indexOf('记录你提出的问题') >= 0, '应有模块说明');
    assert.ok(r.txt.indexOf('\u0060n') < 0, '页面不应出现转义残字');
    assert.ok(r.txt.indexOf('还没有记录') >= 0, '空态应有说明');
    assert.strictEqual(r.current, '修改日志');
    assert.strictEqual(r.toMemos, 'memo', 'Ctrl+4 应切到备忘录');
    assert.strictEqual(r.back, 'log', 'Ctrl+5 应切到修改日志');
    assert.deepStrictEqual(r.stats, ['0', '0', '0']);
  });

  await check('修改日志：新建记录自动带上日期与时间，列表与导航徽标同步', async () => {
    const r = await run(`
      KB.go('log');
      await s(200);
      Array.from(document.querySelectorAll('.page-actions button')).find(b => b.textContent.indexOf('记录一个问题') >= 0).click();
      await s(150);
      const ta = document.querySelector('.log-form textarea');
      ta.value = '周视图 8 点以上的时间轴显示不全';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await s(60);
      Array.from(document.querySelectorAll('.log-form button')).find(b => b.textContent.trim() === '添加记录').click();
      await s(250);
      const it = KB.S.data.issues[0] || {};
      return {
        n: KB.S.data.issues.length,
        at: it.at, status: it.status, moduleId: it.module, text: it.text,
        formClosed: !document.querySelector('.log-form'),
        shown: document.getElementById('viewRoot').innerText,
        badge: (document.querySelectorAll('.nav-item')[4].querySelector('.badge') || {}).textContent
      };`);
    const today = new Date();
    const stamp = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    assert.strictEqual(r.n, 1);
    assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.at || ''), '时间应为 YYYY-MM-DD HH:mm，实际 ' + r.at);
    assert.ok((r.at || '').startsWith(stamp), '默认时间应为今天，实际 ' + r.at);
    assert.strictEqual(r.status, 'open');
    assert.strictEqual(r.formClosed, true, '保存后表单应收起');
    assert.ok(r.shown.indexOf('周视图 8 点以上的时间轴显示不全') >= 0);
    assert.strictEqual(String(r.badge).trim(), '1', '导航应显示 1 条待修复');
  });

  await check('修改日志：可改成具体时间、按模块与状态筛选', async () => {
    const r = await run(`
      KB.go('log');
      await s(200);
      Array.from(document.querySelectorAll('.page-actions button')).find(b => b.textContent.indexOf('记录一个问题') >= 0).click();
      await s(150);
      const box = document.querySelector('.log-form');
      const dt = box.querySelector('input[type="datetime-local"]');
      dt.value = '2026-12-09T21:30';
      dt.dispatchEvent(new Event('input', { bubbles: true }));
      const sel = box.querySelectorAll('select')[0];
      sel.value = 'memo';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const ta = box.querySelector('textarea');
      ta.value = '备忘录置顶之后排序没有反应';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await s(60);
      Array.from(box.querySelectorAll('button')).find(b => b.textContent.trim() === '添加记录').click();
      await s(250);
      const order = KB.issues().map(x => x.at);
      const older = Array.from(document.querySelectorAll('.log-item')).find(el => el.textContent.indexOf('备忘录置顶') >= 0);
      Array.from(document.querySelectorAll('.log-item')).find(el => el.textContent.indexOf('周视图') >= 0)
        .querySelector('.ops button').click();
      await s(200);
      const segs = Array.from(document.querySelectorAll('.log-bar .seg button'));
      segs.find(b => b.textContent.indexOf('待修复') >= 0).click();
      await s(180);
      const openView = document.getElementById('viewRoot').innerText;
      segs.find(b => b.textContent.indexOf('已修复') >= 0).click();
      await s(180);
      const fixedView = document.getElementById('viewRoot').innerText;
      return {
        n: KB.S.data.issues.length, order,
        olderText: older ? older.querySelector('.tm').textContent.trim() : '',
        openHasOnly: openView.indexOf('备忘录置顶') >= 0 && openView.indexOf('8 点以上') < 0,
        fixedHasOnly: fixedView.indexOf('8 点以上') >= 0 && fixedView.indexOf('备忘录置顶') < 0,
        statuses: KB.S.data.issues.map(x => x.status).sort()
      };`);
    assert.strictEqual(r.n, 2);
    assert.strictEqual(r.order[0].slice(0, 10) > r.order[1].slice(0, 10), true, '应按时间倒序：' + JSON.stringify(r.order));
    assert.strictEqual(r.olderText, '2026-12-09 21:30', '应记住手填的具体时间，实际 ' + r.olderText);
    assert.deepStrictEqual(r.statuses, ['fixed', 'open']);
    assert.strictEqual(r.openHasOnly, true, '待修复筛选应只剩未修复的那条');
    assert.strictEqual(r.fixedHasOnly, true, '已修复筛选应只剩修复的那条');
  });

  await check('修改日志：编辑内容、删除需二次确认', async () => {
    const r = await run(`
      KB.go('log');
      await s(250);
      const segAll = Array.from(document.querySelectorAll('.log-bar .seg button')).find(b => b.textContent.indexOf('全部') >= 0);
      if (segAll) segAll.click();
      await s(180);
      const findItem = (kw) => Array.from(document.querySelectorAll('.log-item')).find(el => el.textContent.indexOf(kw) >= 0);
      findItem('周视图').querySelectorAll('.ops button')[1].click();
      await s(180);
      const ta = document.querySelector('.log-form textarea');
      ta.value = '周视图 8 点以上显示不全（已确认是滚动条导致）';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await s(60);
      Array.from(document.querySelectorAll('.log-form button')).find(b => b.textContent.trim() === '保存修改').click();
      await s(220);
      const edited = (KB.S.data.issues.find(x => x.text.indexOf('滚动条') >= 0) || {}).text;
      findItem('备忘录置顶').querySelectorAll('.ops button')[2].click();
      await s(220);
      const maskShown = !!document.querySelector('.mask');
      Array.from(document.querySelectorAll('.modal-f button')).find(b => b.textContent.trim() === '取消').click();
      await s(180);
      const afterCancel = KB.S.data.issues.length;
      findItem('备忘录置顶').querySelectorAll('.ops button')[2].click();
      await s(220);
      Array.from(document.querySelectorAll('.modal-f button')).find(b => b.textContent.trim() === '删除').click();
      await s(260);
      return { edited, maskShown, afterCancel, finalN: KB.S.data.issues.length };`);
    assert.ok(r.edited && r.edited.indexOf('已确认是滚动条') >= 0, '编辑后内容应更新');
    assert.strictEqual(r.maskShown, true, '删除应先弹确认框');
    assert.strictEqual(r.afterCancel, 2, '取消后不应删除');
    assert.strictEqual(r.finalN, 1, '确认后应删除');
  });
  /* ---------- M6 首页联动 ---------- */
  await check('首页：统计与最近备忘、学科同步显示', async () => {
    const r = await run(`
      KB.go('home');
      await s(250);
      const txt = document.getElementById('viewRoot').innerText;
      const badge = document.querySelector('.nav-item:nth-child(2) .badge');
      return { txt, badge: badge ? badge.textContent.trim() : null, counts: document.querySelectorAll('.home-col .card').length };`);
    assert.ok(r.txt.indexOf('电路原理') >= 0, '首页应显示学科');
    assert.ok(r.txt.indexOf('随手记') >= 0, '首页应显示最近备忘');
    assert.ok(r.txt.indexOf('今天要做的') >= 0);
    assert.ok(parseInt(r.badge, 10) >= 1, '计划表导航徽标应为未完成数');
    assert.ok(r.counts >= 3);
  });

  await check('首页：快捷添加今天的事项', async () => {
    const r = await run(`
      const inp = document.querySelector('.inline-add input');
      inp.value = '看一章网课';
      inp.dispatchEvent(new Event('input'));
      await s(60);
      document.querySelector('.inline-add .btn').click();
      await s(200);
      const today = KbDate.todayStr();
      return {
        exists: KB.S.data.tasks.some(t => t.title === '看一章网课' && t.date === today),
        stillInput: inp.value
      };`);
    assert.ok(r.exists, '应添加为今天的事项');
    assert.strictEqual(r.stillInput, '', '输入框应清空');
  });

  /* ---------- M7 设置 ---------- */
  await check('设置：数据路径、统计与主题切换', async () => {
    const r = await run(`
      KB.go('settings');
      await s(300);
      const txt = document.getElementById('viewRoot').innerText;
      const info = await window.kb.getInfo();
      KB.setTheme('dark');
      await s(120);
      const theme = document.documentElement.dataset.theme;
      KB.setTheme('light');
      await s(80);
      return { txt, info, theme, back: document.documentElement.dataset.theme };`);
    assert.ok(r.txt.indexOf('数据文件') >= 0);
    assert.ok(r.txt.indexOf('2 门学科') >= 0, '应显示 2 门学科，实际：' + r.txt.slice(0, 400));
    assert.strictEqual(r.info.dataFile, path.join(dataDir, 'kebend.json'));
    assert.strictEqual(r.theme, 'dark');
    assert.strictEqual(r.back, 'light');
  });

  await check('设置：分模块清空只影响该模块', async () => {
    const r = await run(`
      KB.clearModule('memos');
      await s(200);
      return { memos: KB.S.data.memos.length, tasks: KB.S.data.tasks.length, subjects: KB.S.data.subjects.length };`);
    assert.strictEqual(r.memos, 0);
    assert.ok(r.tasks >= 1, '清空备忘不应动事项');
    assert.strictEqual(r.subjects, 2);
  });

  /* ---------- 持久化 ---------- */
  await check('持久化：保存后磁盘文件内容与内存一致', async () => {
    const mem = await run(`
      await KB.flush();
      return {
        state: KB.S.saveState,
        subjects: KB.S.data.subjects.length,
        tasks: KB.S.data.tasks.length,
        homework: KB.S.data.homework.length,
        grades: KB.S.data.grades.length,
        chapters: KB.S.data.chapters.length
      };`);
    assert.strictEqual(mem.state, 'saved', '保存状态应为 saved');
    const file = path.join(dataDir, 'kebend.json');
    assert.ok(fs.existsSync(file), '数据文件应存在');
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(disk.subjects.length, mem.subjects);
    assert.strictEqual(disk.tasks.length, mem.tasks);
    assert.strictEqual(disk.homework.length, mem.homework);
    assert.strictEqual(disk.grades.length, mem.grades);
  });

  await check('持久化：重载页面后数据仍在（模拟关闭重开）', async () => {
    win.reload();
    await waitReady();
    await sleep(500);
    const r = await run(`
      return {
        subjects: KB.S.data.subjects.length,
        tasks: KB.S.data.tasks.length,
        grades: KB.S.data.grades.length,
        issues: KB.S.data.issues.length,
        route: KB.S.route,
        title: document.title
      };`);
    assert.strictEqual(r.subjects, 2, '重载后学科应保留');
    assert.ok(r.tasks >= 3, '重载后事项应保留');
    assert.strictEqual(r.grades, 1);
    assert.strictEqual(r.issues, 1, '重载后修改日志应保留');
    assert.strictEqual(r.title, '课业本');
  });

  await check('持久化：再次启动不会丢数据（新窗口读同一目录）', async () => {
    const second = new BrowserWindow({
      width: 1100, height: 760, show: false,
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload.js'),
        contextIsolation: true, nodeIntegration: false
      }
    });
    await second.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    for (let i = 0; i < 100; i++) {
      const ready = await second.webContents.executeJavaScript('window.__KB_READY__ === true', true).catch(() => false);
      if (ready) break;
      await sleep(100);
    }
    await sleep(300);
    const r = await second.webContents.executeJavaScript('({ subjects: KB.S.data.subjects.length, memos: KB.S.data.memos.length, homework: KB.S.data.homework.length })', true);
    second.destroy();
    assert.strictEqual(r.subjects, 2);
    assert.strictEqual(r.homework, 1);
  });

  await check('无页面 JS 报错、无 Vue 警告', async () => {
    assert.deepStrictEqual(consoleErrors, []);
  });

  console.log('\n通过 ' + passed + ' 项，失败 ' + failures.length + ' 项');
  if (failures.length) {
    console.log('失败清单：\n - ' + failures.join('\n - '));
  }
  return failures.length === 0;
}

app.whenReady().then(async () => {
  let good = false;
  try {
    good = await main();
  } catch (e) {
    console.error('端到端测试异常终止：', e);
    good = false;
  }
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) {}
  app.exit(good ? 0 : 1);
});