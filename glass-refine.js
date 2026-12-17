/* ===========================================================================
   glass-refine.js — 玻璃镜面光指针跟随（纸感清透 · Daylight Frost）
   只更新三模块卡片上的 --gx-mx / --gx-my / --gx-spec，不改 DOM 结构、文案、逻辑。
   事件委托 + rAF 节流；触屏、reduced-motion、reduced-transparency 下完全静态。
   =========================================================================== */
(function () {
  'use strict';

  var mqFine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)');
  var mqMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqTrans = window.matchMedia && window.matchMedia('(prefers-reduced-transparency: reduce)');

  function disabled() {
    return !mqFine || !mqFine.matches ||
      (mqMotion && mqMotion.matches) ||
      (mqTrans && mqTrans.matches);
  }

  // 严格限定：概览 .dh-card / 研习 #view-study .card / 管理面板 .adx-card
  var SEL = '.dh-card, #view-study .card, .adx .adx-card';
  var raf = 0;
  var pending = null;

  function paint() {
    raf = 0;
    if (!pending || disabled()) return;
    var el = pending.el;
    if (!el.isConnected) return;
    var r = el.getBoundingClientRect();
    var x = Math.max(0, Math.min(1, (pending.x - r.left) / r.width));
    var y = Math.max(0, Math.min(1, (pending.y - r.top) / r.height));
    el.style.setProperty('--gx-mx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--gx-my', (y * 100).toFixed(1) + '%');
    el.style.setProperty('--gx-spec', '0.30');
  }

  document.addEventListener('pointermove', function (e) {
    if (disabled()) return;
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (!el) return;
    pending = { el: el, x: e.clientX, y: e.clientY };
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: true });

  document.addEventListener('pointerout', function (e) {
    var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    el.style.setProperty('--gx-spec', '0');
  }, { passive: true });
})();
