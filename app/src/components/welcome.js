/* 启动通知：每次打开程序弹出一次，可关闭，可勾选「今日之内不再弹出」 */
(function () {
  var KB = window.KB;
  var D = window.KbDate;

  var MEMBERS = [
    { name: '蒋晨阳', no: '2025050185', role: 'ai调试与开发' },
    { name: '艾正宇', no: '2025050186', role: 'UI设计' },
    { name: '张艺缤', no: '2025050188', role: '测试与文档' },
    { name: '熊森皓', no: '2025050189', role: '资料整理' }
  ];

  var WelcomeNote = {
    data: function () {
      return {
        kb: KB,
        members: MEMBERS,
        mute: false,
        today: D.todayStr()
      };
    },
    mounted: function () {
      var self = this;
      this.onKey = function (e) {
        if (e.key === 'Escape') { e.preventDefault(); self.close(); }
      };
      window.addEventListener('keydown', this.onKey);
      if (this.$refs.start) this.$refs.start.focus();
    },
    beforeUnmount: function () {
      window.removeEventListener('keydown', this.onKey);
    },
    methods: {
      close: function () {
        this.kb.closeWelcome(this.mute);
      }
    },
    template: `
      <div class="mask welcome-mask" @click.self="close">
        <div class="modal welcome-modal" role="dialog" aria-modal="true" aria-labelledby="wnTitle">
          <button class="wn-x" @click="close" aria-label="关闭" title="关闭">×</button>
          <div class="wn-head">
            <div class="wn-eyebrow">课程作业 · {{ today }}</div>
            <h2 class="wn-title" id="wnTitle">欢迎使用「课业本」</h2>
          </div>
          <div class="wn-body">
            <div class="wn-sec-h">项目与小组信息</div>
            <dl class="wn-meta">
              <div><dt>应用名称</dt><dd>课业本</dd></div>
              <div><dt>课程</dt><dd>人工智能通识</dd></div>
              <div><dt>班级</dt><dd>电自255</dd></div>
              <div><dt>学校</dt><dd>贵州理工学院</dd></div>
              <div><dt>学院</dt><dd>人工智能与电气工程学院</dd></div>
              <div><dt>当前版本</dt><dd>V1.0（课程作业版）</dd></div>
            </dl>
            <div class="wn-team">
              <div class="wn-team-h">开发小组成员</div>
              <ul class="wn-list">
                <li v-for="m in members" :key="m.no">
                  <b>{{ m.name }}</b>
                  <span class="wn-no">{{ m.no }}</span>
                  <span class="wn-role">{{ m.role }}</span>
                </li>
              </ul>
            </div>
          </div>
          <div class="wn-foot">
            <label class="wn-mute">
              <input type="checkbox" v-model="mute">
              <span>今日之内不再弹出</span>
            </label>
            <button ref="start" class="btn btn-primary" @click="close">开始使用</button>
          </div>
        </div>
      </div>`
  };

  KbComponent('welcome-note', WelcomeNote);
})();