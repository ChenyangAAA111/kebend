/* 组件注册桥：Vue 3 的全局构建没有 Vue.component，先暂存，等 app 实例创建后统一注册 */
(function () {
  var bag = {};
  window.__KB_COMPONENTS__ = bag;
  window.KbComponent = function (name, comp) {
    bag[name] = comp;
  };
})();