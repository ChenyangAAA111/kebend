/* 备忘录：列表 + 编辑，800ms 自动保存 */
(function () {
  var KB = window.KB, D = window.KbDate;

  var MemoView = {
    data: function () {
      return {
        kb: KB, q: '', selectedId: null,
        draft: { title: '', content: '' },
        savedText: '', loading: false, timer: null
      };
    },
    computed: {
      list: function () {
        var q = this.q.trim().toLowerCase();
        var all = this.kb.recentMemos();
        if (q) {
          all = all.filter(function (m) {
            return ((m.title || '') + ' ' + (m.content || '')).toLowerCase().indexOf(q) >= 0;
          });
        }
        return all;
      },
      pinned: function () { return this.list.filter(function (m) { return m.pinned; }); },
      others: function () { return this.list.filter(function (m) { return !m.pinned; }); },
      current: function () {
        var id = this.selectedId;
        return this.kb.S.data.memos.find(function (m) { return m.id === id; }) || null;
      }
    },
    watch: {
      draft: {
        deep: true,
        handler: function () { this.schedule(); }
      },
      'kb.S.params.memoId': function (v) {
        if (v && v !== this.selectedId) this.select(v);
      },
      'kb.S.navTick': function () {
        var v = this.kb.S.params.memoId;
        if (v && v !== this.selectedId) this.select(v);
      }
    },
    mounted: function () {
      var want = this.kb.S.params.memoId;
      var target = want || (this.kb.recentMemos(1)[0] || {}).id;
      if (target) this.select(target);
    },
    methods: {
      pickId: function (m) { this.select(m.id); },
      select: function (id) {
        var m = this.kb.S.data.memos.find(function (x) { return x.id === id; });
        if (!m) return;
        this.loading = true;
        this.selectedId = id;
        this.draft = { title: m.title, content: m.content };
        this.savedText = '已保存 ' + this.timeOf(m.updatedAt);
        var self = this;
        this.$nextTick(function () { self.loading = false; });
      },
      timeOf: function (iso) {
        if (!iso) return '';
        var d = new Date(iso);
        return D.pad2(d.getHours()) + ':' + D.pad2(d.getMinutes());
      },
      schedule: function () {
        if (this.loading || !this.selectedId) return;
        var self = this;
        this.savedText = '保存中…';
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(function () { self.saveNow(); }, 800);
      },
      saveNow: function () {
        if (!this.selectedId) return;
        this.kb.updateMemo(this.selectedId, { title: this.draft.title, content: this.draft.content });
        this.savedText = '已保存 ' + this.timeOf(new Date().toISOString());
      },
      create: function () {
        var m = this.kb.addMemo({ title: '', content: '' });
        this.select(m.id);
        var self = this;
        this.$nextTick(function () {
          var el = self.$refs.titleInput;
          if (el) el.focus();
        });
      },
      remove: async function () {
        var self = this;
        var ok = await this.kb.confirm({ title: '删除备忘录', text: '这条记录将被删除，不可恢复。', okText: '删除', danger: true });
        if (!ok) return;
        var id = this.selectedId;
        var next = this.list.filter(function (m) { return m.id !== id; })[0];
        this.kb.removeMemo(id);
        this.selectedId = null;
        if (next) this.select(next.id); else this.draft = { title: '', content: '' };
      },
      togglePin: function () {
        if (!this.selectedId) return;
        this.kb.togglePin(this.selectedId);
        var m = this.current;
        this.kb.toast(m && m.pinned ? '已置顶' : '已取消置顶', 'ok', 1400);
      },
      dateLabel: function (iso) {
        if (!iso) return '';
        var d = new Date(iso);
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + this.timeOf(iso);
      }
    },
    template: `
    <div>
      <div class="page-head">
        <div>
          <h2 class="page-title">备忘录</h2>
          <div class="page-sub">不绑日期的随手记，输入停止后自动保存</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" @click="create">＋ 新建备忘</button>
        </div>
      </div>

      <div class="memo-wrap">
        <div class="memo-side">
          <div class="top">
            <input v-model="q" placeholder="搜索标题与正文…">
          </div>
          <div class="memo-list">
            <div v-if="!list.length" class="empty" style="padding:30px 12px">
              <div class="d">{{ q ? '没有匹配的备忘录' : '还没有备忘录，点右上角新建' }}</div>
            </div>
            <template v-if="pinned.length">
              <div class="memo-group">置顶</div>
              <button v-for="m in pinned" :key="m.id" class="memo-item" :aria-current="selectedId===m.id ? 'true' : null" @click="pickId(m)">
                <div class="t">{{ m.title }}</div>
                <div class="p">{{ (m.content || '空').replace(/\\s+/g, ' ').slice(0, 44) }}</div>
                <div class="d">{{ dateLabel(m.updatedAt) }}</div>
              </button>
            </template>
            <div class="memo-group" v-if="others.length">全部</div>
            <button v-for="m in others" :key="m.id" class="memo-item" :aria-current="selectedId===m.id ? 'true' : null" @click="pickId(m)">
              <div class="t">{{ m.title }}</div>
              <div class="p">{{ (m.content || '空').replace(/\\s+/g, ' ').slice(0, 44) }}</div>
              <div class="d">{{ dateLabel(m.updatedAt) }}</div>
            </button>
          </div>
        </div>

        <div class="memo-main">
          <div v-if="!current" class="empty" style="flex:1">
            <div class="t">左边选一条，或新建一条</div>
            <div class="d">备忘录不进入日历，写公式、记口头交代都放这里</div>
            <button class="btn btn-primary" @click="create">新建备忘录</button>
          </div>
          <template v-else>
            <div class="bar">
              <button class="btn btn-sm btn-ghost" @click="togglePin">{{ current.pinned ? '取消置顶' : '置顶' }}</button>
              <button class="btn btn-sm btn-ghost" style="color:var(--danger)" @click="remove">删除</button>
              <div style="flex:1"></div>
              <span class="status">{{ savedText }}</span>
            </div>
            <input ref="titleInput" class="title" v-model="draft.title" placeholder="标题（留空取正文首行）">
            <textarea class="body" v-model="draft.content" placeholder="写点什么…"></textarea>
          </template>
        </div>
      </div>
    </div>`
  };

  KbComponent('memo-view', MemoView);
})();