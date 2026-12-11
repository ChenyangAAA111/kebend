/* 日期工具：全部以 'YYYY-MM-DD' 字符串为准，内部用 UTC 计算，避开时区与夏令时 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KbDate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var DAY = 86400000;

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function toUTC(str) {
    var p = String(str).split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }
  function fromUTC(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function addDays(str, n) { return fromUTC(toUTC(str) + n * DAY); }
  function weekday(str) { return new Date(toUTC(str)).getUTCDay(); } // 0=周日
  function monthOf(str) { return parseInt(String(str).slice(5, 7), 10); }
  function yearOf(str) { return parseInt(String(str).slice(0, 4), 10); }
  function dayOf(str) { return parseInt(String(str).slice(8, 10), 10); }

  function weekStartOf(str, weekStart) {
    var off = (weekday(str) - (weekStart === 0 ? 0 : 1) + 7) % 7;
    return addDays(str, -off);
  }

  function weekDays(str, weekStart) {
    var s = weekStartOf(str, weekStart), out = [], i;
    for (i = 0; i < 7; i++) out.push(addDays(s, i));
    return out;
  }

  function monthGrid(year, month, weekStart) {
    var first = Date.UTC(year, month - 1, 1);
    var fwd = new Date(first).getUTCDay();
    var off = (fwd - (weekStart === 0 ? 0 : 1) + 7) % 7;
    var start = first - off * DAY;
    var today = todayStr(), cells = [], i, d;
    for (i = 0; i < 42; i++) {
      d = fromUTC(start + i * DAY);
      cells.push({
        date: d,
        day: dayOf(d),
        inMonth: monthOf(d) === month && yearOf(d) === year,
        isToday: d === today
      });
    }
    return cells;
  }

  var CN = ['日', '一', '二', '三', '四', '五', '六'];
  function weekdayCN(str) { return '星期' + CN[weekday(str)]; }
  function formatCN(str) { return monthOf(str) + '月' + dayOf(str) + '日 ' + weekdayCN(str); }
  function monthLabel(y, m) { return y + ' 年 ' + m + ' 月'; }

  function minutes(hhmm) {
    if (!hhmm) return null;
    var p = String(hhmm).split(':');
    return (+p[0]) * 60 + (+p[1] || 0);
  }
  function hhmm(mins) {
    var m = Math.max(0, Math.min(1439, Math.round(mins)));
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function addMinutes(hhmmStr, delta) { return hhmm(minutes(hhmmStr) + delta); }

  function timeLabel(start, end, fmt) {
    if (!start) return '全天';
    function f(s) {
      if (fmt == 12) {
        var h = parseInt(s.slice(0, 2), 10), m = s.slice(3);
        var ap = h >= 12 ? '下午' : '上午';
        var hh = h % 12; if (hh === 0) hh = 12;
        return ap + hh + ':' + m;
      }
      return s;
    }
    return end ? f(start) + '–' + f(end) : f(start);
  }

  function diffDays(a, b) { return Math.round((toUTC(a) - toUTC(b)) / DAY); }

  // 本地时间戳 'YYYY-MM-DD HH:mm'
  function nowStamp(d) {
    var x = d || new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate()) + ' ' + pad2(x.getHours()) + ':' + pad2(x.getMinutes());
  }

  return {
    pad2: pad2, toUTC: toUTC, fromUTC: fromUTC, todayStr: todayStr,
    addDays: addDays, weekday: weekday, weekdayCN: weekdayCN,
    weekStartOf: weekStartOf, weekDays: weekDays, monthGrid: monthGrid,
    formatCN: formatCN, monthLabel: monthLabel, minutes: minutes, hhmm: hhmm,
    addMinutes: addMinutes, timeLabel: timeLabel, diffDays: diffDays,
    monthOf: monthOf, yearOf: yearOf, dayOf: dayOf, CN: CN, nowStamp: nowStamp
  };
});