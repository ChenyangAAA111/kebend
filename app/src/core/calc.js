/* 业务计算：加权均分、绩点、进度。纯函数，可被 Node 直接测试 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KbCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  var DEFAULT_GPA = [
    { min: 90, gp: 4.0 }, { min: 85, gp: 3.7 }, { min: 82, gp: 3.3 },
    { min: 78, gp: 3.0 }, { min: 75, gp: 2.7 }, { min: 72, gp: 2.3 },
    { min: 68, gp: 2.0 }, { min: 64, gp: 1.5 }, { min: 60, gp: 1.0 },
    { min: 0, gp: 0 }
  ];

  function num(x) {
    var v = typeof x === 'number' ? x : parseFloat(x);
    return isFinite(v) ? v : NaN;
  }

  function round(v, n) {
    var p = Math.pow(10, n === undefined ? 2 : n);
    return Math.round((v + Number.EPSILON) * p) / p;
  }

  /** 加权得分率与百分制均分；无用数据返回 {rate:null, avg:null} */
  function weightedAverage(grades) {
    var sw = 0, sr = 0, valid = 0;
    (grades || []).forEach(function (g) {
      var full = num(g.fullScore), score = num(g.score), w = num(g.weight);
      if (!(full > 0) || !isFinite(score) || !(w > 0)) return;
      sw += w;
      sr += (score / full) * w;
      valid++;
    });
    if (!valid || sw === 0) return { rate: null, avg: null, count: 0 };
    var rate = sr / sw;
    return { rate: round(rate, 4), avg: round(rate * 100, 2), count: valid };
  }

  function gradePoint(avg, scheme) {
    if (avg === null || avg === undefined || !isFinite(avg)) return null;
    var list = (scheme && scheme.length ? scheme : DEFAULT_GPA).slice().sort(function (a, b) { return b.min - a.min; });
    for (var i = 0; i < list.length; i++) {
      if (avg >= list[i].min) return list[i].gp;
    }
    return 0;
  }

  /** 学科绩点：由该学科所有成绩的加权均分换算 */
  function subjectGPA(grades, scheme) {
    var w = weightedAverage(grades);
    if (w.avg === null) return null;
    return gradePoint(w.avg, scheme);
  }

  /** 学期绩点：各学科绩点按学分加权 */
  function termGPA(subjects, gradesBySubject, scheme) {
    var sw = 0, sp = 0;
    (subjects || []).forEach(function (s) {
      var gp = subjectGPA((gradesBySubject && gradesBySubject[s.id]) || [], scheme);
      var credit = num(s.credits);
      if (gp === null || !(credit > 0)) return;
      sw += credit; sp += gp * credit;
    });
    if (!sw) return null;
    return sp / sw;
  }

  /** 章节进度：pct 为 null 表示尚未设置章节 */
  function progress(chapters) {
    var total = (chapters || []).length;
    var done = (chapters || []).filter(function (c) { return c.done; }).length;
    return { done: done, total: total, pct: total ? Math.round((done / total) * 100) : null };
  }

  function counts(data) {
    return {
      subjects: (data.subjects || []).length,
      tasks: (data.tasks || []).length,
      homework: (data.homework || []).length,
      grades: (data.grades || []).length,
      subjectNotes: (data.subjectNotes || []).length,
      chapters: (data.chapters || []).length,
      memos: (data.memos || []).length,
      issues: (data.issues || []).length
    };
  }

  return {
    DEFAULT_GPA: DEFAULT_GPA,
    weightedAverage: weightedAverage,
    gradePoint: gradePoint,
    subjectGPA: subjectGPA,
    termGPA: termGPA,
    progress: progress,
    counts: counts
  };
});