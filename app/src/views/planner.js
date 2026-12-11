/* 计划表：月视图 + 周视图 + 当天面板 + 拖拽改期改时间 */
(function () {
  var KB = window.KB, D = window.KbDate, C = window.KbCalc;

  var PlannerView = {
    data: function () {
      var t = D.todayStr();
      return {
        kb: KB,
        view: 'month',
        cursor: t,
        selected: t,
        filter: 'all',
        inline: { date: null, title: '' },
        panelInput: '',
        todayStr: t,
        dragId: null,
        dragOverDate: null,
        weekDrag: null,
        hourPx: 52,
        sbw: 10
      };
    },
    computed: {
      year: function () { return D.yearOf(this.cursor); },
      month: function () { return D.monthOf(this.cursor); },
      monthTitle: function () { return D.monthLabel(this.year, this.month); },
      weekStart: function () { return this.kb.S.data.settings.weekStart === 0 ? 0 : 1; },
      weekLabels: function () { return this.kb.weekLabels(); },
      cells: function () {
        var self = this;
        return D.monthGrid(this.year, this.month, this.weekStart).map(function (c) {
          var list = self.tasksOf(c.date);
          return {
            date: c.date, day: c.day, inMonth: c.inMonth, isToday: c.isToday,
            total: list.length,
            show: list.slice(0, 3),
            more: Math.max(0, list.length - 3)
          };
        });
      },
      weekDates: function () { return D.weekDays(this.selected, this.weekStart); },
      selectedTasks: function () { return this.tasksOf(this.selected); },
      selectedUndone: function () {
        return this.selectedTasks.filter(function (t) { return !t.done; }).length;
      },
      filters: function () {
        var list = [{ id: 'all', name: '全部' }, { id: 'personal', name: '个人' }, { id: 'exam', name: '考试' }];
        this.kb.S.data.subjects.forEach(function (s) { list.push({ id: s.id, name: s.name }); });
        return list;
      },
      hours: function () {
        var out = [];
        for (var h = 0; h <= 23; h++) out.push(h);
        return out;
      }
    },
    watch: {
      view: function (v) { if (v === 'week') this.scrollToWorkHours(); },
      'kb.S.params.date': function (v) {
        if (v) { this.selected = v; this.cursor = v; }
      },
      'kb.S.navTick': function () {
        var p = this.kb.S.params.date;
        if (p) { this.selected = p; this.cursor = p; }
      }
    },
    mounted: function () {
      var p = this.kb.S.params.date;
      if (p) { this.selected = p; this.cursor = p; }
      if (this.view === 'week') this.scrollToWorkHours();
      this.measureSb();
      window.addEventListener('resize', this.measureSb);
    },
    beforeUnmount: function () {
      window.removeEventListener('resize', this.measureSb);
    },
    methods: {
      matchFilter: function (t) {
        if (this.filter === 'all') return true;
        return t.category === this.filter;
      },
      tasksOf: function (date) {
        var self = this;
        return this.kb.tasksOn(date).filter(function (t) { return self.matchFilter(t); });
      },
      goMonth: function (delta) {
        var y = this.year, m = this.month + delta;
        if (m < 1) { m = 12; y--; }
        if (m > 12) { m = 1; y++; }
        this.cursor = y + '-' + D.pad2(m) + '-01';
      },
      goWeek: function (delta) {
        this.selected = D.addDays(this.selected, delta * 7);
        this.cursor = this.selected;
      },
      prev: function () { this.view === 'month' ? this.goMonth(-1) : this.goWeek(-1); },
      next: function () { this.view === 'month' ? this.goMonth(1) : this.goWeek(1); },
      toToday: function () {
        var t = D.todayStr();
        this.cursor = t; this.selected = t;
      },
      pick: function (date) { this.selected = date; },
      openTask: function (id) {
        this.kb.S.taskEditor = { open: true, id: id, date: null, draft: null };
      },
      newTask: function (date) {
        this.kb.S.taskEditor = { open: true, id: null, date: date || this.selected, draft: null };
      },
      toggle: function (t) { this.kb.toggleTask(t.id); },
      startInline: function (date) {
        this.inline = { date: date, title: '' };
        var self = this;
        this.$nextTick(function () {
          var el = self.$refs['inl_' + date];
          if (Array.isArray(el)) el = el[0];
          if (el && typeof el.focus === 'function') el.focus();
        });
      },
      commitInline: function () {
        if (!this.inline.date) return;
        var title = (this.inline.title || '').trim();
        if (!title) { this.inline = { date: null, title: '' }; return; }
        this.kb.addTask({ title: title, date: this.inline.date, category: this.filter === 'all' ? 'personal' : this.filter });
        this.inline = { date: null, title: '' };
      },
      color: function (t) { return this.kb.taskColor(t); },
      catName: function (t) { return this.kb.categoryName(t); },
      timeText: function (t) {
        return D.timeLabel(t.startTime, t.endTime, this.kb.S.data.settings.timeFormat);
      },
      /* ---- 月视图拖拽 ---- */
      onDragStart: function (e, t) {
        this.dragId = t.id;
        try { e.dataTransfer.setData('text/plain', t.id); } catch (err) {}
        e.dataTransfer.effectAllowed = 'move';
      },
      onDragOver: function (e, date) {
        e.preventDefault();
        this.dragOverDate = date;
      },
      onDrop: function (e, date) {
        e.preventDefault();
        var id = this.dragId;
        try { id = e.dataTransfer.getData('text/plain') || id; } catch (err) {}
        if (id) this.kb.moveTaskDate(id, date);
        this.dragId = null;
        this.dragOverDate = null;
        this.selected = date;
      },
      /* ---- 周视图拖拽改时间 ---- */
      weekStyle: function (t) {
        var start = t.startTime ? D.minutes(t.startTime) : 480;
        var end = t.endTime ? D.minutes(t.endTime) : start + 60;
        var dur = Math.max(30, end - start);
        var top = (start / 60) * this.hourPx;
        var h = (dur / 60) * this.hourPx - 2;
        var dragging = this.weekDrag && this.weekDrag.id === t.id;
        return {
          top: top + 'px',
          height: Math.max(18, h) + 'px',
          borderLeftColor: this.color(t)
        };
      },
      startWeekDrag: function (e, t) {
        if (t.source === 'homework') return;
        e.preventDefault();
        var self = this;
        var startY = e.clientY;
        var origStart = t.startTime ? D.minutes(t.startTime) : 480;
        var origEnd = t.endTime ? D.minutes(t.endTime) : origStart + 60;
        this.weekDrag = { id: t.id, dy: 0 };
        function move(ev) {
          self.weekDrag = { id: t.id, dy: ev.clientY - startY };
        }
        function up(ev) {
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          var dy = ev.clientY - startY;
          var perMin = self.hourPx / 60;
          var delta = Math.round((dy / perMin) / 30) * 30;
          if (delta !== 0) {
            var dur = origEnd - origStart;
            var s2 = Math.max(0, Math.min(1440 - dur, origStart + delta));
            self.kb.updateTask(t.id, {
              startTime: D.hhmm(s2),
              endTime: D.hhmm(s2 + dur)
            });
            self.kb.toast('已调整为 ' + D.hhmm(s2), 'ok', 1400);
          }
          self.weekDrag = null;
        }
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
      },
      measureSb: function () {
        var el = this.$refs.wkvBody;
        if (Array.isArray(el)) el = el[0];
        if (!el) return;
        var w = el.offsetWidth - el.clientWidth;
        if (w >= 0 && w !== this.sbw) this.sbw = w;
      },
      scrollToWorkHours: function () {
        var self = this;
        this.$nextTick(function () {
          var el = self.$refs.wkvBody;
          if (Array.isArray(el)) el = el[0];
          if (!el) return;
          el.scrollTop = Math.max(0, 7 * self.hourPx - 8);
          self.measureSb();
        });
      },
      allDayOf: function (date) {
        return this.tasksOf(date).filter(function (t) { return !t.startTime; });
      },
      timedOf: function (date) {
        return this.tasksOf(date).filter(function (t) { return !!t.startTime; });
      },
      weekTitle: function () {
        var a = this.weekDates[0], b = this.weekDates[6];
        return D.formatCN(a) + ' — ' + D.monthOf(b) + '月' + D.dayOf(b) + '日';
      },
      weekColStyle: function (t) {
        if (this.weekDrag && this.weekDrag.id === t.id) {
          var st = this.weekStyle(t);
          st.transform = 'translateY(' + this.weekDrag.dy + 'px)';
          st.zIndex = 6;
          st.opacity = 0.85;
          return st;
        }
        return this.weekStyle(t);
      },
      addFromPanel: function () {
        var v = (this.panelInput || '').trim();
        if (!v) return;
        this.kb.addTask({ title: v, date: this.selected, category: this.filter === 'all' ? 'personal' : this.filter });
        this.panelInput = '';
      },
      formatCN: function (d) { return D.formatCN(d); },
      dayNum: function (d) { return D.dayOf(d); },
      pad: function (h) { return D.pad2(h); }
    },
    template: `
    <div>
      <div class="page-head">
        <div>
          <h2 class="page-title">计划表</h2>
          <div class="page-sub">拖拽事项可改期；周视图上下拖动可改时间</div>
        </div>
        <div class="page-actions">
          <select class="select" style="width:132px" v-model="filter">
            <option v-for="f in filters" :key="f.id" :value="f.id">{{ f.name }}</option>
          </select>
          <button class="btn btn-primary" @click="newTask(selected)">＋ 新建事项</button>
        </div>
      </div>

      <div class="planner">
        <div class="planner-main">
          <div class="cal-toolbar">
            <div class="row">
              <button class="iconbtn" @click="prev" aria-label="上一页">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 6l-6 6 6 6"></path></svg>
              </button>
              <button class="btn btn-sm" @click="toToday">今天</button>
              <button class="iconbtn" @click="next" aria-label="下一页">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6l6 6-6 6"></path></svg>
              </button>
              <span class="cal-title" style="margin-left:8px">{{ view === 'month' ? monthTitle : weekTitle() }}</span>
            </div>
            <div class="seg">
              <button :aria-pressed="view === 'month'" @click="view = 'month'">月</button>
              <button :aria-pressed="view === 'week'" @click="view = 'week'">周</button>
            </div>
          </div>

          <!-- 月视图 -->
          <div v-if="view === 'month'">
            <div class="weekday-row">
              <div v-for="w in weekLabels" :key="w">周{{ w }}</div>
            </div>
            <div class="month">
              <div v-for="c in cells" :key="c.date" class="mcell" :data-date="c.date"
                   :class="{ out: !c.inMonth, today: c.isToday, dragover: dragOverDate === c.date }"
                   @dragover="onDragOver($event, c.date)"
                   @dragleave="dragOverDate = null"
                   @drop="onDrop($event, c.date)"
                   @dblclick="startInline(c.date)"
                   @click.self="pick(c.date)">
                <div class="mdate">{{ c.day }}</div>
                <button class="mcell-add" title="在这天添加事项" @click.stop="startInline(c.date)">＋</button>
                <div class="mtasks">
                  <button v-for="t in c.show" :key="t.id" class="chip-task"
                          :class="{ done: t.done }"
                          :style="{ borderLeftColor: color(t) }"
                          draggable="true"
                          @dragstart="onDragStart($event, t)"
                          @click.stop="openTask(t.id)"
                          :title="t.title + ' · ' + catName(t)">
                    <span class="ellipsis">{{ t.title }}</span>
                  </button>
                  <button v-if="c.more" class="mcell-more" @click.stop="pick(c.date)">+{{ c.more }} 项</button>
                </div>
                <input v-if="inline.date === c.date" :ref="'inl_' + c.date"
                       class="input" style="margin-top:auto;padding:2px 4px;font-size:11px"
                       v-model="inline.title"
                       @keydown.enter="commitInline" @keydown.esc="inline.date = null" @blur="commitInline" @click.stop>
              </div>
            </div>
          </div>

          <!-- 周视图 -->
          <div v-else class="wkv">
            <div class="wkv-head" :style="{ paddingRight: sbw + 'px' }">
              <div class="c"></div>
              <div v-for="(d, i) in weekDates" :key="d" class="c" :class="{ today: d === todayStr }">
                <div class="d">周{{ weekLabels[i] }}</div>
                <div class="n">{{ dayNum(d) }}</div>
              </div>
            </div>
            <div class="wkv-allday" :style="{ paddingRight: sbw + 'px' }">
              <div class="lab">全天</div>
              <div v-for="d in weekDates" :key="'a' + d" class="c">
                <button v-for="t in allDayOf(d)" :key="t.id" class="chip-task"
                        :class="{ done: t.done }" :style="{ borderLeftColor: color(t) }"
                        draggable="true" @dragstart="onDragStart($event, t)" @click.stop="openTask(t.id)">
                  <span class="ellipsis">{{ t.title }}</span>
                </button>
              </div>
            </div>
            <div class="wkv-body" ref="wkvBody">
              <div class="wkv-hours">
                <div v-for="h in hours" :key="h" class="h" :style="{ top: (h * hourPx) + 'px' }">{{ pad(h) }}:00</div>
              </div>
              <div v-for="d in weekDates" :key="'col' + d" class="wkv-col" :class="{ today: d === todayStr }" @dblclick="newTask(d)">
                <div v-for="t in timedOf(d)" :key="t.id" class="wkv-block"
                     :class="{ done: t.done }"
                     :style="weekColStyle(t)"
                     @click.stop="openTask(t.id)"
                     @mousedown="startWeekDrag($event, t)"
                     :title="t.title + ' · ' + timeText(t)">
                  <div class="ellipsis" style="font-weight:500">{{ t.title }}</div>
                  <div class="ellipsis" style="opacity:.7">{{ timeText(t) }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 当天面板 -->
        <aside class="card card-pad daypanel">
          <div class="daypanel-h">
            <div class="d">{{ formatCN(selected) }}</div>
            <div class="m">{{ selectedTasks.length }} 项 · 未完成 {{ selectedUndone }}</div>
          </div>
          <div v-if="!selectedTasks.length" class="empty" style="padding:22px 0">
            <div class="t">这天还空着</div>
            <div class="d">在下面输入框写一句就能加</div>
          </div>
          <div class="daytasks">
            <div v-for="t in selectedTasks" :key="t.id" class="daytask" :class="{ done: t.done }" @click="openTask(t.id)">
              <input type="checkbox" :checked="t.done" @click.stop @change="toggle(t)">
              <div class="bar" :style="{ background: color(t) }"></div>
              <div class="body">
                <div class="t">{{ t.title }}</div>
                <div class="m">{{ timeText(t) }} · {{ catName(t) }}<span v-if="t.source === 'homework'"> · 作业</span></div>
              </div>
            </div>
          </div>
          <div class="inline-add">
            <input v-model="panelInput" placeholder="添加事项，回车确认" @keydown.enter="addFromPanel">
            <button class="btn btn-sm" @click="addFromPanel">添加</button>
          </div>
        </aside>
      </div>
    </div>`
  };

  KbComponent('planner-view', PlannerView);
})();