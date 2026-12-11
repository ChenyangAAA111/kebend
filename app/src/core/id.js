/* 唯一标识 */
(function (root) {
  var seq = 0;
  root.KbId = {
    new: function (prefix) {
      seq = (seq + 1) % 10000;
      var t = Date.now().toString(36);
      var r = Math.random().toString(36).slice(2, 6);
      return (prefix || 'x') + '_' + t + seq.toString(36) + r;
    }
  };
})(typeof self !== 'undefined' ? self : this);