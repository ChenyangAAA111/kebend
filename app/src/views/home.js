/* 首页总览：今天 / 学科 / 本周 / 最近备忘 */
(function () {
  var KB = window.KB, D = window.KbDate, C = window.KbCalc;

  var HomeView = {
    data: function () {
      return { kb: KB, newTitle: '', today: D.todayStr() };
    },
    computed: {
      dateText: function () { return D.formatCN(this.today); },
      tasks: function () { return this.kb.todayTasks(); },
      doneCount: function () { return this.tasks.filter(function (t) { return t.done; }).length; },
      undone: function () { return this.tasks.length - this.doneCount; },
      subjects: function () {
        return this.kb.S.data.subjects.slice(0, 5);
      },
      memos: function () { return this.kb.recentMemos(3); },
      weekDates: function () { return D.weekDays(this.today, this.kb.S.data.settings.weekStart === 0 ? 0 : 1); },
      weekLabels: function () { return this.kb.weekLabels(); },
      showWeek: function () { return this.kb.S.data.settings.showWeekStrip !== false; },
      isEmpty: function () {
        var d = this.kb.S.data;
        return !d.subjects.length && !d.tasks.length && !d.memos.length;
      },
      hasSubject: function () { return this.kb.S.data.subjects.length > 0; },
      weekPct: function () {
        var self = this, total = 0, done = 0;
        this.weekDates.forEach(function (d) {
          self.kb.tasksOn(d).forEach(function (t) { total++; if (t.done) done++; });
        });
        return { total: total, done: done, pct: total ? Math.round(done / total * 100) : 0 };
      }
    },
    methods: {
      toggle: function (t) { this.kb.toggleTask(t.id); },
      open: function (t) { this.kb.S.taskEditor = { open: true, id: t.id, date: null, draft: null }; },
      addTask: function () {
        var v = (this.newTitle || '').trim();
        if (!v) return;
        this.kb.addTask({ title: v, date: this.today, category: 'personal' });
        this.newTitle = '';
        this.kb.toast('已加入今天', 'ok', 1400);
      },
      timeText: function (t) { return D.timeLabel(t.startTime, t.endTime, this.kb.S.data.settings.timeFormat); },
      color: function (t) { return this.kb.taskColor(t); },
      cat: function (t) { return this.kb.categoryName(t); },
      stats: function (s) { return this.kb.subjectStats(s); },
      pct: function (s) { var p = this.stats(s).progress; return p.pct === null ? 0 : p.pct; },
      enter: function (s) { this.kb.go('study', { subjectId: s.id }); },
      openMemo: function (m) { this.kb.go('memo', { memoId: m.id }); },
      toDay: function (d) { this.kb.go('planner', { date: d }); },
      hasTask: function (d) { return this.kb.tasksOn(d).length > 0; },
      newSubject: function () { this.kb.go('study'); this.kb.S.subjectForm = { open: true, id: null }; },
      newMemo: function () {
        var m = this.kb.addMemo({ title: '', content: '' });
        this.kb.go('memo', { memoId: m.id });
      }
    },
    template: `
    <div>
      <div class="home-top">
        <div>
          <div class="home-date">
            {{ dateText }}
            <span class="sub">今天 {{ tasks.length }} 件事 · 已完成 {{ doneCount }}</span>
          </div>
        </div>
        <div class="home-counts">
          <div>
            <div class="k">今日未完成</div>
            <div class="v">{{ undone }}</div>
          </div>
          <div>
            <div class="k">本周完成率</div>
            <div class="v">{{ weekPct.pct }}<span style="font-size:12px">%</span></div>
          </div>
        </div>
      </div>

      <!-- 全新空状态 -->
      <div v-if="isEmpty" class="guide">
        <div class="row-between" style="margin-bottom:4px">
          <h3 style="font-size:15px">三步就能开始用</h3>
          <span class="small muted">数据只存在这台电脑</span>
        </div>
        <div class="guide-step">
          <span class="n">01</span>
          <div class="t"><b>添加第一门学科</b><div class="small muted">有了学科，作业、成绩、进度才有归属</div></div>
          <button class="btn btn-primary btn-sm" @click="newSubject">添加学科</button>
        </div>
        <div class="guide-step">
          <span class="n">02</span>
          <div class="t"><b>加一件今天要做的事</b><div class="small muted">会出现在计划表与首页</div></div>
          <button class="btn btn-sm" @click="kb.S.newPanel.open = true">新建事项</button>
        </div>
        <div class="guide-step">
          <span class="n">03</span>
          <div class="t"><b>写第一条备忘</b><div class="small muted">随手记，不占日历</div></div>
          <button class="btn btn-sm" @click="newMemo">写备忘</button>
        </div>
      </div>

      <div v-else class="home-grid">
        <div class="home-col">
          <!-- 今天 -->
          <div class="card card-pad">
            <div class="card-h">
              <h3>今天要做的</h3>
              <button class="more" @click="toDay(today)">去计划表 →</button>
            </div>
            <div v-if="!tasks.length" class="empty" style="padding:20px 0">
              <div class="t">今天空着</div>
              <div class="d">在下面写一句就能加一件事</div>
            </div>
            <div v-for="t in tasks" :key="t.id" class="quick-line" :class="{ done: t.done }" @click="open(t)">
              <span class="box" :class="{ on: t.done }" @click.stop="toggle(t)">
                <svg v-if="t.done" viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"></path></svg>
              </span>
              <span class="t">{{ t.title }}</span>
              <span class="tm">{{ timeText(t) }}</span>
            </div>
            <div class="inline-add">
              <input v-model="newTitle" placeholder="添加今天要做的事，回车确认" @keydown.enter="addTask">
              <button class="btn btn-sm" @click="addTask">添加</button>
            </div>
          </div>

          <!-- 本周 -->
          <div class="card card-pad" v-if="showWeek">
            <div class="card-h">
              <h3>本周</h3>
              <span class="more" style="cursor:default">完成 {{ weekPct.done }}/{{ weekPct.total }}</span>
            </div>
            <div class="weekstrip">
              <div v-for="(d, i) in weekDates" :key="d" class="ws-day" :data-date="d" :class="{ today: d === today }" @click="toDay(d)">
                <div class="w">周{{ weekLabels[i] }}</div>
                <div class="n">{{ d.slice(8) }}</div>
                <div class="dot" v-if="hasTask(d)"></div>
                <div v-else style="height:4px;margin-top:3px"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="home-col">
          <!-- 学科 -->
          <div class="card card-pad">
            <div class="card-h">
              <h3>我的学科</h3>
              <button class="more" @click="newSubject">＋ 添加</button>
            </div>
            <div v-if="!hasSubject" class="empty" style="padding:18px 0">
              <div class="d">还没有学科</div>
              <button class="btn btn-sm btn-primary" @click="newSubject">先建一门学科</button>
            </div>
            <div v-for="s in subjects" :key="s.id" class="subject-mini" @click="enter(s)">
              <span class="dot" :style="{ background: s.color }"></span>
              <span class="nm">{{ s.name }}</span>
              <span class="bar"><i :style="{ width: pct(s) + '%', background: s.color }"></i></span>
              <span class="pg">{{ stats(s).progress.pct === null ? '—' : stats(s).progress.pct + '%' }}</span>
            </div>
            <div v-if="subjects.length" class="small muted" style="margin-top:8px">
              点学科进入作业、成绩、笔记与进度
            </div>
          </div>

          <!-- 备忘录 -->
          <div class="card card-pad">
            <div class="card-h">
              <h3>最近的备忘录</h3>
              <button class="more" @click="kb.go('memo')">全部 →</button>
            </div>
            <div v-if="!memos.length" class="empty" style="padding:18px 0">
              <div class="d">还没有备忘录</div>
              <button class="btn btn-sm" @click="newMemo">记点什么</button>
            </div>
            <button v-for="m in memos" :key="m.id" class="memo-mini" @click="openMemo(m)">
              <div class="t">{{ m.title }}</div>
              <div class="d">{{ (m.content || '').replace(/\\s+/g, ' ').slice(0, 34) }}</div>
            </button>
          </div>
        </div>
      </div>
    </div>`
  };

  KbComponent('home-view', HomeView);
})();