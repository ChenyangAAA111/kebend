/* 全局状态与数据操作：所有模块的唯一数据入口 */
(function () {
  var reactive = Vue.reactive;
  var D = window.KbDate, C = window.KbCalc;
  var nowISO = function () { return new Date().toISOString(); };

  var S = reactive({
    ready: false,
    data: window.KbSchema.emptyData(),
    dataPath: '',
    warning: '',
    route: 'home',
    params: {},
    navTick: 0,
    saveState: 'idle',
    savedAt: '',
    lastSavedAt: '',
    saveError: '',
    toasts: [],
    themeResolved: 'light',
    confirm: { open: false, title: '', text: '', okText: '确定', cancelText: '取消', danger: false, resolve: null },
    search: { open: false, q: '' },
    newPanel: { open: false },
    taskEditor: { open: false, id: null, date: null, draft: null },
    welcome: { open: false, mute: false },
    subjectForm: { open: false, id: null },
    memoPick: ''
  });

  /* ---------------- 保存调度 ---------------- */
  var timer = null, saving = false, pending = false;

  function touch() {
    S.data.updatedAt = nowISO();
    if (S.saveState !== 'error') S.saveState = 'saving';
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }

  async function flush() {
    if (!S.ready) return;
    if (timer) { clearTimeout(timer); timer = null; }
    if (saving) { pending = true; return; }
    saving = true;
    pending = false;
    S.saveState = 'saving';
    try {
      // Vue 的 reactive 代理无法通过 IPC 结构化克隆，先转成纯对象
      var plain = JSON.parse(JSON.stringify(S.data));
      var r = await window.kb.save(plain);
      if (r && r.ok) {
        S.saveState = 'saved';
        S.savedAt = hhmmss(r.savedAt);
        S.lastSavedAt = r.savedAt || nowISO();
        S.saveError = '';
      } else {
        S.saveState = 'error';
        S.saveError = (r && r.error) || '未知错误';
      }
    } catch (e) {
      S.saveState = 'error';
      S.saveError = (e && e.message) || String(e);
    }
    saving = false;
    if (pending) flush();
  }

  function hhmmss(iso) {
    var d = iso ? new Date(iso) : new Date();
    return D.pad2(d.getHours()) + ':' + D.pad2(d.getMinutes());
  }

  /* ---------------- 提示与确认 ---------------- */
  var toastSeq = 0;
  function toast(text, kind, ms) {
    var id = ++toastSeq;
    S.toasts.push({ id: id, text: text, kind: kind || 'info' });
    setTimeout(function () {
      var i = -1;
      for (var k = 0; k < S.toasts.length; k++) if (S.toasts[k].id === id) { i = k; break; }
      if (i >= 0) S.toasts.splice(i, 1);
    }, ms || 2600);
  }

  function confirmBox(opts) {
    return new Promise(function (resolve) {
      S.confirm.open = true;
      S.confirm.title = opts.title || '确认';
      S.confirm.text = opts.text || '';
      S.confirm.okText = opts.okText || '确定';
      S.confirm.cancelText = opts.cancelText || '取消';
      S.confirm.danger = !!opts.danger;
      S.confirm.resolve = resolve;
    });
  }
  function answerConfirm(v) {
    var r = S.confirm.resolve;
    S.confirm.open = false;
    S.confirm.resolve = null;
    if (r) r(v);
  }

  /* ---------------- 路由 ---------------- */
  function go(route, params) {
    S.route = route;
    S.params = params || {};
    S.navTick++;
    if (S.data.settings.lastView !== route) {
      S.data.settings.lastView = route;
      touch();
    }
    var el = document.getElementById('viewRoot');
    if (el) el.scrollTop = 0;
  }

  /* ---------------- 主题 ---------------- */
  function resolvedTheme() {
    var t = S.data.settings.theme;
    if (t === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return t === 'dark' ? 'dark' : 'light';
  }
  function applyTheme() {
    S.themeResolved = resolvedTheme();
    document.documentElement.dataset.theme = S.themeResolved;
  }
  function cycleTheme() {
    var order = ['light', 'dark', 'system'];
    var i = order.indexOf(S.data.settings.theme);
    S.data.settings.theme = order[(i + 1) % 3];
    applyTheme();
    touch();
    toast('主题：' + themeName(), 'ok', 1400);
  }
  function themeName() {
    var t = S.data.settings.theme;
    if (t === 'light') return '浅色';
    if (t === 'dark') return '深色';
    return '跟随系统';
  }

  /* ---------------- 选择器 ---------------- */
  function subjectById(id) {
    return S.data.subjects.find(function (s) { return s.id === id; }) || null;
  }
  function gradesOf(subjectId) {
    return S.data.grades.filter(function (g) { return g.subjectId === subjectId; });
  }
  function chaptersOf(subjectId) {
    return S.data.chapters
      .filter(function (c) { return c.subjectId === subjectId; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function homeworkOf(subjectId) {
    return S.data.homework.filter(function (h) { return h.subjectId === subjectId; })
      .sort(function (a, b) { return (a.dueDate || '').localeCompare(b.dueDate || ''); });
  }
  function notesOf(subjectId) {
    return S.data.subjectNotes.filter(function (n) { return n.subjectId === subjectId; })
      .sort(function (a, b) { return (b.updatedAt || '').localeCompare(a.updatedAt || ''); });
  }
  function subjectStats(s) {
    var grades = gradesOf(s.id);
    var w = C.weightedAverage(grades);
    var ch = C.progress(chaptersOf(s.id));
    var hw = homeworkOf(s.id);
    var pending = hw.filter(function (h) { return h.status !== 'done'; });
    var next = pending.length ? pending[0] : null;
    return {
      avg: w.avg,
      gp: C.gradePoint(w.avg, S.data.settings.gpaScheme),
      progress: ch,
      pendingHomework: pending.length,
      nextDue: next ? next.dueDate : null,
      nextTitle: next ? next.title : ''
    };
  }
  function taskColor(t) {
    if (t.category && t.category !== 'personal' && t.category !== 'exam') {
      var s = subjectById(t.category);
      if (s) return s.color;
    }
    var cats = S.data.settings.categories || [];
    var c = cats.find(function (x) { return x.id === t.category; });
    return c ? c.color : '#8D9993';
  }
  function categoryName(t) {
    if (t.category === 'personal') return '个人';
    if (t.category === 'exam') return '考试';
    var s = subjectById(t.category);
    if (s) return s.name;
    var cats = S.data.settings.categories || [];
    var c = cats.find(function (x) { return x.id === t.category; });
    return c ? c.name : '未分类';
  }
  function tasksOn(date) {
    return S.data.tasks.filter(function (t) { return t.date === date; })
      .sort(function (a, b) {
        if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
        if (a.startTime) return -1;
        if (b.startTime) return 1;
        return 0;
      });
  }
  function todayTasks() { return tasksOn(D.todayStr()); }
  function undoneTodayCount() {
    return todayTasks().filter(function (t) { return !t.done; }).length;
  }
  function recentMemos(n) {
    var list = S.data.memos.slice().sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    return n ? list.slice(0, n) : list;
  }
  function weekLabels() {
    var ws = S.data.settings.weekStart === 0 ? S.CN : ['一', '二', '三', '四', '五', '六', '日'];
    return ws;
  }

  /* ---------------- 学科 ---------------- */
  function addSubject(patch) {
    var s = Object.assign({
      id: KbId.new('s'), name: '未命名学科', teacher: '', credits: 0,
      color: '#2F6B57', term: '', note: '', createdAt: nowISO()
    }, patch || {});
    S.data.subjects.push(s);
    touch();
    return s;
  }
  function updateSubject(id, patch) {
    var s = subjectById(id);
    if (!s) return;
    Object.assign(s, patch);
    touch();
  }
  async function removeSubject(id) {
    var s = subjectById(id);
    if (!s) return false;
    var hw = homeworkOf(id).length;
    var gr = gradesOf(id).length;
    var nt = notesOf(id).length;
    var ch = chaptersOf(id).length;
    var tk = S.data.tasks.filter(function (t) { return t.category === id; }).length;
    var ok = await confirmBox({
      title: '删除学科「' + s.name + '」',
      text: '将同时删除：作业 ' + hw + ' 条、成绩 ' + gr + ' 条、笔记 ' + nt + ' 条、章节 ' + ch + ' 条、关联事项 ' + tk + ' 条。此操作不可撤销。',
      okText: '删除', danger: true
    });
    if (!ok) return false;
    S.data.subjects = S.data.subjects.filter(function (x) { return x.id !== id; });
    S.data.homework = S.data.homework.filter(function (x) { return x.subjectId !== id; });
    S.data.grades = S.data.grades.filter(function (x) { return x.subjectId !== id; });
    S.data.subjectNotes = S.data.subjectNotes.filter(function (x) { return x.subjectId !== id; });
    S.data.chapters = S.data.chapters.filter(function (x) { return x.subjectId !== id; });
    S.data.tasks = S.data.tasks.filter(function (t) { return !(t.category === id && t.source !== 'homework'); });
    S.data.tasks = S.data.tasks.filter(function (t) { return t.category !== id; });
    touch();
    toast('已删除学科', 'ok');
    return true;
  }

  /* ---------------- 事项 ---------------- */
  function addTask(patch) {
    var t = Object.assign({
      id: KbId.new('t'), title: '', date: D.todayStr(),
      startTime: '', endTime: '', category: 'personal', note: '',
      done: false, source: 'manual', homeworkId: null, createdAt: nowISO()
    }, patch || {});
    if (t.startTime && t.endTime && t.endTime < t.startTime) t.endTime = t.startTime;
    S.data.tasks.push(t);
    touch();
    return t;
  }
  function updateTask(id, patch) {
    var t = S.data.tasks.find(function (x) { return x.id === id; });
    if (!t) return null;
    var p = Object.assign({}, patch);
    if (t.source === 'homework') {
      // 作业事项：标题只读，改标题无效；日期与完成状态可改
      delete p.title;
      delete p.source;
      delete p.homeworkId;
    }
    Object.assign(t, p);
    if (t.startTime && t.endTime && t.endTime < t.startTime) t.endTime = t.startTime;
    // 完成状态回写作业
    if (t.source === 'homework' && t.homeworkId && ('done' in p)) {
      var hw = S.data.homework.find(function (h) { return h.id === t.homeworkId; });
      if (hw) hw.status = t.done ? 'done' : 'todo';
    }
    // 日期回写作业截止
    if (t.source === 'homework' && t.homeworkId && ('date' in p)) {
      var hw2 = S.data.homework.find(function (h) { return h.id === t.homeworkId; });
      if (hw2) hw2.dueDate = t.date;
    }
    touch();
    return t;
  }
  function removeTask(id) {
    var t = S.data.tasks.find(function (x) { return x.id === id; });
    if (!t) return false;
    if (t.source === 'homework') {
      toast('作业事项请在对应学科内删除', 'error');
      return false;
    }
    S.data.tasks = S.data.tasks.filter(function (x) { return x.id !== id; });
    touch();
    return true;
  }
  function toggleTask(id) {
    var t = S.data.tasks.find(function (x) { return x.id === id; });
    if (!t) return;
    updateTask(id, { done: !t.done });
  }
  function moveTaskDate(id, date) {
    if (!date) return;
    updateTask(id, { date: date });
  }

  /* ---------------- 作业 ---------------- */
  function addHomework(patch) {
    var hw = Object.assign({
      id: KbId.new('h'), subjectId: '', title: '', dueDate: D.todayStr(),
      status: 'todo', note: '', createdAt: nowISO()
    }, patch || {});
    S.data.homework.push(hw);
    var t = addTask({
      title: hw.title, date: hw.dueDate, category: hw.subjectId,
      source: 'homework', homeworkId: hw.id, note: hw.note
    });
    hw.taskId = t.id;
    touch();
    return hw;
  }
  function updateHomework(id, patch) {
    var hw = S.data.homework.find(function (x) { return x.id === id; });
    if (!hw) return null;
    Object.assign(hw, patch);
    var t = S.data.tasks.find(function (x) { return x.homeworkId === id; });
    if (t) {
      t.title = hw.title;
      t.date = hw.dueDate;
      t.category = hw.subjectId;
      t.done = hw.status === 'done';
    }
    touch();
    return hw;
  }
  function removeHomework(id) {
    S.data.homework = S.data.homework.filter(function (x) { return x.id !== id; });
    S.data.tasks = S.data.tasks.filter(function (x) { return x.homeworkId !== id; });
    touch();
  }

  /* ---------------- 成绩 / 章节 / 学科笔记 ---------------- */
  function addGrade(patch) {
    var g = Object.assign({
      id: KbId.new('g'), subjectId: '', name: '', type: '测验',
      fullScore: 100, score: 0, weight: 1, date: D.todayStr()
    }, patch || {});
    S.data.grades.push(g);
    touch();
    return g;
  }
  function updateGrade(id, patch) {
    var g = S.data.grades.find(function (x) { return x.id === id; });
    if (!g) return;
    Object.assign(g, patch);
    touch();
  }
  function removeGrade(id) {
    S.data.grades = S.data.grades.filter(function (x) { return x.id !== id; });
    touch();
  }

  function addChapter(subjectId, title) {
    var list = chaptersOf(subjectId);
    var order = list.length ? Math.max.apply(null, list.map(function (c) { return c.order || 0; })) + 1 : 1;
    var c = { id: KbId.new('c'), subjectId: subjectId, title: title || '新章节', done: false, order: order };
    S.data.chapters.push(c);
    touch();
    return c;
  }
  function updateChapter(id, patch) {
    var c = S.data.chapters.find(function (x) { return x.id === id; });
    if (!c) return;
    Object.assign(c, patch);
    touch();
  }
  function removeChapter(id) {
    S.data.chapters = S.data.chapters.filter(function (x) { return x.id !== id; });
    touch();
  }
  function moveChapter(id, dir) {
    var c = S.data.chapters.find(function (x) { return x.id === id; });
    if (!c) return;
    var list = chaptersOf(c.subjectId);
    var i = list.indexOf(c);
    var j = i + dir;
    if (j < 0 || j >= list.length) return;
    var a = list[i], b = list[j];
    var tmp = a.order; a.order = b.order; b.order = tmp;
    touch();
  }

  function addSubjectNote(subjectId, patch) {
    var n = Object.assign({
      id: KbId.new('n'), subjectId: subjectId, title: '', content: '', updatedAt: nowISO()
    }, patch || {});
    if (!n.title) n.title = '无标题笔记';
    S.data.subjectNotes.push(n);
    touch();
    return n;
  }
  function updateSubjectNote(id, patch) {
    var n = S.data.subjectNotes.find(function (x) { return x.id === id; });
    if (!n) return;
    Object.assign(n, patch);
    n.updatedAt = nowISO();
    touch();
  }
  function removeSubjectNote(id) {
    S.data.subjectNotes = S.data.subjectNotes.filter(function (x) { return x.id !== id; });
    touch();
  }

  /* ---------------- 备忘录 ---------------- */
  function addMemo(patch) {
    var m = Object.assign({
      id: KbId.new('m'), title: '', content: '', pinned: false,
      createdAt: nowISO(), updatedAt: nowISO()
    }, patch || {});
    if (!m.title) m.title = m.content.split('\n')[0].slice(0, 40) || '无标题';
    S.data.memos.push(m);
    touch();
    return m;
  }
  function updateMemo(id, patch) {
    var m = S.data.memos.find(function (x) { return x.id === id; });
    if (!m) return;
    Object.assign(m, patch);
    if (!m.title || !m.title.trim()) {
      m.title = (m.content || '').split('\n')[0].slice(0, 40) || '无标题';
    }
    m.updatedAt = nowISO();
    touch();
  }
  function removeMemo(id) {
    S.data.memos = S.data.memos.filter(function (x) { return x.id !== id; });
    touch();
  }
  function togglePin(id) {
    var m = S.data.memos.find(function (x) { return x.id === id; });
    if (!m) return;
    m.pinned = !m.pinned;
    m.updatedAt = nowISO();
    touch();
  }

  /* ---------------- 修改日志（记录自己提出的问题与改动） ---------------- */
  function issues() {
    return (S.data.issues || []).slice().sort(function (a, b) {
      return String(b.at || '').localeCompare(String(a.at || ''));
    });
  }
  function addIssue(patch) {
    var it = Object.assign({
      id: KbId.new('g'), at: D.nowStamp(), module: 'home', text: '',
      status: 'open', fixNote: '', createdAt: nowISO(), updatedAt: nowISO()
    }, patch || {});
    S.data.issues.push(it);
    touch();
    return it;
  }
  function updateIssue(id, patch) {
    var it = S.data.issues.find(function (x) { return x.id === id; });
    if (!it) return;
    Object.assign(it, patch);
    it.updatedAt = nowISO();
    touch();
  }
  function removeIssue(id) {
    S.data.issues = S.data.issues.filter(function (x) { return x.id !== id; });
    touch();
  }
  function toggleIssue(id) {
    var it = S.data.issues.find(function (x) { return x.id === id; });
    if (!it) return;
    it.status = it.status === 'fixed' ? 'open' : 'fixed';
    it.updatedAt = nowISO();
    touch();
    return it;
  }
  function issueStats() {
    var list = S.data.issues || [];
    var open = list.filter(function (x) { return x.status !== 'fixed'; }).length;
    return { total: list.length, open: open, fixed: list.length - open };
  }
  /* ---------------- 设置 ---------------- */
  function setSetting(k, v) {
    S.data.settings[k] = v;
    if (k === 'theme') applyTheme();
    touch();
  }

  function closeWelcome(mute) {
    S.welcome.open = false;
    if (mute) {
      S.data.settings.noticeMutedOn = D.todayStr();
      touch();
    }
  }

  /* ---------------- 搜索 ---------------- */
  function searchAll(q) {
    q = (q || '').trim().toLowerCase();
    if (!q) return [];
    var groups = [];
    var tasks = S.data.tasks.filter(function (t) { return (t.title || '').toLowerCase().indexOf(q) >= 0; }).slice(0, 8);
    if (tasks.length) {
      groups.push({
        group: '事项', items: tasks.map(function (t) {
          return { id: t.id, title: t.title, meta: t.date + ' · ' + categoryName(t), go: { route: 'planner', params: { date: t.date } } };
        })
      });
    }
    var memos = S.data.memos.filter(function (m) {
      return ((m.title || '') + ' ' + (m.content || '')).toLowerCase().indexOf(q) >= 0;
    }).slice(0, 8);
    if (memos.length) {
      groups.push({
        group: '备忘录', items: memos.map(function (m) {
          return { id: m.id, title: m.title, meta: (m.content || '').replace(/\s+/g, ' ').slice(0, 50), go: { route: 'memo', params: { memoId: m.id } } };
        })
      });
    }
    var logs = (S.data.issues || []).filter(function (i) {
      return ((i.text || '') + ' ' + (i.fixNote || '')).toLowerCase().indexOf(q) >= 0;
    }).slice(0, 6);
    if (logs.length) {
      groups.push({
        group: '修改日志', items: logs.map(function (i) {
          return { id: i.id, title: (i.text || '').slice(0, 40), meta: i.at + ' · ' + (i.status === 'fixed' ? '已修复' : '待修复'), go: { route: 'log', params: { issueId: i.id } } };
        })
      });
    }
    var subs = S.data.subjects.filter(function (s) { return (s.name || '').toLowerCase().indexOf(q) >= 0; }).slice(0, 6);
    if (subs.length) {
      groups.push({
        group: '学科', items: subs.map(function (s) {
          return { id: s.id, title: s.name, meta: (s.teacher || '') + ' ' + (s.term || ''), go: { route: 'study', params: { subjectId: s.id } } };
        })
      });
    }
    var notes = S.data.subjectNotes.filter(function (n) {
      return ((n.title || '') + ' ' + (n.content || '')).toLowerCase().indexOf(q) >= 0;
    }).slice(0, 6);
    if (notes.length) {
      groups.push({
        group: '学科笔记', items: notes.map(function (n) {
          var s = subjectById(n.subjectId);
          return { id: n.id, title: n.title, meta: (s ? s.name : '') + ' · ' + (n.content || '').slice(0, 40), go: { route: 'study', params: { subjectId: n.subjectId, tab: 'notes' } } };
        })
      });
    }
    return groups;
  }

  /* ---------------- 数据操作 ---------------- */
  async function saveNow() {
    await flush();
    return S.saveState === 'saved';
  }

  async function backupNow(tag) {
    try {
      var r = await window.kb.backupNow(tag || 'manual');
      return r;
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  }

  function openFolder() {
    try { window.kb.openDataFolder(); } catch (e) {}
  }

  function setTheme(v) {
    if (['light', 'dark', 'system'].indexOf(v) < 0) return;
    S.data.settings.theme = v;
    applyTheme();
    touch();
  }

  async function exportBackup() {
    var r = await window.kb.exportBackup(S.data);
    if (r && r.ok) {
      var name = (r.path || '').split(/[\\/]/).pop();
      toast('已导出：' + name, 'ok', 4000);
    } else if (!(r && r.canceled)) {
      toast('导出失败：' + ((r && r.error) || '未知错误'), 'error', 5000);
    }
    return r;
  }

  async function importBackup() {
    var r = await window.kb.pickImport();
    if (!r || !r.ok) {
      if (r && !r.canceled) toast(r.error || '导入失败', 'error', 5000);
      return r || { ok: false, error: '导入失败' };
    }
    var c = C.counts(r.data);
    var ok = await confirmBox({
      title: '导入备份将覆盖当前数据',
      text: '学科 ' + c.subjects + '、事项 ' + c.tasks + '、作业 ' + c.homework + '、成绩 ' + c.grades + '、笔记 ' + c.subjectNotes + '、备忘 ' + c.memos + '。导入前会先把当前数据另存一份备份。',
      okText: '导入并覆盖', danger: true
    });
    if (!ok) return { ok: false, canceled: true };
    if (window.kb.backupNow) await window.kb.backupNow('before-import');
    S.data = r.data;
    applyTheme();
    await flush();
    toast('导入完成，数据已替换', 'ok', 3000);
    go('home');
    return { ok: true, path: r.path };
  }

  // 按模块清空：确认由调用方负责，这里只执行并落盘
  var CLEAR = {
    tasks: function () { S.data.tasks = []; },
    homework: function () { S.data.homework = []; S.data.tasks = S.data.tasks.filter(function (t) { return t.source !== 'homework'; }); },
    grades: function () { S.data.grades = []; },
    notes: function () { S.data.subjectNotes = []; },
    memos: function () { S.data.memos = []; },
    issues: function () { S.data.issues = []; },
    subjects: function () {
      var ids = S.data.subjects.map(function (s) { return s.id; });
      S.data.subjects = [];
      S.data.homework = S.data.homework.filter(function (h) { return ids.indexOf(h.subjectId) < 0; });
      S.data.grades = S.data.grades.filter(function (g) { return ids.indexOf(g.subjectId) < 0; });
      S.data.subjectNotes = S.data.subjectNotes.filter(function (n) { return ids.indexOf(n.subjectId) < 0; });
      S.data.chapters = S.data.chapters.filter(function (c) { return ids.indexOf(c.subjectId) < 0; });
      S.data.tasks = S.data.tasks.filter(function (t) { return ids.indexOf(t.category) < 0; });
    }
  };

  async function clearModule(name) {
    var fn = CLEAR[name];
    if (!fn) return false;
    if (window.kb.backupNow) await window.kb.backupNow('before-clear');
    fn();
    touch();
    await flush();
    return true;
  }

  async function clearAll() {
    if (window.kb.backupNow) await window.kb.backupNow('before-clear-all');
    S.data.subjects = []; S.data.tasks = []; S.data.homework = []; S.data.grades = [];
    S.data.subjectNotes = []; S.data.chapters = []; S.data.memos = []; S.data.issues = [];
    touch();
    await flush();
    toast('全部数据已清空', 'ok');
    return true;
  }

  /* ---------------- 启动 ---------------- */
  async function boot() {
    try {
      var r = await window.kb.load();
      S.data = r.data;
      S.dataPath = r.dataPath || '';
      S.warning = r.warning || '';
      applyTheme();
      var lv = (S.data.settings && S.data.settings.lastView) || 'home';
      S.route = ['home', 'planner', 'study', 'memo', 'log', 'settings'].indexOf(lv) >= 0 ? lv : 'home';
      if (!Array.isArray(S.data.issues)) S.data.issues = [];
      var mutedOn = (S.data.settings && S.data.settings.noticeMutedOn) || '';
      S.welcome.open = mutedOn !== D.todayStr();
      S.ready = true;
      if (S.warning) toast(S.warning, 'error', 7000);
      if (window.matchMedia) {
        try {
          window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
            if (S.data.settings.theme === 'system') applyTheme();
          });
        } catch (e) {}
      }
    } catch (e) {
      S.ready = true;
      S.saveState = 'error';
      S.saveError = (e && e.message) || String(e);
      toast('数据载入失败：' + S.saveError, 'error', 8000);
    }
    window.__KB_READY__ = true;
  }

  var api = {
    S: S,
    boot: boot,
    flush: flush,
    toast: toast,
    confirm: confirmBox,
    answerConfirm: answerConfirm,
    go: go,
    touch: touch,
    saveNow: saveNow,
    backupNow: backupNow,
    openFolder: openFolder,
    setTheme: setTheme,
    applyTheme: applyTheme,
    cycleTheme: cycleTheme,
    themeName: themeName,
    resolvedTheme: resolvedTheme,

    subjectById: subjectById,
    gradesOf: gradesOf,
    chaptersOf: chaptersOf,
    homeworkOf: homeworkOf,
    notesOf: notesOf,
    subjectStats: subjectStats,
    taskColor: taskColor,
    categoryName: categoryName,
    tasksOn: tasksOn,
    todayTasks: todayTasks,
    undoneTodayCount: undoneTodayCount,
    recentMemos: recentMemos,
    weekLabels: weekLabels,

    addSubject: addSubject,
    updateSubject: updateSubject,
    removeSubject: removeSubject,
    addTask: addTask,
    updateTask: updateTask,
    removeTask: removeTask,
    toggleTask: toggleTask,
    moveTaskDate: moveTaskDate,
    addHomework: addHomework,
    updateHomework: updateHomework,
    removeHomework: removeHomework,
    addGrade: addGrade,
    updateGrade: updateGrade,
    removeGrade: removeGrade,
    addChapter: addChapter,
    updateChapter: updateChapter,
    removeChapter: removeChapter,
    moveChapter: moveChapter,
    addSubjectNote: addSubjectNote,
    updateSubjectNote: updateSubjectNote,
    removeSubjectNote: removeSubjectNote,
    addMemo: addMemo,
    updateMemo: updateMemo,
    removeMemo: removeMemo,
    togglePin: togglePin,
    issues: issues,
    addIssue: addIssue,
    updateIssue: updateIssue,
    removeIssue: removeIssue,
    toggleIssue: toggleIssue,
    issueStats: issueStats,
    closeWelcome: closeWelcome,
    setSetting: setSetting,
    searchAll: searchAll,
    exportBackup: exportBackup,
    importBackup: importBackup,
    clearModule: clearModule,
    clearAll: clearAll
  };

  window.KB = api;
  window.__KB_STATE__ = S;
})();