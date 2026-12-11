/* 通用界面组件：提示、确认、搜索、新建面板、事项编辑器 */
(function () {
  var KB = window.KB;

  /* ---------------- 提示条 ---------------- */
  var ToastStack = {
    data: function () { return { kb: KB }; },
    template: `
      <div class="toast-wrap" aria-live="polite">
        <div v-for="t in kb.S.toasts" :key="t.id" class="toast" :data-kind="t.kind">{{ t.text }}</div>
      </div>`
  };

  /* ---------------- 确认框 ---------------- */
  var ConfirmBox = {
    data: function () { return { kb: KB }; },
    template: `
      <div class="mask" v-if="kb.S.confirm.open" @click.self="kb.answerConfirm(false)">
        <div class="modal" style="width:min(420px,92vw)" role="dialog" aria-modal="true">
          <div class="modal-h">{{ kb.S.confirm.title }}</div>
          <div class="modal-b"><p class="muted" style="line-height:1.85">{{ kb.S.confirm.text }}</p></div>
          <div class="modal-f">
            <button class="btn" @click="kb.answerConfirm(false)">{{ kb.S.confirm.cancelText }}</button>
            <button class="btn" :class="kb.S.confirm.danger ? 'btn-danger' : 'btn-primary'" @click="kb.answerConfirm(true)">{{ kb.S.confirm.okText }}</button>
          </div>
        </div>
      </div>`
  };

  /* ---------------- 搜索 ---------------- */
  var SearchPanel = {
    data: function () { return { kb: KB, q: '' }; },
    computed: {
      groups: function () { return this.kb.searchAll(this.q); }
    },
    mounted: function () { this.$refs.inp.focus(); },
    methods: {
      close: function () { this.kb.S.search.open = false; },
      pick: function (item) {
        this.close();
        this.kb.go(item.go.route, item.go.params);
      }
    },
    template: `
      <div class="mask" @click.self="close" style="place-items:start center">
        <div class="modal search-modal" role="dialog" aria-modal="true">
          <div class="search-input-row">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" style="color:var(--muted)">
              <circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path>
            </svg>
            <input ref="inp" v-model="q" placeholder="搜事项、备忘录、学科、笔记…" @keydown.esc="close">
            <button class="btn btn-sm" @click="close">Esc</button>
          </div>
          <div class="search-results">
            <div v-if="!q" class="sr-empty">输入关键词开始搜索</div>
            <div v-else-if="!groups.length" class="sr-empty">没有找到「{{ q }}」相关的内容</div>
            <template v-for="g in groups" :key="g.group">
              <div class="sr-group">{{ g.group }}</div>
              <button v-for="it in g.items" :key="it.id" class="sr-item" @click="pick(it)">
                <div class="t">{{ it.title }}</div>
                <div class="m">{{ it.meta }}</div>
              </button>
            </template>
          </div>
        </div>
      </div>`
  };

  /* ---------------- 新建面板 ---------------- */
  var NewPanel = {
    data: function () { return { kb: KB }; },
    methods: {
      close: function () { this.kb.S.newPanel.open = false; },
      newTask: function () {
        this.close();
        this.kb.S.taskEditor = { open: true, id: null, date: window.KbDate.todayStr(), draft: null };
      },
      newMemo: function () {
        this.close();
        var m = this.kb.addMemo({ title: '无标题', content: '' });
        this.kb.go('memo', { memoId: m.id });
      },
      newSubject: function () {
        this.close();
        this.kb.go('study');
        this.kb.S.subjectForm = { open: true, id: null };
      },
      newIssue: function () {
        this.close();
        this.kb.go('log', { new: 1 });
      }
    },
    template: `
      <div class="mask" @click.self="close" style="place-items:start center">
        <div class="modal" style="width:min(440px,92vw);margin-top:12vh" role="dialog" aria-modal="true">
          <div class="modal-h">新建</div>
          <div class="modal-b">
            <div class="col gap-2">
              <button class="btn btn-block" style="justify-content:flex-start;padding:12px 14px" @click="newTask">
                <b style="margin-right:8px">事项</b><span class="muted small">加到计划表，可设时间与分类</span>
              </button>
              <button class="btn btn-block" style="justify-content:flex-start;padding:12px 14px" @click="newMemo">
                <b style="margin-right:8px">备忘录</b><span class="muted small">随手记，不绑日期</span>
              </button>
              <button class="btn btn-block" style="justify-content:flex-start;padding:12px 14px" @click="newSubject">
                <b style="margin-right:8px">学科</b><span class="muted small">建一门课，才有作业与成绩</span>
              </button>
              <button class="btn btn-block" style="justify-content:flex-start;padding:12px 14px" @click="newIssue">
                <b style="margin-right:8px">修改日志</b><span class="muted small">记下一个 bug 或想改的地方</span>
              </button>
            </div>
          </div>
          <div class="modal-f"><button class="btn" @click="close">取消</button></div>
        </div>
      </div>`
  };

  /* ---------------- 事项编辑器 ---------------- */
  var TaskEditor = {
    data: function () {
      var kb = KB;
      var st = kb.S.taskEditor;
      var src = st.id ? kb.S.data.tasks.find(function (t) { return t.id === st.id; }) : null;
      var draft = src ? Object.assign({}, src) : {
        title: '', date: st.date || window.KbDate.todayStr(),
        startTime: '', endTime: '', category: 'personal', note: '',
        done: false, source: 'manual', homeworkId: null
      };
      return { kb: kb, draft: draft, isHomework: draft.source === 'homework', editing: !!st.id };
    },
    computed: {
      categories: function () {
        var list = [{ id: 'personal', name: '个人' }, { id: 'exam', name: '考试' }];
        this.kb.S.data.subjects.forEach(function (s) { list.push({ id: s.id, name: s.name }); });
        return list;
      }
    },
    methods: {
      close: function () { this.kb.S.taskEditor = { open: false, id: null, date: null, draft: null }; },
      save: function () {
        var d = this.draft;
        if (!d.title || !d.title.trim()) { this.kb.toast('请填写事项标题', 'error'); return; }
        if (d.endTime && !d.startTime) d.endTime = '';
        if (this.editing) {
          this.kb.updateTask(d.id, {
            title: d.title, date: d.date, startTime: d.startTime, endTime: d.endTime,
            category: d.category, note: d.note
          });
          this.kb.toast('已保存事项', 'ok', 1500);
        } else {
          this.kb.addTask({
            title: d.title, date: d.date, startTime: d.startTime, endTime: d.endTime,
            category: d.category, note: d.note
          });
          this.kb.toast('已添加事项', 'ok', 1500);
        }
        this.close();
      },
      remove: async function () {
        var self = this;
        var ok = await this.kb.confirm({ title: '删除事项', text: '「' + this.draft.title + '」将被删除。', okText: '删除', danger: true });
        if (!ok) return;
        var r = this.kb.removeTask(this.draft.id);
        if (r) { this.kb.toast('已删除', 'ok', 1500); this.close(); }
      }
    },
    template: `
      <div class="mask" @click.self="close" style="place-items:start center">
        <div class="modal" style="margin-top:10vh" role="dialog" aria-modal="true">
          <div class="modal-h">{{ editing ? '编辑事项' : '新建事项' }}</div>
          <div class="modal-b">
            <div class="field">
              <label>标题<span class="req">*</span></label>
              <input class="input" v-model="draft.title" :disabled="isHomework" placeholder="例如：第 6 章习题" @keydown.enter="save">
              <span class="hint" v-if="isHomework">作业事项的标题需要在对应学科里修改</span>
            </div>
            <div class="field">
              <label>日期</label>
              <input class="input" type="date" v-model="draft.date">
            </div>
            <div class="field-row">
              <div class="field">
                <label>开始时间</label>
                <input class="input" type="time" v-model="draft.startTime" :disabled="isHomework">
              </div>
              <div class="field">
                <label>结束时间</label>
                <input class="input" type="time" v-model="draft.endTime" :disabled="isHomework">
              </div>
            </div>
            <div class="field">
              <label>分类</label>
              <select class="select" v-model="draft.category" :disabled="isHomework">
                <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
              </select>
            </div>
            <div class="field">
              <label>备注</label>
              <textarea class="textarea" v-model="draft.note" placeholder="可选"></textarea>
            </div>
          </div>
          <div class="modal-f">
            <button v-if="editing" class="btn btn-danger" style="margin-right:auto" @click="remove">删除</button>
            <button class="btn" @click="close">取消</button>
            <button class="btn btn-primary" @click="save">{{ editing ? '保存' : '添加' }}</button>
          </div>
        </div>
      </div>`
  };

  KbComponent('toast-stack', ToastStack);
  KbComponent('confirm-box', ConfirmBox);
  KbComponent('search-panel', SearchPanel);
  KbComponent('new-panel', NewPanel);
  KbComponent('task-editor', TaskEditor);
})();