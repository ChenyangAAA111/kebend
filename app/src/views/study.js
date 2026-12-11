/* 学习：学科墙 + 学科详情（作业 / 成绩 / 笔记 / 进度） */
(function () {
  var KB = window.KB, D = window.KbDate, C = window.KbCalc;

  /* ---------------- 学科墙 ---------------- */
  var StudyView = {
    data: function () { return { kb: KB, form: { open: false, id: null, name: '', teacher: '', credits: 0, term: '', color: '#2F6B57', note: '' } }; },
    computed: {
      subjects: function () {
        return this.kb.S.data.subjects.slice().sort(function (a, b) { return (a.createdAt || '').localeCompare(b.createdAt || ''); });
      },
      termGPA: function () {
        var kb = this.kb, map = {};
        kb.S.data.subjects.forEach(function (s) {
          map[s.id] = kb.gradesOf(s.id);
        });
        return C.termGPA(kb.S.data.subjects, map, kb.S.data.settings.gpaScheme);
      },
      totals: function () {
        var kb = this.kb;
        return {
          subjects: kb.S.data.subjects.length,
          homework: kb.S.data.homework.filter(function (h) { return h.status !== 'done'; }).length,
          grades: kb.S.data.grades.length
        };
      }
    },
    mounted: function () {
      if (this.kb.S.subjectForm && this.kb.S.subjectForm.open) this.openForm(this.kb.S.subjectForm.id);
    },
    methods: {
      stats: function (s) { return this.kb.subjectStats(s); },
      enter: function (s) { this.kb.go('study', { subjectId: s.id }); },
      openForm: function (id) {
        var s = id ? this.kb.subjectById(id) : null;
        this.form = {
          open: true, id: id || null,
          name: s ? s.name : '', teacher: s ? s.teacher : '',
          credits: s ? s.credits : 0, term: s ? s.term : '',
          color: s ? s.color : '#2F6B57', note: s ? s.note : ''
        };
        this.kb.S.subjectForm = { open: false, id: null };
      },
      close: function () { this.form.open = false; },
      save: function () {
        var f = this.form;
        if (!f.name || !f.name.trim()) { this.kb.toast('请填写学科名称', 'error'); return; }
        var patch = {
          name: f.name.trim(), teacher: f.teacher.trim(), credits: Number(f.credits) || 0,
          term: f.term.trim(), color: f.color, note: f.note
        };
        if (f.id) { this.kb.updateSubject(f.id, patch); this.kb.toast('已保存', 'ok', 1500); }
        else { this.kb.addSubject(patch); this.kb.toast('已添加学科', 'ok', 1500); }
        this.form.open = false;
      },
      colors: function () {
        return ['#2F6B57', '#3F6FA8', '#4A6B75', '#4F7A3A', '#B07A20', '#9A5B3D', '#B4463C', '#6B4E9B'];
      },
      pct: function (s) {
        var p = this.stats(s).progress;
        return p.pct === null ? 0 : p.pct;
      },
      dueText: function (s) {
        var st = this.stats(s);
        if (!st.nextDue) return '';
        var diff = D.diffDays(st.nextDue, D.todayStr());
        if (diff < 0) return '作业已逾期 ' + (-diff) + ' 天';
        if (diff === 0) return '今天有作业到期';
        return '下次作业 ' + st.nextDue + '（' + diff + ' 天后）';
      }
    },
    template: `
    <div>
      <div class="page-head">
        <div>
          <h2 class="page-title">学习</h2>
          <div class="page-sub">
            {{ totals.subjects }} 门学科 · 待完成作业 {{ totals.homework }} 项
            <span v-if="termGPA !== null"> · 学期绩点 {{ termGPA.toFixed(2) }}</span>
          </div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" @click="openForm(null)">＋ 添加学科</button>
        </div>
      </div>

      <div v-if="!subjects.length" class="card">
        <div class="empty">
          <svg class="icon" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
            <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"></path><path d="M4 20.5V5.5"></path><path d="M8 7h8M8 11h5"></path>
          </svg>
          <div class="t">还没有学科</div>
          <div class="d">先建一门课，作业、成绩、笔记和进度都挂在学科下面</div>
          <button class="btn btn-primary" @click="openForm(null)">添加第一门学科</button>
        </div>
      </div>

      <div v-else class="subject-grid">
        <div v-for="s in subjects" :key="s.id" class="subject-card" :style="{ borderLeftColor: s.color }" @click="enter(s)">
          <div class="nm">{{ s.name }}</div>
          <div class="meta">
            {{ s.teacher || '未填教师' }}<span v-if="s.credits"> · {{ s.credits }} 学分</span><span v-if="s.term"> · {{ s.term }}</span>
          </div>
          <div class="stats">
            <div class="st">
              <div class="k">均分</div>
              <div class="v">{{ stats(s).avg === null ? '—' : stats(s).avg.toFixed(1) }}</div>
            </div>
            <div class="st">
              <div class="k">绩点</div>
              <div class="v">{{ stats(s).gp === null ? '—' : stats(s).gp.toFixed(1) }}</div>
            </div>
            <div class="st">
              <div class="k">进度</div>
              <div class="v">{{ stats(s).progress.pct === null ? '—' : stats(s).progress.pct }}<small v-if="stats(s).progress.pct !== null">%</small></div>
            </div>
          </div>
          <div class="progress"><i :style="{ width: pct(s) + '%', background: s.color }"></i></div>
          <div class="due" v-if="stats(s).nextDue">{{ dueText(s) }}</div>
        </div>
      </div>

      <!-- 学科抽屉 -->
      <div class="mask drawer-mask" v-if="form.open" @click.self="close">
        <div class="drawer" role="dialog" aria-modal="true">
          <div class="drawer-h">
            <h3>{{ form.id ? '编辑学科' : '添加学科' }}</h3>
            <button class="iconbtn" @click="close" aria-label="关闭">✕</button>
          </div>
          <div class="drawer-b">
            <div class="field">
              <label>学科名称<span class="req">*</span></label>
              <input class="input" v-model="form.name" placeholder="例如：电路原理" @keydown.enter="save">
            </div>
            <div class="field-row">
              <div class="field"><label>任课教师</label><input class="input" v-model="form.teacher"></div>
              <div class="field"><label>学分</label><input class="input" type="number" step="0.5" min="0" v-model="form.credits"></div>
            </div>
            <div class="field">
              <label>学期</label>
              <input class="input" v-model="form.term" placeholder="例如：2026 秋">
            </div>
            <div class="field">
              <label>颜色</label>
              <div class="swatch-row">
                <button v-for="c in colors()" :key="c" class="swatch" :style="{ background: c }"
                        :aria-pressed="form.color === c" @click="form.color = c" :aria-label="'颜色 ' + c"></button>
              </div>
            </div>
            <div class="field">
              <label>备注</label>
              <textarea class="textarea" v-model="form.note" placeholder="可选"></textarea>
            </div>
          </div>
          <div class="drawer-f">
            <button class="btn" @click="close">取消</button>
            <button class="btn btn-primary" @click="save">{{ form.id ? '保存' : '添加' }}</button>
          </div>
        </div>
      </div>
    </div>`
  };

  /* ---------------- 学科详情 ---------------- */
  var StudyDetail = {
    data: function () {
      return {
        kb: KB,
        tab: 'homework',
        hwForm: { title: '', dueDate: D.todayStr() },
        gradeForm: { name: '', type: '测验', fullScore: 100, score: '', weight: 1, date: D.todayStr() },
        chapterInput: '',
        noteId: null,
        noteDraft: { title: '', content: '' }
      };
    },
    computed: {
      sid: function () { return this.kb.S.params.subjectId; },
      subject: function () { return this.kb.subjectById(this.sid); },
      stats: function () { return this.subject ? this.kb.subjectStats(this.subject) : null; },
      homeworks: function () { return this.kb.homeworkOf(this.sid); },
      grades: function () {
        return this.kb.gradesOf(this.sid).slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
      },
      chapters: function () { return this.kb.chaptersOf(this.sid); },
      notes: function () { return this.kb.notesOf(this.sid); },
      avg: function () {
        var w = C.weightedAverage(this.grades);
        return w.avg;
      },
      gp: function () { return C.gradePoint(this.avg, this.kb.S.data.settings.gpaScheme); },
      progress: function () { return C.progress(this.chapters); },
      typeOptions: function () { return ['平时', '测验', '期中', '期末', '实验']; }
    },
    watch: {
      'kb.S.params.tab': function (v) { if (v) this.tab = v; }
    },
    mounted: function () {
      if (this.kb.S.params.tab) this.tab = this.kb.S.params.tab;
      if (!this.subject) this.kb.go('study');
    },
    methods: {
      back: function () { this.kb.go('study'); },
      fmt: function (n, d) { return n === null || n === undefined ? '—' : Number(n).toFixed(d === undefined ? 1 : d); },
      pct: function (v) { return v === null ? '—' : v + '%'; },
      addHw: function () {
        var f = this.hwForm;
        if (!f.title.trim()) { this.kb.toast('请填写作业内容', 'error'); return; }
        this.kb.addHomework({ subjectId: this.sid, title: f.title.trim(), dueDate: f.dueDate, status: 'todo' });
        this.hwForm = { title: '', dueDate: D.todayStr() };
        this.kb.toast('作业已加入计划表', 'ok', 1800);
      },
      removeHw: async function (h) {
        var ok = await this.kb.confirm({ title: '删除作业', text: '「' + h.title + '」及其在计划表中的事项会被一并删除。', okText: '删除', danger: true });
        if (ok) this.kb.removeHomework(h.id);
      },
      setHwStatus: function (h, v) { this.kb.updateHomework(h.id, { status: v }); },
      addGrade: function () {
        var f = this.gradeForm;
        if (!f.name.trim() || f.score === '' || f.score === null) { this.kb.toast('请填写成绩名称与得分', 'error'); return; }
        this.kb.addGrade({
          subjectId: this.sid, name: f.name.trim(), type: f.type,
          fullScore: Number(f.fullScore) || 100, score: Number(f.score),
          weight: Number(f.weight) || 1, date: f.date
        });
        this.gradeForm = { name: '', type: '测验', fullScore: 100, score: '', weight: 1, date: D.todayStr() };
      },
      saveGrade: function (g) {
        this.kb.updateGrade(g.id, {
          name: g.name, type: g.type,
          fullScore: Number(g.fullScore), score: Number(g.score),
          weight: Number(g.weight), date: g.date
        });
      },
      removeGrade: async function (g) {
        var ok = await this.kb.confirm({ title: '删除成绩', text: '「' + g.name + '」将被删除。', okText: '删除', danger: true });
        if (ok) this.kb.removeGrade(g.id);
      },
      addChapter: function () {
        var v = (this.chapterInput || '').trim();
        if (!v) return;
        this.kb.addChapter(this.sid, v);
        this.chapterInput = '';
      },
      toggleChapter: function (c) { this.kb.updateChapter(c.id, { done: !c.done }); },
      renameChapter: function (c, v) { this.kb.updateChapter(c.id, { title: v }); },
      removeChapter: async function (c) {
        var ok = await this.kb.confirm({ title: '删除章节', text: '「' + c.title + '」将被删除。', okText: '删除', danger: true });
        if (ok) this.kb.removeChapter(c.id);
      },
      move: function (c, d) { this.kb.moveChapter(c.id, d); },
      addNote: function () {
        var n = this.kb.addSubjectNote(this.sid, { title: '新笔记', content: '' });
        this.selectNote(n.id);
      },
      selectNote: function (id) {
        this.noteId = id;
        var n = this.kb.S.data.subjectNotes.find(function (x) { return x.id === id; });
        if (n) this.noteDraft = { title: n.title, content: n.content };
      },
      saveNote: function () {
        if (!this.noteId) return;
        this.kb.updateSubjectNote(this.noteId, { title: this.noteDraft.title, content: this.noteDraft.content });
      },
      removeNote: async function () {
        var ok = await this.kb.confirm({ title: '删除笔记', text: '这条笔记将被删除。', okText: '删除', danger: true });
        if (!ok) return;
        this.kb.removeSubjectNote(this.noteId);
        this.noteId = null;
      },
      del: async function () {
        var r = await this.kb.removeSubject(this.sid);
        if (r) this.kb.go('study');
      }
    },
    template: `
    <div v-if="subject">
      <div class="row" style="margin-bottom:10px">
        <button class="btn btn-sm btn-ghost" @click="back">← 返回学科</button>
      </div>

      <div class="subj-head" :style="{ borderLeftColor: subject.color }">
        <div>
          <h2>{{ subject.name }}</h2>
          <div class="meta">
            {{ subject.teacher || '未填教师' }}<span v-if="subject.credits"> · {{ subject.credits }} 学分</span><span v-if="subject.term"> · {{ subject.term }}</span>
          </div>
        </div>
        <div class="subj-kpis">
          <div><div class="k">加权均分</div><div class="v">{{ fmt(avg) }}</div></div>
          <div><div class="k">绩点</div><div class="v">{{ fmt(gp, 1) }}</div></div>
          <div><div class="k">进度</div><div class="v">{{ pct(progress.pct) }}</div></div>
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button class="tab" :aria-selected="tab==='homework'" @click="tab='homework'">作业<span class="n">{{ homeworks.length }}</span></button>
        <button class="tab" :aria-selected="tab==='grades'" @click="tab='grades'">成绩<span class="n">{{ grades.length }}</span></button>
        <button class="tab" :aria-selected="tab==='notes'" @click="tab='notes'">笔记<span class="n">{{ notes.length }}</span></button>
        <button class="tab" :aria-selected="tab==='progress'" @click="tab='progress'">进度<span class="n">{{ chapters.length }}</span></button>
        <div style="flex:1"></div>
        <button class="linkbtn" style="color:var(--danger)" @click="del">删除学科</button>
      </div>

      <!-- 作业 -->
      <div v-if="tab==='homework'">
        <div class="card card-pad">
          <div class="row gap-2" style="align-items:flex-end">
            <div class="field grow" style="margin-bottom:0">
              <label>作业内容</label>
              <input class="input" v-model="hwForm.title" placeholder="例如：第 6 章习题 1–8" @keydown.enter="addHw">
            </div>
            <div class="field" style="margin-bottom:0;width:150px">
              <label>截止日期</label>
              <input class="input" type="date" v-model="hwForm.dueDate">
            </div>
            <button class="btn btn-primary" @click="addHw">添加</button>
          </div>
        </div>
        <div class="card card-pad mt-4">
          <div v-if="!homeworks.length" class="empty" style="padding:24px 0">
            <div class="t">还没有作业</div>
            <div class="d">添加后会同步出现在计划表的截止日期上</div>
          </div>
          <div v-for="h in homeworks" :key="h.id" class="listrow" :class="{ done: h.status==='done' }">
            <input type="checkbox" :checked="h.status==='done'" @change="setHwStatus(h, h.status==='done' ? 'todo' : 'done')" style="accent-color:var(--accent)">
            <div class="grow">
              <div class="t">{{ h.title }}</div>
              <div class="m">截止 {{ h.dueDate }}</div>
            </div>
            <select class="select" style="width:100px" :value="h.status" @change="setHwStatus(h, $event.target.value)">
              <option value="todo">未开始</option>
              <option value="doing">进行中</option>
              <option value="done">已完成</option>
            </select>
            <button class="btn btn-sm btn-ghost" @click="removeHw(h)">删除</button>
          </div>
        </div>
      </div>

      <!-- 成绩 -->
      <div v-else-if="tab==='grades'">
        <div class="card card-pad">
          <div class="row gap-2" style="flex-wrap:wrap;align-items:flex-end">
            <div class="field" style="margin-bottom:0;min-width:160px">
              <label>名称</label><input class="input" v-model="gradeForm.name" placeholder="第三章测验">
            </div>
            <div class="field" style="margin-bottom:0;width:92px">
              <label>类型</label>
              <select class="select" v-model="gradeForm.type"><option v-for="t in typeOptions" :key="t" :value="t">{{ t }}</option></select>
            </div>
            <div class="field" style="margin-bottom:0;width:82px">
              <label>满分</label><input class="input" type="number" v-model="gradeForm.fullScore">
            </div>
            <div class="field" style="margin-bottom:0;width:82px">
              <label>得分</label><input class="input" type="number" v-model="gradeForm.score">
            </div>
            <div class="field" style="margin-bottom:0;width:72px">
              <label>权重</label><input class="input" type="number" step="0.5" v-model="gradeForm.weight">
            </div>
            <div class="field" style="margin-bottom:0;width:140px">
              <label>日期</label><input class="input" type="date" v-model="gradeForm.date">
            </div>
            <button class="btn btn-primary" @click="addGrade">记一笔</button>
          </div>
        </div>

        <div class="card card-pad mt-4">
          <div class="row-between" style="margin-bottom:8px">
            <h3 style="font-size:14px">成绩明细</h3>
            <div class="small muted">加权均分 {{ fmt(avg) }} · 绩点 {{ fmt(gp, 1) }}</div>
          </div>
          <div v-if="!grades.length" class="empty" style="padding:24px 0">
            <div class="t">还没有成绩</div>
            <div class="d">记录每次测验，均分与绩点会自动重算</div>
          </div>
          <table v-else class="tbl">
            <colgroup><col style="width:24%"><col style="width:12%"><col style="width:11%"><col style="width:11%"><col style="width:10%"><col style="width:18%"><col style="width:14%"></colgroup>
            <thead><tr><th>名称</th><th>类型</th><th>满分</th><th>得分</th><th>权重</th><th>日期</th><th style="text-align:right">操作</th></tr></thead>
            <tbody>
              <tr v-for="g in grades" :key="g.id">
                <td><input class="input" style="padding:2px 4px" v-model="g.name" @change="saveGrade(g)"></td>
                <td><input class="input" style="padding:2px 4px" v-model="g.type" @change="saveGrade(g)"></td>
                <td><input class="input" style="padding:2px 4px" type="number" v-model="g.fullScore" @change="saveGrade(g)"></td>
                <td><input class="input" style="padding:2px 4px" type="number" v-model="g.score" @change="saveGrade(g)"></td>
                <td><input class="input" style="padding:2px 4px" type="number" step="0.5" v-model="g.weight" @change="saveGrade(g)"></td>
                <td><input class="input" style="padding:2px 4px" type="date" v-model="g.date" @change="saveGrade(g)"></td>
                <td style="text-align:right"><button class="btn btn-sm btn-ghost" @click="removeGrade(g)">删除</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 笔记 -->
      <div v-else-if="tab==='notes'" style="display:grid;grid-template-columns:260px minmax(0,1fr);gap:16px">
        <div class="card" style="overflow:hidden">
          <div style="padding:10px 12px;border-bottom:1px solid var(--line)">
            <button class="btn btn-sm btn-block" @click="addNote">＋ 新建笔记</button>
          </div>
          <div v-if="!notes.length" class="empty" style="padding:20px 12px">
            <div class="d">还没有笔记</div>
          </div>
          <button v-for="n in notes" :key="n.id" class="memo-item" :aria-current="noteId===n.id ? 'true' : null" @click="selectNote(n.id)">
            <div class="t">{{ n.title }}</div>
            <div class="p">{{ (n.content || '空').slice(0, 40) }}</div>
          </button>
        </div>
        <div class="card card-pad">
          <div v-if="!noteId" class="empty" style="padding:40px 0">
            <div class="t">选择或新建一条笔记</div>
            <div class="d">学科笔记随学科保存，不进入备忘录</div>
          </div>
          <div v-else>
            <input class="input" style="border:0;border-bottom:1px solid var(--line);border-radius:0;font-family:var(--serif);font-size:16px;font-weight:600;padding-left:0"
                   v-model="noteDraft.title" @change="saveNote" placeholder="笔记标题">
            <textarea class="textarea" style="border:0;min-height:320px;margin-top:10px;padding-left:0" v-model="noteDraft.content"
                      @blur="saveNote" placeholder="正文…"></textarea>
            <div class="row-between">
              <span class="small muted">失焦即保存</span>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" @click="removeNote">删除这条笔记</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 进度 -->
      <div v-else>
        <div class="card card-pad">
          <div class="row-between">
            <h3 style="font-size:14px">章节进度</h3>
            <div class="small muted">{{ progress.done }} / {{ progress.total }} 章 · {{ pct(progress.pct) }}</div>
          </div>
          <div class="progress" style="height:4px;margin:10px 0 4px"><i :style="{ width: (progress.pct || 0) + '%' }"></i></div>
          <div class="row gap-2 mt-4" style="align-items:flex-end">
            <div class="field grow" style="margin-bottom:0">
              <label>新增章节</label>
              <input class="input" v-model="chapterInput" placeholder="例如：第 6 章 三相电路" @keydown.enter="addChapter">
            </div>
            <button class="btn btn-primary" @click="addChapter">添加</button>
          </div>
          <div v-if="!chapters.length" class="empty" style="padding:24px 0">
            <div class="t">还没有章节</div>
            <div class="d">按教材目录加几章，勾选完成即可推进进度</div>
          </div>
          <div v-for="(c, i) in chapters" :key="c.id" class="listrow" :class="{ done: c.done }">
            <input type="checkbox" :checked="c.done" @change="toggleChapter(c)" style="accent-color:var(--accent)">
            <input class="input grow" style="border:0;background:transparent;padding:2px 0" :value="c.title" @change="renameChapter(c, $event.target.value)">
            <button class="btn btn-sm btn-ghost" :disabled="i===0" @click="move(c,-1)">↑</button>
            <button class="btn btn-sm btn-ghost" :disabled="i===chapters.length-1" @click="move(c,1)">↓</button>
            <button class="btn btn-sm btn-ghost" @click="removeChapter(c)">删除</button>
          </div>
        </div>
      </div>
    </div>`
  };

  KbComponent('study-view', StudyView);
  KbComponent('study-detail', StudyDetail);
})();