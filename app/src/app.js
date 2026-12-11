/* 根组件：外壳、路由、快捷键 */
(function () {
  var KB = window.KB;
  var MODS = [
    { id: 'home', no: '01', name: '首页总览' },
    { id: 'planner', no: '02', name: '计划表' },
    { id: 'study', no: '03', name: '学习' },
    { id: 'memo', no: '04', name: '备忘录' },
    { id: 'log', no: '05', name: '修改日志' },
    { id: 'settings', no: '06', name: '数据与设置' }
  ];

  var app = Vue.createApp({
    data: function () { return { kb: KB }; },
    computed: {
      route: function () { return this.kb.S.route; },
      params: function () { return this.kb.S.params; },
      saveState: function () { return this.kb.S.saveState; },
      saveError: function () { return this.kb.S.saveError; },
      dataPath: function () { return this.kb.S.dataPath; },
      themeName: function () { return this.kb.themeName(); },
      resolvedTheme: function () { return this.kb.S.themeResolved; },
      search: function () { return this.kb.S.search; },
      newPanel: function () { return this.kb.S.newPanel; },
      taskEditor: function () { return this.kb.S.taskEditor; },
      saveLabel: function () {
        var s = this.kb.S;
        if (s.saveState === 'saving') return '保存中…';
        if (s.saveState === 'error') return '保存失败';
        if (s.saveState === 'saved') return '已保存 ' + s.savedAt;
        return '已就绪';
      },
      shortPath: function () {
        var p = this.kb.S.dataPath;
        if (!p) return '本地数据';
        var parts = p.replace(/\\/g, '/').split('/');
        return parts.slice(-2).join('/');
      },
      navItems: function () {
        var kb = this.kb;
        var counts = [
          null,
          kb.undoneTodayCount() || null,
          kb.S.data.subjects.length || null,
          kb.S.data.memos.length || null,
          kb.issueStats().open || null,
          null
        ];
        return MODS.map(function (m, i) {
          return { id: m.id, no: m.no, name: m.name, badge: counts[i] };
        });
      },
      currentTitle: function () {
        var r = this.route;
        for (var i = 0; i < MODS.length; i++) if (MODS[i].id === r) return MODS[i].name;
        return '课业本';
      },
      crumbExtra: function () {
        if (this.route === 'study' && this.params.subjectId) {
          var s = this.kb.subjectById(this.params.subjectId);
          return s ? s.name : '';
        }
        if (this.route === 'planner' && this.params.date) return this.params.date;
        return '';
      }
    },
    methods: {
      go: function (r, p) { this.kb.go(r, p); },
      cycleTheme: function () { this.kb.cycleTheme(); },
      openFolder: function () { window.kb.openDataFolder(); },
      openSearch: function () { this.kb.S.search = { open: true, q: '' }; },
      openNew: function () { this.kb.S.newPanel.open = true; },
      onSaveClick: async function () {
        await this.kb.flush();
        var s = this.kb.S;
        if (s.saveState === 'error') this.kb.toast('保存失败：' + s.saveError, 'error', 5000);
        else this.kb.toast('已保存 ' + s.savedAt, 'ok', 1600);
      }
    },
    mounted: function () {
      var self = this;
      window.addEventListener('keydown', function (e) {
        var mod = e.ctrlKey || e.metaKey;
        if (mod && e.key >= '1' && e.key <= '6') {
          e.preventDefault();
          self.kb.go(MODS[parseInt(e.key, 10) - 1].id);
          return;
        }
        if (mod && (e.key === 'n' || e.key === 'N')) {
          e.preventDefault();
          self.kb.S.newPanel.open = true;
          return;
        }
        if (mod && (e.key === 'k' || e.key === 'K')) {
          e.preventDefault();
          self.kb.S.search = { open: true, q: '' };
          return;
        }
        if (mod && (e.key === 's' || e.key === 'S')) {
          e.preventDefault();
          self.kb.flush();
          return;
        }
        if (e.key === 'Escape') {
          if (self.kb.S.search.open) self.kb.S.search.open = false;
          else if (self.kb.S.newPanel.open) self.kb.S.newPanel.open = false;
          else if (self.kb.S.taskEditor.open) self.kb.S.taskEditor = { open: false, id: null, date: null, draft: null };
        }
      });
      this.kb.boot();
    }
  });

  var comps = window.__KB_COMPONENTS__ || {};
  Object.keys(comps).forEach(function (name) { app.component(name, comps[name]); });
  app.mount('#app');
})();