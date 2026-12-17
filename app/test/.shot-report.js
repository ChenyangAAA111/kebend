'use strict';
/**
 * 报告截图脚本：启动真实窗口，填入示例数据，逐页截图。
 * 运行：npx electron test/.shot-report.js <输出目录>
 */
process.env.KB_E2E = '1';

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const store = require('../data-layer');
const { registerIpc } = require('../ipc');

app.commandLine.appendSwitch('force-device-scale-factor', '2');

const outDir = process.argv[2] || path.join(os.tmpdir(), 'kb-report-shots');
const dataDir = path.join(os.tmpdir(), '课业本示例数据');
const seedFile = path.join(os.tmpdir(), 'kb-stage', '课业本-交付包', 'dist', 'win-unpacked', 'data', 'kebend.json');

let win = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(code) {
  return win.webContents.executeJavaScript('(async () => { const s=(ms)=>new Promise(r=>setTimeout(r,ms)); ' + code + ' })()', true);
}

async function waitReady() {
  for (let i = 0; i < 150; i++) {
    try {
      if (await win.webContents.executeJavaScript('window.__KB_READY__ === true', true)) return;
    } catch (e) { /* loading */ }
    await sleep(100);
  }
  throw new Error('页面未就绪');
}

async function shot(name) {
  await sleep(650);
  const img = await win.webContents.capturePage();
  const resized = img.resize({ width: 1800 });
  fs.writeFileSync(path.join(outDir, name + '.png'), resized.toPNG());
  console.log('shot ' + name);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  // 每次从干净的种子开始（含 13 条修改日志、无个人数据）
  if (fs.existsSync(seedFile)) fs.copyFileSync(seedFile, path.join(dataDir, 'kebend.json'));
  for (const f of ['backups']) {
    const p = path.join(dataDir, f);
    if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
  }

  store.resolveDirs({ dataDir });
  registerIpc({ dataDir, appVersion: '1.0.0' });

  win = new BrowserWindow({
    width: 1440,
    height: 900,
    show: true,
    backgroundColor: '#F6F4EE',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  await win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  await waitReady();
  await sleep(400);

  // 报告用浅色主题（更适合打印）
  await win.webContents.executeJavaScript("KB.setTheme('light')", true);
  await sleep(500);

  // 1. 欢迎卡片
  if (!(await win.webContents.executeJavaScript('KB.S.welcome.open', true))) {
    await win.webContents.executeJavaScript('KB.S.welcome.open = true', true);
  }
  await shot('01-welcome');
  await win.webContents.executeJavaScript('KB.closeWelcome(false)', true);
  await sleep(300);

  // 2. 填入示例数据
  await run(`
    const S = [
      KB.addSubject({ name: '高等数学', credits: 4, color: '#3F6FA8' }),
      KB.addSubject({ name: '大学物理', credits: 3.5, color: '#7B5EA7' }),
      KB.addSubject({ name: '电路原理', credits: 3, color: '#B4463C' }),
      KB.addSubject({ name: '大学英语', credits: 2, color: '#4B8B6B' })
    ];
    const [math, phy, cir, eng] = S;
    const t = KbDate.todayStr();
    const d = (n) => KbDate.addDays(t, n);
    KB.addTask({ title: '高等数学（3-4节）', date: t, startTime: '08:00', endTime: '09:40', category: math.id });
    KB.addTask({ title: '大学物理（5-6节）', date: t, startTime: '10:00', endTime: '11:40', category: phy.id });
    KB.addTask({ title: '电路原理实验', date: t, startTime: '14:00', endTime: '15:40', category: cir.id });
    KB.addTask({ title: '英语角', date: t, startTime: '16:00', endTime: '17:00', category: eng.id });
    KB.addTask({ title: '晚自习：习题+错题', date: t, startTime: '19:00', endTime: '21:30', category: 'personal' });
    KB.addTask({ title: '交高数第7章作业', date: d(1), startTime: '08:30', endTime: '09:00', category: math.id });
    KB.addTask({ title: '小组讨论：物理实验报告', date: d(1), startTime: '13:00', endTime: '14:00', category: phy.id });
    KB.addTask({ title: '人工智能通识 期末考试', date: d(4), startTime: '09:00', endTime: '11:00', category: 'exam' });
    KB.addTask({ title: '复习：电路第三章', date: d(2), startTime: '20:00', endTime: '21:30', category: cir.id });
    KB.addTask({ title: '充电费', date: d(-2), startTime: '09:00', endTime: '09:30', category: 'personal' });
    KB.addHomework({ subjectId: math.id, title: '第7章 微分方程 习题 1-20', dueDate: d(1) });
    KB.addHomework({ subjectId: phy.id, title: '实验报告：牛顿环测曲率半径', dueDate: d(3) });
    KB.addHomework({ subjectId: cir.id, title: '第3章 戴维南定理作业', dueDate: d(5) });
    KB.addHomework({ subjectId: eng.id, title: 'Unit 5 作文', dueDate: d(6) });
    const gdate = '2026-11-20';
    KB.addGrade({ subjectId: math.id, name: '期中考试', type: '期中', fullScore: 100, score: 86, weight: 1, date: gdate });
    KB.addGrade({ subjectId: math.id, name: '平时作业', type: '平时', fullScore: 100, score: 92, weight: 1, date: gdate });
    KB.addGrade({ subjectId: phy.id, name: '期中考试', type: '期中', fullScore: 100, score: 78, weight: 1, date: gdate });
    KB.addGrade({ subjectId: phy.id, name: '实验成绩', type: '平时', fullScore: 100, score: 85, weight: 1, date: gdate });
    KB.addGrade({ subjectId: cir.id, name: '期中考试', type: '期中', fullScore: 100, score: 81, weight: 1, date: gdate });
    for (let i = 1; i <= 8; i++) KB.addChapter(math.id, '第' + i + '章');
    for (const c of KB.S.data.chapters.filter(x => x.subjectId === math.id).slice(0, 5)) KB.updateChapter(c.id, { done: true });
    for (let i = 1; i <= 6; i++) KB.addChapter(phy.id, '第' + i + '章');
    for (const c of KB.S.data.chapters.filter(x => x.subjectId === phy.id).slice(0, 4)) KB.updateChapter(c.id, { done: true });
    for (let i = 1; i <= 7; i++) KB.addChapter(cir.id, '第' + i + '章');
    for (const c of KB.S.data.chapters.filter(x => x.subjectId === cir.id).slice(0, 3)) KB.updateChapter(c.id, { done: true });
    KB.addSubjectNote(math.id, { title: '极限与连续 · 易错点', content: '1. 等价无穷小替换只适用于乘除，加减需谨慎；\\n2. 洛必达前先验证 0/0 或 ∞/∞；\\n3. 连续性与可导性的关系：可导必连续，连续不一定可导。' });
    KB.addSubjectNote(cir.id, { title: '戴维南定理小结', content: '任意含源二端网络可等效为电压源 Uoc 与电阻 Req 串联。\\n求 Uoc：开路电压；求 Req：独立源置零后的等效电阻。' });
    KB.addMemo({ title: '下周要办的事', content: '① 交物理实验报告（周三前）\\n② 高数第7章作业（周五）\\n③ 找老师问电路第三题的解法', pinned: true });
    KB.addMemo({ title: '电路第三章 疑问', content: '叠加定理和戴维南定理的适用条件有什么区别？含受控源时怎么处理？' });
    KB.addMemo({ title: '课程作业分工', content: '蒋晨阳：AI 调试与开发\\n艾正宇：UI 设计\\n张艺缤：测试与文档\\n熊森皓：资料整理' });
    await KB.flush();
    await s(300);
    return true;`);

  // 3. 首页总览
  await run(`KB.go('home'); await s(500)`);
  await shot('02-home');

  // 4. 计划表 · 月视图
  await run(`KB.go('planner', { date: KbDate.todayStr() }); await s(600)`);
  await shot('03-planner-month');

  // 5. 计划表 · 周视图
  await run(`
    Array.from(document.querySelectorAll('.seg button')).find(b => b.textContent.trim() === '周').click();
    await s(700);`);
  await shot('04-planner-week');

  // 6. 学习模块 · 学科列表
  await run(`KB.go('study'); await s(600)`);
  await shot('05-study');

  // 7. 学习模块 · 学科详情（成绩）
  await run(`
    const sid = KB.S.data.subjects[0].id;
    KB.go('study', { subjectId: sid });
    await s(600);
    const tab = Array.from(document.querySelectorAll('.tab')).find(b => b.textContent.indexOf('成绩') >= 0);
    if (tab) tab.click();
    await s(600);`);
  await shot('06-study-grades');

  // 8. 备忘录
  await run(`KB.go('memo'); await s(600)`);
  await shot('07-memo');

  // 9. 修改日志
  await run(`KB.go('log'); await s(600)`);
  await shot('08-log');

  // 10. 数据与设置
  await run(`KB.go('settings'); await s(600)`);
  await shot('09-settings');

  console.log('done ' + outDir);
  app.exit(0);
}

app.whenReady().then(() => {
  main().catch((e) => {
    console.error('截图失败', e);
    app.exit(1);
  });
});
