'use strict';
/**
 * 课程报告生成器：把截图与正文排版成 A4 文档，并用 Chromium 打印为 PDF。
 * 运行：npx electron ./报告素材/.build-report.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const SHOT = path.join(__dirname, '截图');
const HTML = path.join(__dirname, '报告源码.html');
const PDF = path.join(ROOT, '人工智能通识-课业本课程报告.pdf');
const DATA = path.join(ROOT, 'dist', 'win-unpacked', 'data', 'kebend.json');

const MODULE_NAMES = {
  home: '首页总览', planner: '计划表', study: '学习',
  memo: '备忘录', log: '修改日志', settings: '数据与设置', all: '全局'
};

function img(name) {
  const p = path.join(SHOT, name + '.png');
  if (!fs.existsSync(p)) throw new Error('缺少截图：' + p);
  return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
}

function issues() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    return (d.issues || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
  } catch (e) { return []; }
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fig(name, no, title, body) {
  return `
<figure>
  <img src="${img(name)}" alt="${esc(title)}">
  <figcaption>图 ${no}　${esc(title)}${body ? '——' + esc(body) : ''}</figcaption>
</figure>`;
}

function buildHtml() {
  const list = issues();

  const issueRows = list.map((it, i) => `<tr>
    <td class="c">${i + 1}</td>
    <td class="nw">${esc(it.at)}</td>
    <td class="c nw">${esc(MODULE_NAMES[it.module] || it.module)}</td>
    <td>${esc(it.text)}</td>
    <td class="c nw">${it.status === 'fixed' ? '已修复' : '待修复'}</td>
    <td class="sm">${esc(it.fixNote)}</td>
  </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<title>人工智能通识课程报告 · 课业本</title>
<style>
  @page { size: A4; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Microsoft YaHei", "Segoe UI", sans-serif;
    font-size: 10.5pt; line-height: 1.78; color: #2a2a26;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  h1, h2, h3, h4 { font-family: SimSun, "Songti SC", serif; color: #1c4a3c; margin: 0; font-weight: 700; }
  p { margin: 0 0 3.2mm; text-align: justify; }
  p.ind { text-indent: 2em; }
  .lead { color: #4a4a44; }

  /* 封面 */
  .cover { height: 246mm; display: flex; flex-direction: column; justify-content: center; padding-top: 6mm; }
  .cover .kicker { font-size: 10pt; letter-spacing: .22em; color: #6b6a5e; margin-bottom: 8mm; }
  .cover .rule { width: 26mm; height: 1.1mm; background: #1c4a3c; margin-bottom: 8mm; }
  .cover h1 { font-size: 26pt; line-height: 1.45; letter-spacing: .01em; }
  .cover .sub { font-family: SimSun, serif; font-size: 12.5pt; color: #4a4a40; margin-top: 6mm; line-height: 1.9; }
  .cover .meta { margin-top: 26mm; font-size: 10pt; color: #3d3d36; }
  .cover .meta table { border-collapse: collapse; }
  .cover .meta td { padding: 1.6mm 8mm 1.6mm 0; vertical-align: top; }
  .cover .meta td.k { color: #7a7a6e; white-space: nowrap; }
  .cover .foot { margin-top: 18mm; font-size: 8.6pt; color: #8a8a7e; line-height: 1.7; border-top: .3mm solid #d9d6c8; padding-top: 4mm; }

  /* 章节 */
  h2 { font-size: 15pt; margin: 8mm 0 5mm; padding-bottom: 2.6mm; border-bottom: .5mm solid #1c4a3c; break-after: avoid; }
  h2 .no { font-size: 11pt; color: #8a8a7e; margin-right: 3mm; letter-spacing: .06em; }
  h3 { font-size: 11.6pt; margin: 6mm 0 2.4mm; break-after: avoid; }
  h3 .no { color: #7d8a80; margin-right: 2mm; font-size: 10pt; }
  section { break-before: auto; }
  section.pb { break-before: page; }
  section:first-of-type h2 { margin-top: 0; }

  /* 图表 */
  figure { margin: 3mm 0 6mm; break-inside: avoid; }
  figure img { width: 100%; display: block; border: .25mm solid #d5d2c4; border-radius: 1.2mm; }
  figcaption { font-size: 8.6pt; color: #6d6d63; text-align: center; margin-top: 2mm; line-height: 1.6; }

  table.t { width: 100%; border-collapse: collapse; font-size: 9pt; margin: 2mm 0 5mm; }
  table.t thead { display: table-header-group; }
  table.t tr { break-inside: avoid; }
  table.t th, table.t td { border: .25mm solid #d5d2c4; padding: 1.8mm 2.2mm; vertical-align: top; line-height: 1.6; }
  table.t th { background: #efede2; font-family: SimSun, serif; font-weight: 700; color: #23372f; text-align: left; }
  table.t td.c { text-align: center; }
  table.t td.nw { white-space: nowrap; }
  table.t td.sm { font-size: 8.4pt; color: #4a4a44; }
  table.t tr:nth-child(even) td { background: #faf9f3; }

  .box { border-left: .9mm solid #1c4a3c; background: #f4f2e8; padding: 3.4mm 4.2mm; margin: 3mm 0 5mm; font-size: 9.6pt; line-height: 1.75; break-inside: avoid; }
  .box b { color: #1c4a3c; }
  ul, ol { margin: 0 0 3.4mm; padding-left: 6mm; }
  li { margin-bottom: 1.4mm; }
  .arch { font-family: Consolas, "Courier New", monospace; font-size: 8.4pt; line-height: 1.65; background: #f7f6ef; border: .25mm solid #ddd9c9; padding: 3.6mm 4mm; white-space: pre; break-inside: avoid; }
  .note { font-size: 8.6pt; color: #7a7a70; }
  .tagline { font-family: SimSun, serif; font-size: 10.6pt; color: #1c4a3c; }
</style></head>
<body>

<!-- ============ 封面 ============ -->
<div class="cover">
  <div class="kicker">人 工 智 能 通 识 · 课 程 期 末 报 告</div>
  <div class="rule"></div>
  <h1>《课业本》：以生成式 AI 为协作者的<br>本地学习管理应用开发实践</h1>
  <div class="sub">——兼论人机分工、提示工程与数据自持</div>
  <div class="meta">
    <table>
      <tr><td class="k">学　　校</td><td>贵州理工学院</td></tr>
      <tr><td class="k">学　　院</td><td>人工智能与电气工程学院</td></tr>
      <tr><td class="k">课　　程</td><td>人工智能通识　　　班级：电自 255</td></tr>
      <tr><td class="k">小组成员</td><td>蒋晨阳 2025050185（AI 调试与开发）　艾正宇 2025050186（UI 设计）</td></tr>
      <tr><td class="k"></td><td>张艺缤 2025050188（测试与文档）　　熊森皓 2025050189（资料整理）</td></tr>
      <tr><td class="k">作品版本</td><td>V1.0（课程作业版）</td></tr>
      <tr><td class="k">完成日期</td><td>2026 年 12 月</td></tr>
    </table>
  </div>
  <div class="foot">
    截图均取自程序实际运行界面；为使页面内容可读，演示数据为自行录入的示例课程与事项。<br>
    报告随附：可执行程序 课业本 V1.0、交付说明与本报告。
  </div>
</div>

<!-- ============ 摘要 ============ -->
<section class="pb">
  <h2><span class="no">摘要</span></h2>
  <p class="ind">本报告记录一款面向大学生日常课业的本地桌面应用《课业本》的设计与开发过程。应用包含首页总览、计划表、学习、备忘录、修改日志、数据与设置六个模块，采用 Electron + Vue 3 实现，全部数据以单个 JSON 文件保存在本机，不联网、不登录、不使用云数据库。</p>
  <p class="ind">与一般课程作业不同，本项目把生成式 AI 作为主要编码协作者：由人定义使用场景、边界条件与验收标准，AI 产出架构、代码与测试，再通过自动化测试与逐条问题复现完成校验。两天内完成 45 个开发任务、14 次版本提交、110 项自动化测试与可分发安装包。</p>
  <p class="ind">报告的重点不在"用了 AI"，而在考察这次协作中 AI 的有效边界：它在样板代码、界面骨架、测试脚手架与文档成稿上效率极高；但在<b>场景细节理解、破坏性操作的后果预判、跨轮次信息一致性</b>三方面并不可靠，必须由人设定可被机器验证的约束来兜底。文中用修改日志中的 13 条真实记录作为证据，逐条分析"AI 出错—人工定位—写成测试"的闭环。</p>
  <p style="margin-top:6mm"><span class="tagline">关键词：</span>生成式 AI；人机协作；提示工程；Electron；本地数据；软件测试</p>
</section>

<!-- ============ 一 ============ -->
<section>
  <h2><span class="no">一</span>选题背景与课程关联</h2>

  <h3><span class="no">1.1</span>要解决的问题</h3>
  <p class="ind">大学生的课业信息天然是分散的：课表在教务系统，作业截止日期在班级群，成绩在另一个网站，笔记和待办散落在手机备忘录里。常见的课程表 App 大多要求注册账号并把数据上传到云端，而成绩、作息这类信息对个人而言相当敏感；校园网络又常常不稳定，在线工具在教室、实验楼里未必打得开。</p>
  <p class="ind">因此本项目的目标很明确：做一款<b>只在自己电脑上跑</b>的学习管理工具，把"今天要做什么、这周有什么、这门课学到哪、这次考了多少"放在同一个界面里，数据存在本地文件，关掉再打开、重启电脑都不会丢。同时它要能作为课程作业交付——别人拿到一个压缩包，解压双击就能用。</p>

  <h3><span class="no">1.2</span>为什么这属于"人工智能通识"的实践</h3>
  <p class="ind">本项目的开发方式本身就是课程内容的一次演练。整个应用由人机协作完成：人负责"要什么、不能怎样、怎么算做完"，AI 负责把这些话翻译成可运行的代码。这恰好对应通识课上三个绕不开的议题，而它们在本项目里都不是抽象概念，而是有具体证据的：</p>
  <table class="t">
    <tr><th style="width:24%">课程议题</th><th style="width:38%">在本项目中的落点</th><th>可核验的证据</th></tr>
    <tr><td>生成式 AI 的能力边界</td><td>哪些任务 AI 一次就能做对，哪些必须人介入</td><td>13 条修改日志；四类典型失误的复现记录</td></tr>
    <tr><td>提示工程与需求表达</td><td>同一需求换一种说法，返工量差多少</td><td>三轮提示词演进（见 2.2）；PRD 的验收条款</td></tr>
    <tr><td>数据主权与隐私</td><td>个人数据该不该上云，代价是什么</td><td>单文件本地存储、无网络请求、备份与导出机制</td></tr>
  </table>
  <div class="box">
    <b>一句话概括选题：</b>用 AI 造一个"不依赖 AI 也能用"的工具，并把这个造的过程记录下来当作作业——工具解决的是课业管理问题，记录回答的是"AI 到底能替人做多少"。
  </div>
</section>

<!-- ============ 二 ============ -->
<section>
  <h2><span class="no">二</span>把 AI 当协作者：分工、提示与失误</h2>

  <h3><span class="no">2.1</span>人与 AI 的实际分工</h3>
  <p class="ind">项目开始时并没有先写代码，而是先用自然语言把需求讲清楚。第一轮交流只提出"做一款自用的课业 App，含五个模块"，并明确要求"先不要写代码"；AI 的回应是先检查需求是否缺少必须确认的信息，缺则一次只问一个问题。确认后才进入页面结构与交互设计，再整理成 PRD，最后才排开发计划、动手实现。</p>
  <table class="t">
    <tr><th style="width:16%">环节</th><th style="width:42%">人做的事</th><th>AI 做的事</th></tr>
    <tr><td>需求</td><td>提出场景、列出模块、指出"每块不能只是任务列表换名字"</td><td>复述需求、追问缺口、整理成可执行的 PRD 条款</td></tr>
    <tr><td>设计</td><td>确认页面框架、导航与信息层级</td><td>给出结构方案、数据字段、交互细节</td></tr>
    <tr><td>实现</td><td>按阶段验收，指出"点周之后 8:00 以上看不到"这类具体现象</td><td>定位原因、改代码、补测试</td></tr>
    <tr><td>测试</td><td>规定"不许删测试、不许跳过、不许降低标准"</td><td>编写 110 项自动化测试并逐条跑通</td></tr>
    <tr><td>交付</td><td>提出"换个电脑能不能用""图标怎么没了"</td><td>做启动器、修图标、重打标准 zip、附校验和</td></tr>
  </table>

  <h3><span class="no">2.2</span>提示词的三轮演进</h3>
  <p class="ind">同一件事，说法不同，结果差别很大。回顾整个过程，有效的提示大致经历了三轮升级：</p>
  <table class="t">
    <tr><th style="width:14%">轮次</th><th style="width:44%">当时的说法</th><th>带来的变化</th></tr>
    <tr><td>第一轮<br><span class="note">描述意图</span></td><td>"我想做一个 APP，自己用也当作业交，有五个模块……"</td><td>AI 能给出方向，但容易做成"五个长得一样的列表页"</td></tr>
    <tr><td>第二轮<br><span class="note">加约束</span></td><td>"每个模块都要有符合自身场景的基础功能，不能只是相同的任务列表换名字；数据自动保存和手动保存；刷新、关闭、重启后不能丢；不登录、不联网、不用云数据库"</td><td>技术路线被锁定为本地 JSON + 原子写入 + 备份，界面必须按场景分化（日历、成绩、笔记、日志各不相同）</td></tr>
    <tr><td>第三轮<br><span class="note">写验收</span></td><td>"每完成一个阶段都要加并运行对应的有效测试；测试失败先修再继续；不允许通过删除测试、跳过测试或降低验收标准让测试通过"</td><td>AI 不能靠"看起来对"交差，每次修复都必须落成一条可运行的断言</td></tr>
  </table>
  <p class="ind">第三轮是关键。AI 天然倾向于"宣布完成"，而一句"不许降低验收标准"把判断权从模型手里收回到了可执行的测试上——这也是本项目能保持质量的主要原因。</p>

  <h3><span class="no">2.3</span>人机回路的证据：修改日志</h3>
  <p class="ind">项目里专门做了一个"修改日志"模块，把人提出的每个问题、发生时间、所属模块、修复说明都记下来。它既是给自己的备忘，也恰好成了这次协作的审计线索：13 条记录全部由"人描述现象 → AI 定位 → 改完补测试"构成，没有一条是 AI 自己发现并主动修的。</p>
  ${fig('08-log', 1, '修改日志页：13 条记录，全部已修复', '每条含时间、模块、状态与修复说明，可按模块筛选、按内容搜索')}

  <h3><span class="no">2.4</span>AI 的四类典型失误</h3>
  <p class="ind">把 13 条记录归类，失误集中在四个方向。它们都不是"写错一行代码"，而是对后果缺乏预判：</p>
  <table class="t">
    <tr><th style="width:20%">失误类型</th><th style="width:40%">具体表现</th><th>人工兜底</th></tr>
    <tr><td>破坏性操作<br>没有预判</td><td>打包脚本重建 dist 目录时把用户数据一起清空，数据一度丢失</td><td>打包前自动快照、打包后自动还原；并加上"发现快照在、数据空就先还原"的自愈逻辑</td></tr>
    <tr><td>环境差异<br>想当然</td><td>启动脚本里用 chcp 切编码，中文路径下反而找不到 exe</td><td>改为按自身所在目录定位程序，另写一个原生启动器，避开编码与路径问题</td></tr>
    <tr><td>交付物<br>只测自己</td><td>zip 用非标准方式生成，本机能解压，别人电脑提示"压缩文件已损坏"</td><td>换标准打包工具重做；自写 CRC32 校验器逐条解压核对；随包附 SHA256</td></tr>
    <tr><td>跨轮次<br>信息漂移</td><td>改欢迎卡片文案时，顺序与副标题被改错或漏改</td><td>把"顺序"写成断言（比对六项文本的拼接结果），以后任何改动都会被测试拦住</td></tr>
  </table>
  <div class="box">
    <b>观察：</b>AI 的失败几乎都发生在"边界"上——文件系统、编码、压缩格式、跨轮次的上下文。凡是有明确输入输出的纯逻辑（日期计算、加权均分、绩点换算），它一次就对；凡是涉及"操作会带来什么副作用"，它需要人来画红线。
  </div>
</section>

<!-- ============ 三 ============ -->
<section>
  <h2><span class="no">三</span>系统设计与实现</h2>

  <h3><span class="no">3.1</span>技术选型</h3>
  <p class="ind">选择 Electron 是因为它能把网页技术直接变成桌面程序：界面用 Vue 3 的响应式渲染，读写文件用 Node 的能力，打包后是一个自带运行时的文件夹，目标电脑不需要装任何环境。数据层刻意保持极简——一个 JSON 文件，没有数据库、没有服务端。</p>
  <div class="arch">课业本（Electron 桌面程序）
│
├─ 主进程 main.js ────────── 建窗口、单实例锁、IPC 处理器 ipc.js
│   └─ 数据层 data-layer.js ─ 读取 / 校验 / 原子写入、每日自动备份、导入导出
│
├─ 预加载 preload.js ─────── contextBridge 白名单，隔离 Node 能力
│
├─ 渲染进程（Vue 3 页面）
│   ├─ 六个视图：首页 / 计划表 / 学习 / 备忘录 / 修改日志 / 数据与设置
│   ├─ 状态与业务 store.js
│   └─ 纯逻辑 core/（日期换算、加权均分与绩点、ID 生成）
│
├─ 本地文件 data/kebend.json ───── 全部业务数据（九个集合 + 偏好设置）
└─ 备份文件 data/backups/kebend-YYYYMMDD.json ─ 每天首存留一份</div>
  <p class="ind">安全上遵循 Electron 的常规做法：渲染进程关闭 Node 集成、开启上下文隔离，只通过预加载脚本暴露一组固定的方法；页面本身不发起任何网络请求。</p>

  <h3><span class="no">3.2</span>数据模型</h3>
  <p class="ind">全部业务数据装在同一个 JSON 里，顶层九个集合加一份偏好设置。这样备份等于复制一个文件，迁移等于拷一个文件夹，也便于人工查看与排错。</p>
  <table class="t">
    <thead><tr><th style="width:16%">集合</th><th style="width:46%">一条记录的主要内容</th><th>用途</th></tr></thead><tbody>
    <tr><td>subjects</td><td>名称、学分、颜色、教师</td><td>学科是学习模块与日历的共同维度</td></tr>
    <tr><td>tasks</td><td>标题、日期、起止时间、分类、完成状态</td><td>计划表的格子与首页的"今天"</td></tr>
    <tr><td>homework</td><td>学科、标题、截止日期</td><td>截止日期会自动出现在日历当天</td></tr>
    <tr><td>grades</td><td>学科、名称、类型、满分、得分、权重、日期</td><td>加权均分与绩点实时重算</td></tr>
    <tr><td>chapters</td><td>学科、章名、是否完成</td><td>换算成学科进度百分比</td></tr>
    <tr><td>subjectNotes</td><td>学科、标题、正文</td><td>按学科归档的笔记</td></tr>
    <tr><td>memos</td><td>标题、正文、置顶</td><td>不绑日期的随手记</td></tr>
    <tr><td>issues</td><td>时间、模块、问题、状态、修复说明</td><td>修改日志，即本报告的证据来源</td></tr>
    <tr><td>settings</td><td>主题、周起始日、时间格式、分类等</td><td>外观与偏好</td></tr></tbody>
  </table>

  <h3><span class="no">3.3</span>页面框架</h3>
  <p class="ind">左侧固定一条模块导航（01–06），右侧是内容区，顶部一条工具栏放全局搜索、保存状态与"新建"。模块之间用编号与快捷键 <span class="note">Ctrl+1～6</span> 直达，写作与查找都不必回到首页中转。</p>
</section>

<!-- ============ 四 ============ -->
<section>
  <h2><span class="no">四</span>界面与功能</h2>
  <p class="lead">以下六图（第 2—7 图）为程序实际运行界面，按"打开—总览—排期—学习"的使用顺序排列；第 1 图为第二章已出现的修改日志页，第 8、9 图见下一章。</p>

  <h3><span class="no">4.1</span>启动：把作业信息放进第一屏</h3>
  <p class="ind">双击启动后先出现一张欢迎卡片，写明应用名称、学校、学院、课程、班级、当前版本与四位成员的分工，底部可勾选"今日之内不再弹出"。它既是给使用者的引导，也顺带把课程作业需要的信息放进了程序本身。</p>
  ${fig('01-welcome', 2, '启动欢迎卡片', '标题、六项项目信息与成员分工，可关闭且当日免打扰')}

  <h3><span class="no">4.2</span>首页总览：今天与全局</h3>
  <p class="ind">左栏是"今天要做的"，勾选即完成，底部一行输入框可直接添加；右栏是各学科的成绩与进度概览；下方一条本周横条，七天里有点的表示当天有事，点击即跳到该日。顶部两个数字（今日未完成、本周完成率）给出当天的压力感。</p>
  ${fig('02-home', 3, '首页总览', '今日事项、学科概览、本周横条三块，右侧显示保存状态')}

  <h3><span class="no">4.3</span>计划表：月与周两副面孔</h3>
  <p class="ind">月视图是传统日历格子，格子里的彩色小条按学科着色，作业截止日也以同样形式出现；点任意一格进入该日。右侧常驻当天的清单，可直接回车添加。拖拽事项即可改期。</p>
  ${fig('03-planner-month', 4, '计划表 · 月视图', '42 格固定布局，今天高亮，格内事项按学科着色')}
  <p class="ind">周视图换成时间轴：横向七天，纵向 0—24 点，顶部"全天"行放没有具体时间的作业与待办，下面按时段铺开当天的课与自习。时间轴整点对齐，滚轮可上下翻，右侧仍是当天清单。</p>
  ${fig('04-planner-week', 5, '计划表 · 周视图', '全天行与时段网格分离，七列与表头严格对齐')}

  <h3><span class="no">4.4</span>学习：学科是自己加的</h3>
  <p class="ind">这一块是整个应用的重心。学科由使用者手动添加，每门课自动汇总均分、绩点、进度与下一次作业。四门课并排成卡片，一眼能看出哪门在拖后腿。</p>
  ${fig('05-study', 6, '学习 · 学科总览', '四门学科的均分、绩点、章节进度与下次作业倒计时')}
  <p class="ind">点进学科是四个页签：作业、成绩、笔记、进度。成绩页可以按"期中／期末／平时"录入，带权重，改一笔分数，上方的加权均分与绩点立刻重算，不需要刷新。</p>
  ${fig('06-study-grades', 7, '学习 · 学科详情（成绩）', '逐条录入后即刻重算加权均分与绩点，支持删除与改分')}
</section>

<!-- ============ 五 ============ -->
<section>
  <h2><span class="no">五</span>备忘、日志与设置</h2>

  <h3><span class="no">5.1</span>备忘录：随手记，停手即存</h3>
  <p class="ind">左列表右正文，置顶的在最上面，顶部可按标题与正文搜索。输入停止后自动保存，右上角显示"已保存 时:分"，不必找保存按钮。</p>
  ${fig('07-memo', 8, '备忘录', '置顶与全部两段式列表，正文区自动保存并显示时间')}

  <h3><span class="no">5.2</span>修改日志：把开发过程做成功能</h3>
  <p class="ind">这是本项目比较特别的一块。它记录"我提出了什么问题、什么时候提的、属于哪个模块、修好了没有、怎么修的"，可按待修复／已修复筛选，也可跨模块搜索。对本作业而言，它既是产品功能，也是可核查的开发档案——本报告第二章的论据全部取自这里。</p>

  <h3><span class="no">5.3</span>数据与设置：数据只在你这台电脑</h3>
  <p class="ind">设置页只有两类内容：外观偏好（主题、周起始日、时间格式、首页是否显示本周条）与本地数据（数据文件位置、最近保存时间、手动保存、备份、导入导出、按模块清空）。页面直接显示数据文件的绝对路径，任何人都可以打开文件夹看一眼自己的数据长什么样。</p>
  ${fig('09-settings', 9, '数据与设置', '外观偏好与本地数据两段；右侧显示数据文件真实路径（截图为演示目录）')}
  <div class="box">
    <b>隐私设计的三条原则：</b>① 不收集——没有账号、没有埋点、没有网络请求；② 可带走——数据是一个 JSON，随时导出、拷走、用文本编辑器打开；③ 可回滚——每天首次保存自动留一份备份，改坏了能退回去。
  </div>
</section>

<!-- ============ 六 ============ -->
<section>
  <h2><span class="no">六</span>质量保障与交付</h2>

  <h3><span class="no">6.1</span>四层测试，110 项断言</h3>
  <p class="ind">测试不是"跑一遍看着没问题"，而是分层的：纯逻辑用 Node 内置测试跑，界面用真实 Electron 窗口跑，验收条目逐条对应需求文档，另有补充用例覆盖边界与性能。</p>
  <table class="t">
    <thead><tr><th style="width:22%">层次</th><th style="width:26%">文件</th><th style="width:14%">数量</th><th>覆盖内容</th></tr></thead><tbody>
    <tr><td>单元测试</td><td>test/unit.test.js</td><td class="c">32</td><td>日期换算、加权均分与绩点、数据校验、原子写入、备份与损坏恢复、zip 校验</td></tr>
    <tr><td>端到端测试</td><td>test/e2e.js</td><td class="c">37</td><td>真实窗口逐模块操作：增删改、拖拽改期、搜索、主题、保存</td></tr>
    <tr><td>验收测试</td><td>test/acceptance.js</td><td class="c">26</td><td>PRD 第 10 章的验收条目，含快捷方式、启动器、日志导出</td></tr>
    <tr><td>补充验收</td><td>test/extra.js</td><td class="c">15</td><td>周视图布局、作业联动、进度换算、级联删除、500 条数据下的切换耗时</td></tr>
    <tr><td><b>合计</b></td><td>npm run test:all</td><td class="c"><b>110</b></td><td>全部通过，失败 0</td></tr></tbody>
  </table>

  <h3><span class="no">6.2</span>版本与交付物</h3>
  <p class="ind">代码用 Git 管理，共 14 次提交，每次提交对应一个可验证的改动（例如"修周视图时间轴""新增修改日志模块""修复交付包损坏问题"）。交付物是一个压缩包：解压后双击带图标的"启动课业本"即可运行，不需要安装。</p>
  <ul>
    <li><b>程序本体</b>：Electron 打包目录，约 250 MB，自带运行时，目标机器无需安装 Node。</li>
    <li><b>便携启动器</b>：一个 17 KB 的小程序，按自身所在目录找程序本体，整个文件夹搬到别处也能用；找不到时弹中文提示。</li>
    <li><b>图标</b>：一个含 16—256 像素共 7 个尺寸的 ico，程序与快捷方式共用，重新打包不会变空白。</li>
    <li><b>随包文档</b>：需求文档（PRD）、使用说明、验收记录、修改日志，以及本报告。</li>
    <li><b>完整性</b>：包内 89 个条目经逐条解压与 CRC32 校验，另附 SHA256 校验和，传输损坏可自行核对。</li>
  </ul>
</section>

<!-- ============ 七 ============ -->
<section>
  <h2><span class="no">七</span>局限与下一步</h2>

  <h3><span class="no">7.1</span>目前没做的</h3>
  <p class="ind">按"第一版只做必要功能"的原则，以下都刻意留白：没有提醒推送、没有多端同步、没有课表导入（教务系统导出格式各异，容易做一半）、没有智能排程。这些不是遗漏，而是为了把六个模块的基础功能做扎实、把数据安全做可靠。</p>

  <h3><span class="no">7.2</span>如果接入大模型，会怎么做</h3>
  <p class="ind">这是本报告最想留下的问题。现在的"新建"仍需要手动选日期、填时间；而真实场景里人更习惯说"下周三交物理实验报告"。若接入语言模型，可以做三件事：<b>自然语言转结构化事项</b>（把一句话解析成标题、日期、学科）、<b>周计划建议</b>（按作业截止与空闲时段给出排期草案）、<b>笔记摘要</b>（把一章笔记压成几条要点）。</p>
  <p class="ind">但每一条都要回答同一个问题：数据要不要离开这台电脑？合理的设计是"本地优先、按需调用"——默认本地规则解析（关键词 + 日期表达式），只有用户主动点"让 AI 帮我排"时才把最小必要片段发出去，并明确告知发了什么。这与本项目"数据自持"的初衷是一致的，也是通识课上一个值得讨论的取舍：便利性与隐私并非二选一，而是要在设计里写清楚边界。</p>

  <h3><span class="no">7.3</span>工程上的欠账</h3>
  <ul>
    <li>测试以功能为主，缺少可访问性（键盘导航、对比度）与大数据量下的性能基线。</li>
    <li>导入格式只支持自家 JSON，跨工具迁移仍要靠人工。</li>
    <li>界面细节依赖手工调整，尚未建立设计规范文档。</li>
  </ul>
</section>

<!-- ============ 八 ============ -->
<section>
  <h2><span class="no">八</span>结论</h2>
  <p class="ind">这次作业最直接的收获是一款能天天用的工具，但更有价值的是对"AI 能替人做多少"有了具体判断。两天里 AI 写出了绝大多数代码，也几乎包办了测试与文档；它把一个人的产出放大到了一个小团队的量级。但项目的方向、边界与验收标准始终由人给出：哪一块必须能离线、哪一步不能丢数据、什么算做完——这些判断 AI 不会主动替你想，想错了它也不会拦你。</p>
  <p class="ind">所以更准确的说法不是"AI 帮我写了一个 App"，而是"我用 AI 写了一个 App，并且用测试和日志证明它确实是好的"。前者是效率故事，后者才是工程。对人工智能通识这门课而言，能分清这两件事，大概就是这门课想让我们带走的东西。</p>
</section>

<!-- ============ 附录 A ============ -->
<section>
  <h2><span class="no">附录 A</span>修改日志全量记录</h2>
  <p class="ind">以下 13 条为程序内"修改日志"模块的完整导出（按时间倒序），与随包附带的 <span class="note">修改日志.md</span> 内容一致。它们记录了从需求确认到交付打包全过程中，人提出的每一个问题与对应的修复方式。</p>
  <table class="t">
    <thead><tr><th style="width:5%">#</th><th style="width:13%">时间</th><th style="width:10%">模块</th><th style="width:25%">问题</th><th style="width:7%">状态</th><th>修复说明</th></tr></thead>
    <tbody>${issueRows}</tbody>
  </table>
</section>

<!-- ============ 附录 B ============ -->
<section>
  <h2><span class="no">附录 B</span>复现与验证</h2>
  <p class="ind">评阅时可按以下步骤自行验证报告中的结论。命令均在项目目录下执行。</p>
  <table class="t">
    <tr><th style="width:26%">目的</th><th>操作</th></tr>
    <tr><td>直接使用</td><td>解压交付包 → 双击"启动课业本"（或备用启动-命令行.bat）</td></tr>
    <tr><td>查看日志</td><td>程序内左侧「05 修改日志」，或直接打开包内 修改日志.md</td></tr>
    <tr><td>运行全部测试</td><td>cd app &amp;&amp; npm run test:all（单元 32 + 端到端 37 + 验收 26，另可跑 test/extra.js 15 项）</td></tr>
    <tr><td>开发模式启动</td><td>cd app &amp;&amp; npm start（需已安装 Node 与依赖）</td></tr>
    <tr><td>重新打包</td><td>cd app &amp;&amp; npm run dist（打包前后自动备份与还原数据）</td></tr>
    <tr><td>核对包完整性</td><td>cd app &amp;&amp; node scripts/verify-zip.js ..\\课业本-交付包-20261212.zip</td></tr>
  </table>
  <p class="note" style="margin-top:8mm">报告完。文中数据（提交次数、测试数量、日志条数）取自项目仓库与程序内记录，统计时间为 2026 年 12 月。</p>
</section>

</body></html>`;
}

async function main() {
  const html = buildHtml();
  fs.writeFileSync(HTML, html, 'utf8');
  console.log('html written ' + (html.length / 1024).toFixed(0) + 'KB');

  const win = new BrowserWindow({ width: 1000, height: 1400, show: false, webPreferences: { offscreen: false } });
  await win.loadFile(HTML);
  await new Promise((r) => setTimeout(r, 1200));

  const pdf = await win.webContents.printToPDF({
    pageSize: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: '<div style="width:100%;font-size:8px;color:#8a8a80;text-align:center;font-family:Microsoft YaHei">第 <span class="pageNumber"></span> 页 / 共 <span class="totalPages"></span> 页</div>',
    margins: { marginType: 'custom', top: 0.62, bottom: 0.68, left: 0.7, right: 0.7 }
  });
  fs.writeFileSync(PDF, pdf);
  console.log('pdf ' + (pdf.length / 1024 / 1024).toFixed(2) + 'MB -> ' + PDF);
  app.exit(0);
}

app.whenReady().then(() => {
  main().catch((e) => { console.error(e); app.exit(1); });
});
