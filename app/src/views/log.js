/* 修改日志：记录自己提出的问题与改动，带具体日期时间与内容 */
(function () {
  var KB = window.KB, D = window.KbDate;

  var MODULES = [
    { id: 'home', name: '首页' },
    { id: 'planner', name: '计划表' },
    { id: 'study', name: '学习' },
    { id: 'memo', name: '备忘录' },
    { id: 'log', name: '修改日志' },
    { id: 'settings', name: '数据与设置' },
    { id: 'all', name: '整体' }
  ];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toInput(stamp) {
    if (!stamp) return '';
    return String(stamp).replace(' ', 'T').slice(0, 16);
  }
  function fromInput(v) {
    var s = String(v || '').trim();
    if (!s) return D.nowStamp();
    var date = s.slice(0, 10), time = s.length > 11 ? s.slice(11, 16) : '00:00';
    var p = date.split('-');
    if (p.length === 3) return p[0] + '-' + pad(+p[1]) + '-' + pad(+p[2]) + ' ' + time;
    return D.nowStamp();
  }

  var LogView = {
    data: function () {
      return {
        kb: KB,
        q: '',
        status: 'all',
        mod: 'all',
        modules: MODULES,
        form: { open: false, id: null, at: '', module: 'home', status: 'open', text: '', fixNote: '' }
      };
    },
    computed: {
      all: function () { return this.kb.issues(); },
      stats: function () { return this.kb.issueStats(); },
      list: function () {
        var q = this.q.trim().toLowerCase(), st = this.status, mod = this.mod;
        return this.all.filter(function (it) {
          if (st !== 'all' && (it.status === 'fixed' ? 'fixed' : 'open') !== st) return false;
          if (mod !== 'all' && it.module !== mod) return false;
          if (q && ((it.text || '') + ' ' + (it.fixNote || '')).toLowerCase().indexOf(q) < 0) return false;
          return true;
        });
      },
      groups: function () {
        var today = D.todayStr(), yest = D.addDays(today, -1);
        var out = [], map = {};
        this.list.forEach(function (it) {
          var day = String(it.at || '').slice(0, 10);
          if (!map[day]) {
            map[day] = { day: day, label: day, items: [] };
            out.push(map[day]);
          }
          map[day].items.push(it);
        });
        out.forEach(function (g) {
          if (g.day === today) g.label = '今天 · ' + g.day;
          else if (g.day === yest) g.label = '昨天 · ' + g.day;
        });
        return out;
      }
    },
    watch: {
      'kb.S.params.issueId': function (v) { if (v) this.focusIssue(v); },
      'kb.S.navTick': function () {
        var v = this.kb.S.params.issueId;
        if (v) this.focusIssue(v);
        else if (this.kb.S.params.new) this.startNew();
      }
    },
    mounted: function () {
      var p = this.kb.S.params;
      if (p && p.new) this.startNew();
      else if (p && p.issueId) this.focusIssue(p.issueId);
    },
    methods: {
      moduleName: function (id) {
        for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === id) return MODULES[i].name;
        return '整体';
      },
      startNew: function () {
        this.form = { open: true, id: null, at: D.nowStamp(), module: 'log', status: 'open', text: '', fixNote: '' };
        var self = this;
        this.$nextTick(function () {
          var el = self.$refs.textArea;
          if (el) el.focus();
        });
      },
      edit: function (it) {
        this.form = {
          open: true, id: it.id, at: it.at, module: it.module || 'home',
          status: it.status === 'fixed' ? 'fixed' : 'open', text: it.text || '', fixNote: it.fixNote || ''
        };
        var self = this;
        this.$nextTick(function () {
          var el = self.$refs.textArea;
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        });
      },
      cancel: function () { this.form.open = false; },
      save: function () {
        var f = this.form, text = (f.text || '').trim();
        if (!text) { this.kb.toast('请先写清楚问题内容', 'error'); return; }
        var patch = {
          at: fromInput(f.at), module: f.module, status: f.status,
          text: text, fixNote: (f.fixNote || '').trim()
        };
        if (f.id) {
          this.kb.updateIssue(f.id, patch);
          this.kb.toast('已保存修改', 'ok', 1500);
        } else {
          this.kb.addIssue(patch);
          this.kb.toast('已记下这个问题：' + patch.at, 'ok', 1800);
        }
        this.form.open = false;
      },
      toggle: function (it) {
        var r = this.kb.toggleIssue(it.id);
        if (r) this.kb.toast(r.status === 'fixed' ? '已标记为修复' : '已重新打开', 'ok', 1400);
      },
      remove: async function (it) {
        var ok = await this.kb.confirm({
          title: '删除这条记录',
          text: '「' + String(it.text || '').slice(0, 30) + '」将被删除，不可恢复。',
          okText: '删除', danger: true
        });
        if (!ok) return;
        this.kb.removeIssue(it.id);
        this.kb.toast('已删除', 'ok', 1400);
      },
      focusIssue: function (id) {
        var el = document.getElementById('issue-' + id);
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
    template: `
    <div>
      <div class="page-head">
        <div>
          <h2 class="page-title">修改日志</h2>
          <div class="page-sub">记录你提出的问题与要改的地方，带提出时间、模块和状态</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" @click="startNew">＋ 记录一个问题</button>
        </div>
      </div>

      <div class="log-stats">
        <div class="log-stat"><div class="n">{{ stats.total }}</div><div class="l">全部记录</div></div>
        <div class="log-stat"><div class="n" style="color:var(--danger)">{{ stats.open }}</div><div class="l">待修复</div></div>
        <div class="log-stat"><div class="n" style="color:var(--accent)">{{ stats.fixed }}</div><div class="l">已修复</div></div>
      </div>

      <div v-if="form.open" class="log-form">
        <div class="field-row">
          <div class="field">
            <label>时间<span class="req">*</span></label>
            <input class="input" type="datetime-local" v-model="form.at">
            <span class="hint">默认是现在，可改成问题实际发生的时间</span>
          </div>
          <div class="field">
            <label>所属模块</label>
            <select class="select" v-model="form.module">
              <option v-for="m in modules" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
          </div>
          <div class="field">
            <label>状态</label>
            <select class="select" v-model="form.status">
              <option value="open">待修复</option>
              <option value="fixed">已修复</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>问题内容<span class="req">*</span></label>
          <textarea ref="textArea" class="textarea" v-model="form.text" placeholder="例如：点周视图后，8 点以上的时间轴显示不出来"></textarea>
        </div>
        <div class="field">
          <label>修复说明</label>
          <input class="input" v-model="form.fixNote" placeholder="可选，例如：时间轴改成 0-24 点，并自动定位到 7 点">
        </div>
        <div class="row gap-2" style="justify-content:flex-end">
          <button class="btn" @click="cancel">取消</button>
          <button class="btn btn-primary" @click="save">{{ form.id ? '保存修改' : '添加记录' }}</button>
        </div>
      </div>

      <div class="log-bar">
        <div class="seg">
          <button :aria-pressed="status==='all'" @click="status='all'">全部 {{ stats.total }}</button>
          <button :aria-pressed="status==='open'" @click="status='open'">待修复 {{ stats.open }}</button>
          <button :aria-pressed="status==='fixed'" @click="status='fixed'">已修复 {{ stats.fixed }}</button>
        </div>
        <select class="select" style="max-width:150px" v-model="mod">
          <option value="all">全部模块</option>
          <option v-for="m in modules" :key="'f' + m.id" :value="m.id">{{ m.name }}</option>
        </select>
        <input class="input" style="max-width:240px" v-model="q" placeholder="搜索问题内容或修复说明…">
        <div style="flex:1"></div>
        <span class="small muted">按提出时间倒序</span>
      </div>

      <div v-if="!list.length" class="empty" style="padding:40px 20px">
        <div class="t">{{ all.length ? '没有符合条件的记录' : '还没有记录' }}</div>
        <div class="d">{{ all.length ? '换个状态、模块或关键词试试' : '把发现的 bug、想改的地方记在这里，时间会自动写上' }}</div>
        <button class="btn btn-primary" v-if="!all.length" @click="startNew">记录第一个问题</button>
      </div>

      <div class="log-list">
        <template v-for="g in groups" :key="g.day">
          <div class="log-day">{{ g.label }}</div>
          <div v-for="it in g.items" :key="it.id" :id="'issue-' + it.id" class="log-item" :data-status="it.status === 'fixed' ? 'fixed' : 'open'">
            <div class="h">
              <span class="tm">{{ it.at }}</span>
              <span class="tag">{{ moduleName(it.module) }}</span>
              <span class="chip" :class="it.status === 'fixed' ? 'fixed' : 'open'">{{ it.status === 'fixed' ? '已修复' : '待修复' }}</span>
              <div style="flex:1"></div>
              <div class="ops">
                <button class="btn btn-sm btn-ghost" @click="toggle(it)">{{ it.status === 'fixed' ? '重新打开' : '标记已修复' }}</button>
                <button class="btn btn-sm btn-ghost" @click="edit(it)">编辑</button>
                <button class="btn btn-sm btn-ghost" style="color:var(--danger)" @click="remove(it)">删除</button>
              </div>
            </div>
            <div class="tx">{{ it.text }}</div>
            <div class="fix" v-if="it.fixNote">修复说明：{{ it.fixNote }}</div>
          </div>
        </template>
      </div>
    </div>`
  };

  KbComponent('log-view', LogView);
})();