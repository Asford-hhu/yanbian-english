/* 砚边 · 大体积数据包按需加载
 * 背景：首屏固定注入约 8.7MB 脚本，其中模考 3.5MB、阅读/听说扩展、关键句等
 * 只在对应模块用到。全部在首帧解析会让低性能设备产生 0.5–1s 长任务，
 * 点击/拖拽输入全部排队。这里改为打开模块时再加载；
 * 各数据包自带“到达后合并 + 补绘”逻辑（refresh），无需修改渲染代码。 */
(function () {
  'use strict';
  var V = '?v=20261201c';
  var BASE = '';
  var MAP = {
    // 模考：数据与渲染器必须同批到达；到达前阻塞渲染，避免旧渲染器先画出空壳
    mock: { block: true, files: ['mock-exam-data.js', 'mock-exam-view.js'] },
    // 阅读：扩展包到达后再渲染；面板路径由 hero-deck 的重试循环补绘
    reading: { block: true, files: ['reading-extra.js', 'reading-keypoints.js', 'keypoints-data.js'] },
    // 听说：扩展包到达后再渲染；面板路径由 hero-deck 的重试循环补绘
    listening: { block: true, files: ['listening-extra.js', 'listening-extra2.js', 'listen-audio.js', 'keypoints-data.js'] },
    // 词汇：3.2MB 词库是启动长任务的最大来源；首页图谱会等待数据，启动后空闲预取
    vocab: { block: true, files: ['vocab-cet.js', 'vocab-data.js'] },
    // 外刊：约 630KB 语料 + 渲染器同批到达；数据必须先执行、视图后才能捕获语料
    news: { block: true, files: ['news-data.js', 'news-view.js'] }
  };
  var state = {}, done = {}, pending = {};

  function loadOne(src) {
    if (done[src]) return Promise.resolve();
    if (pending[src]) return pending[src];
    pending[src] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = BASE + src + V;
      s.async = false;
      s.onload = function () { done[src] = 1; resolve(); };
      s.onerror = function () { delete pending[src]; reject(new Error('lazy load failed: ' + src)); };
      document.head.appendChild(s);
    });
    return pending[src];
  }

  function load(view, quiet) {
    if (state[view]) return state[view];
    var files = MAP[view].files;
    // 同批并行下载；async=false 让浏览器按插入顺序执行，兼具并行与依赖顺序。
    var batch = files.map(function (f) { return loadOne(f); });
    state[view] = Promise.all(batch).then(function () {
      return new Promise(function (r) { setTimeout(r, 0); });
    }).then(function () {
      done[view] = 1;
      if (view === 'vocab') window.__ybVocabPrimed = 1;
      var Y = window.__YANBIAN__;
      try { if (typeof window.__ybOnData === 'function') window.__ybOnData(view); } catch (e) {}
      var cur = '';
      try { cur = Y && typeof Y.currentView === 'function' ? Y.currentView() : ''; } catch (e) {}
      if (!quiet || cur === view) {
        try { if (Y && Y.refresh) Y.refresh(); } catch (e) {}
      }
    }).catch(function (err) {
      state[view] = null;
      try { console.warn('[yanbian] lazy data:', err && err.message); } catch (e) {}
    });
    return state[view];
  }

  /* 词库是首页 3D 图谱的数据源，但图谱自带等待轮询；
     启动后趁空闲预取，把 3.2MB 的解析避开首秒交互窗口。
     窄屏没有图谱，只在打开词汇模块时才加载。 */
  function prefetchVocab() {
    var wide = !window.matchMedia || window.matchMedia('(min-width:1080px)').matches;
    if (!wide) return;
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (c && (c.saveData || /^(slow-2g|2g)$/.test(c.effectiveType || ''))) return;
    var go = function () { load('vocab', true); };
    if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 });
    else setTimeout(go, 2500);
  }
  function scheduleVocabPrefetch() {
    // 等页面 load 后再伺机预取，避免与首屏脚本/用户首次点击抢带宽。
    if (document.readyState === 'complete') prefetchVocab();
    else window.addEventListener('load', prefetchVocab, { once: true });
  }
  scheduleVocabPrefetch();

  /* 外刊语料约 630KB，原本是首屏 defer 脚本的一部分，会一直占着 DOMContentLoaded/load。
     现在移至模块按需加载：用户点“外刊速览”时由 __ybLazy 阻塞加载；空闲时预取一次，
     让概览的外刊卡也无需等待。网络受限/省流量时不做空闲预取。 */
  function prefetchNews() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (c && (c.saveData || /^(slow-2g|2g)$/.test(c.effectiveType || ''))) return;
    var go = function () {
      if (go.done) return;
      go.done = true;
      var Y = window.__YANBIAN__;
      var cur = '';
      try { cur = Y && typeof Y.currentView === 'function' ? Y.currentView() : ''; } catch (e) {}
      // 在概览时让 loader 完成后重绘外刊卡；其他视图静默预取，避免打断当前操作。
      load('news', cur !== 'dashboard');
    };
    if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 });
    // 某些浏览器会暂停空闲回调（后台标签页、节能模式）；用定时器兜底，外刊就不会一直停在占位。
    setTimeout(go, 1800);
  }
  function scheduleNewsPrefetch() {
    if (document.readyState === 'complete') prefetchNews();
    else window.addEventListener('load', prefetchNews, { once: true });
  }
  scheduleNewsPrefetch();

  /* 返回 true 表示本次先不渲染（等数据到达后由 refresh 补绘） */
  window.__ybLazy = function (view) {
    var m = MAP[view];
    if (!m) return false;
    if (done[view]) return false;
    load(view);
    return !!m.block;
  };
})();
