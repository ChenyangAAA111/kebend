/* 数据与设置 */
(function () {
  var KB = window.KB;

  var SettingsView = {
    data: function () {
      return {
        kb: KB,
        info: { dataDir: '', dataFile: '', appVersion: '', electron: '', node: '' },
        dangerWord: '',
        showDanger: false,
        picking: false
      };
    },
    computed: {
      S: function () { return this.kb.S.data.settings; },
      counts: function () {
        return {
          subjects: this.kb.S.data.subjects.length,
          tasks: this.kb.S.data.tasks.length,
          homework: this.kb.S.data.homework.length,
          grades: this.kb.S.data.grades.length,
          memos: this.kb.S.data.memos.length,
          notes: this.kb.S.data.subjectNotes.length,          issues: (this.kb.S.data.issues || []).length        };
      },
      lastSaved: function () {
        var t = this.kb.S.lastSavedAt;
        if (!t) return '—';
        var d = new Date(t);
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
      }
    },
    mounted: function () {
      var self = this;
      if (window.kb && window.kb.getInfo) {
        window.kb.getInfo().then(function (i) { self.info = i || self.info; }).catch(function () {});
      }
    },
    methods: {
      set: function (k, v) { this.kb.setSetting(k, v); },
      theme: function (v) { this.kb.setTheme(v); },
      saveNow: async function () {
        var r = await this.kb.saveNow();
        this.kb.toast(r ? '已保存到本地文件' : '保存失败，请查看数据目录权限', r ? 'ok' : 'error');
      },
      backup: async function () {
        var r = await this.kb.backupNow();
        var ok = r && r.ok;
        this.kb.toast(ok ? '已备份：' + ((r.path || '').split(/[\\/]/).pop() || '完成') : '备份失败', ok ? 'ok' : 'error');
      },
      openFolder: function () { this.kb.openFolder(); },
      exportFile: async function () {
        var r = await this.kb.exportBackup();
        if (r && r.ok) this.kb.toast('已导出：' + r.path, 'ok', 3200);
        else if (r && r.canceled) { /* 用户取消 */ }
        else this.kb.toast('导出失败', 'error');
      },
      importFile: async function () {
        this.picking = true;
        var r = await this.kb.importBackup();
        this.picking = false;
        if (r && r.ok) this.kb.toast('已恢复：' + r.path, 'ok', 3200);
        else if (r && r.canceled) { /* 用户取消 */ }
        else this.kb.toast('恢复失败：' + ((r && r.error) || '文件格式不正确'), 'error', 3600);
      },
      clearModule: async function (key, label) {
        var map = {
          tasks: '计划表中的全部事项', subjects: '全部学科及作业 / 成绩 / 笔记 / 章节',
          homework: '全部作业', grades: '全部成绩', memos: '全部备忘录', notes: '全部学科笔记', issues: '全部修改日志'
        };
        var ok = await this.kb.confirm({ title: '清空' + label, text: map[key] + '将被清空，且会先自动备份一次。', okText: '清空', danger: true });
        if (!ok) return;
        this.kb.clearModule(key);
        this.kb.toast('已清空' + label, 'ok');
      },
      clearAll: async function () {
        if (this.dangerWord.trim() !== '清空') {
          this.kb.toast('请输入「清空」两个字再确认', 'error');
          return;
        }
        var ok = await this.kb.confirm({ title: '清空全部数据', text: '所有学科、事项、作业、成绩、备忘录都会被删除，并先自动备份一次。', okText: '确认清空', danger: true });
        if (!ok) return;
        this.kb.clearAll();
        this.dangerWord = '';
        this.showDanger = false;
        this.kb.toast('已清空全部数据', 'ok');
      }
    },
    template: `
    <div>
      <div class="page-head">
        <div>
          <h2 class="page-title">数据与设置</h2>
          <div class="page-sub">外观偏好与本地数据管理</div>
        </div>
      </div>

      <div class="set-group">
        <div class="set-head"><h3>外观</h3><span class="small muted">纸张质感，墨绿主色</span></div>
        <div class="setrow">
          <div class="lab"><div class="t">主题</div><div class="d">深色模式下主色会自动提亮</div></div>
          <div class="seg">
            <button :aria-pressed="S.theme==='system'" @click="theme('system')">跟随系统</button>
            <button :aria-pressed="S.theme==='light'" @click="theme('light')">浅色</button>
            <button :aria-pressed="S.theme==='dark'" @click="theme('dark')">深色</button>
          </div>
        </div>
      </div>

      <div class="set-group">
        <div class="set-head"><h3>偏好</h3></div>
        <div class="setrow">
          <div class="lab"><div class="t">一周从哪天开始</div><div class="d">影响计划表月视图与首页本周条</div></div>
          <div class="seg">
            <button :aria-pressed="S.weekStart===1" @click="set('weekStart', 1)">周一</button>
            <button :aria-pressed="S.weekStart===0" @click="set('weekStart', 0)">周日</button>
          </div>
        </div>
        <div class="setrow">
          <div class="lab"><div class="t">时间格式</div><div class="d">24 小时制或 12 小时制</div></div>
          <div class="seg">
            <button :aria-pressed="S.timeFormat==='24'" @click="set('timeFormat','24')">24 小时</button>
            <button :aria-pressed="S.timeFormat==='12'" @click="set('timeFormat','12')">12 小时</button>
          </div>
        </div>
        <div class="setrow">
          <div class="lab"><div class="t">首页显示本周条</div><div class="d">关闭后首页只留今天与学科</div></div>
          <button class="switch" :aria-checked="S.showWeekStrip !== false" @click="set('showWeekStrip', S.showWeekStrip === false)"><i></i></button>
        </div>
      </div>

      <div class="set-group">
        <div class="set-head">
          <h3>本地数据</h3>
          <span class="small muted">最近保存 {{ lastSaved }}</span>
        </div>
        <div class="setrow col">
          <div class="lab"><div class="t">数据文件</div><div class="d mono" style="word-break:break-all">{{ info.dataFile || '（读取中）' }}</div></div>
        </div>
        <div class="setrow">
          <div class="lab"><div class="t">当前记录</div>
            <div class="d">{{ counts.subjects }} 门学科 · {{ counts.tasks }} 条事项 · {{ counts.homework }} 条作业 · {{ counts.grades }} 条成绩 · {{ counts.memos }} 条备忘 · {{ counts.notes }} 条笔记 · {{ counts.issues }} 条日志</div>
          </div>
          <div class="row gap-2">
            <button class="btn btn-sm" @click="saveNow">立即保存</button>
            <button class="btn btn-sm" @click="openFolder">打开数据文件夹</button>
          </div>
        </div>
        <div class="setrow">
          <div class="lab"><div class="t">备份</div><div class="d">每天首次启动自动备份一份，本地保留最近 10 份</div></div>
          <div class="row gap-2">
            <button class="btn btn-sm" @click="backup">立即备份</button>
            <button class="btn btn-sm" @click="exportFile">导出到…</button>
            <button class="btn btn-sm" :disabled="picking" @click="importFile">{{ picking ? '选择中…' : '从文件恢复…' }}</button>
          </div>
        </div>
        <div class="setrow">
          <div class="lab"><div class="t">保存方式</div><div class="d">改动后 0.3 秒自动写入临时文件再原子替换；手动保存随时可用；关闭窗口前会再写一次</div></div>
          <span class="small muted">{{ kb.S.saveState === 'saving' ? '保存中…' : (kb.S.saveState === 'error' ? '保存失败' : '已保存') }}</span>
        </div>
      </div>

      <div class="set-group">
        <div class="set-head"><h3 style="color:var(--danger)">危险操作</h3><span class="small muted">都会先自动备份</span></div>
        <div class="setrow">
          <div class="lab"><div class="t">按模块清空</div><div class="d">只清一部分，其他数据保留</div></div>
          <div class="row gap-2" style="flex-wrap:wrap;justify-content:flex-end">
            <button class="btn btn-sm" @click="clearModule('tasks','事项')">清空事项</button>
            <button class="btn btn-sm" @click="clearModule('homework','作业')">清空作业</button>
            <button class="btn btn-sm" @click="clearModule('grades','成绩')">清空成绩</button>
            <button class="btn btn-sm" @click="clearModule('notes','笔记')">清空笔记</button>
            <button class="btn btn-sm" @click="clearModule('memos','备忘录')">清空备忘</button>
            <button class="btn btn-sm" @click="clearModule('subjects','学科')">清空学科</button>
            <button class="btn btn-sm" @click="clearModule('issues','日志')">清空日志</button>
          </div>
        </div>
        <div class="setrow col">
          <div class="row-between" style="width:100%">
            <div class="lab"><div class="t">清空全部数据</div><div class="d">回到首次使用的样子，需要输入「清空」确认</div></div>
            <button class="btn btn-sm btn-danger" @click="showDanger = !showDanger">{{ showDanger ? '收起' : '清空全部' }}</button>
          </div>
          <div v-if="showDanger" class="row gap-2" style="width:100%;margin-top:10px">
            <input class="input" v-model="dangerWord" placeholder="输入 清空" style="max-width:180px">
            <button class="btn btn-sm btn-danger" :disabled="dangerWord.trim() !== '清空'" @click="clearAll">确认清空全部</button>
          </div>
        </div>
      </div>

      <div class="set-group">
        <div class="set-head"><h3>关于</h3></div>
        <div class="setrow">
          <div class="lab"><div class="t">课业本 {{ info.appVersion || '1.0.0' }}</div>
            <div class="d">单机学习管理程序 · 不联网、不登录、数据只在本机</div>
          </div>
          <span class="small muted">Electron {{ info.electron || '—' }} · Node {{ info.node || '—' }}</span>
        </div>
        <div class="setrow col">
          <div class="lab"><div class="t">快捷键</div>
            <div class="d">Ctrl+1 首页 · Ctrl+2 计划表 · Ctrl+3 学习 · Ctrl+4 备忘录 · Ctrl+5 修改日志 · Ctrl+6 设置 · Ctrl+N 新建事项 · Ctrl+K 搜索 · Ctrl+S 保存 · Esc 关闭弹层</div>
          </div>
        </div>
      </div>
    </div>`
  };

  KbComponent('settings-view', SettingsView);
})();