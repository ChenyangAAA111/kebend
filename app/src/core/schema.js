/* 浏览器侧的数据结构定义（与 data-layer.js 的 emptyData 保持一致） */
(function (root) {
  function emptyData() {
    return {
      schemaVersion: 1,
      appVersion: '1.0.0',
      updatedAt: new Date().toISOString(),
      subjects: [],
      tasks: [],
      homework: [],
      grades: [],
      subjectNotes: [],
      chapters: [],
      memos: [],
      issues: [],
      settings: {
        theme: 'system',
        weekStart: 1,
        timeFormat: '24',
        showWeekStrip: true,
        gpaScheme: null,
        lastView: 'home',
        noticeMutedOn: '',
        categories: [
          { id: 'personal', name: '个人', color: '#5AA9BE' },
          { id: 'exam', name: '考试', color: '#B4463C' }
        ]
      }
    };
  }
  root.KbSchema = { emptyData: emptyData };
})(typeof self !== 'undefined' ? self : this);