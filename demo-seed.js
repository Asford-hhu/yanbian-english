/* demo-seed.js —— 演示数据已下线：永久关闭灌种子，并清掉站点同步时带过来的虚拟演示数据
 * - 正式站不再分发演示样本，首次访问从 app.js 的 DEFAULT_STATE 全 0 开始
 * - 只清除「被判定为演示」的存档，真实学习数据一律保留（yansbian_demo_off=1 之后永不灌入）
 * - 清理后重载一次让各视图重新读空状态；用 sessionStorage 标记避免重载循环
 */
(function () {
  'use strict';

  var KEY = 'yansbian_study_v1';
  var MOCK_KEY = 'yansbian_mock_exam_v1';
  var ON = 'yansbian_demo_on';
  var OFF = 'yansbian_demo_off';
  var PURGED = 'yansbian_demo_purged';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function parse(raw) { try { return JSON.parse(raw || 'null'); } catch (e) { return null; } }

  function isDemoState(s) {
    if (!s || typeof s !== 'object') return false;
    var days = Array.isArray(s.checkins) ? s.checkins : [];
    // 演示样本是 2026-11-04 ~ 2026-11-29 的连续打卡串
    if (days.length >= 20 && days.indexOf('2026-11-04') !== -1) return true;
    return false;
  }
  function isDemoMock(m) {
    if (!m || typeof m !== 'object') return false;
    var fav = Array.isArray(m.fav) ? m.fav : [];
    var done = Array.isArray(m.done) ? m.done : [];
    return fav.indexOf('CET4-2') !== -1 && done.some(function (d) {
      return d && d.id === 'CET4-2' && d.ts === 1795862087670;
    });
  }

  function removeBar() {
    document.documentElement.removeAttribute('data-demo');
    var bar = document.getElementById('demoBar');
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
  }

  try {
    var state = parse(get(KEY));
    var mock = parse(get(MOCK_KEY));
    var flagged = get(ON) === '1' || document.documentElement.getAttribute('data-demo') === '1';
    var demo = flagged || isDemoState(state) || isDemoMock(mock);

    // 永久关闭：无论是否命中演示数据，之后都不再灌种子
    set(OFF, '1');

    if (demo) {
      del(ON);
      del(KEY);
      del(MOCK_KEY);
      try { sessionStorage.removeItem('yansbian_demo_seeded'); } catch (e) {}
      removeBar();
      // 只重载一次：app.js 读不到 KEY 会用 DEFAULT_STATE 渲染全 0
      var purged = null;
      try { purged = sessionStorage.getItem(PURGED); } catch (e) {}
      if (!purged) {
        try { sessionStorage.setItem(PURGED, '1'); } catch (e) {}
        location.replace(location.href);
        return;
      }
      return;
    }
    removeBar();
  } catch (e) { /* 隐私模式下静默 */ }
})();
