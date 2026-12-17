/* auth-modal.js —— 进入模块后弹一次的登录/注册弹窗（桌面 + 手机）
 * - 首屏不弹；桌面监听 hero-deck.js 的 yanbian:panel-open，手机监听 .view.is-active 变化；
 *   两者都在进入模块后约 400ms 检查登录状态
 * - 本会话只弹一次；关闭 / 稍后再说写入 sessionStorage 跳过标记；退出登录会清除标记
 * - 不产生第二套登录状态：会话检查与提交都走 /api/auth/*，成功后交给 cloud.js 的 applyUser
 * - 不调用 pull/pushNow，不自动覆盖本地学习数据，云端同步仍为手动
 */
(function () {
  'use strict';

  // 桌面端由 hero-deck.js 派发面板事件；手机端没有该脚本，改观察视图切换。
  var DESKTOP = !!(window.matchMedia && window.matchMedia('(min-width:721px)').matches);

  var SKIP = 'yansbian_auth_skip';
  var DELAY = 400;
  var API = String(window.YANBIAN_API_BASE || '').trim().replace(/\/+$/, '');
  if (!API && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) API = 'http://127.0.0.1:3001';

  var shown = false, open = false, timer = 0, lastFocus = null, busy = false;
  var mode = 'login', dom = null;

  function skip(on) {
    try { if (on) sessionStorage.setItem(SKIP, '1'); else sessionStorage.removeItem(SKIP); } catch (e) {}
  }
  function skipped() {
    try { return sessionStorage.getItem(SKIP) === '1'; } catch (e) { return false; }
  }
  function cloud() { return window.YANBIAN_CLOUD || null; }

  function html() {
    var box = document.createElement('div');
    box.className = 'ybam';
    box.id = 'ybAuthModal';
    box.hidden = true;
    box.innerHTML = [
      '<div class="ybam__mask" data-ybam-close></div>',
      '<div class="ybam__card" role="dialog" aria-modal="true" aria-labelledby="ybamTitle">',
      '  <button class="ybam__close" type="button" data-ybam-close aria-label="关闭">×</button>',
      '  <p class="ybam__eyebrow">YANBIAN · 云端同步</p>',
      '  <h2 id="ybamTitle">登录后启用云端与 AI</h2>',
      '  <p class="ybam__note">本机学习数据不会自动上传或覆盖；同步仍由你手动触发。</p>',
      '  <div class="ybam__tabs" role="tablist" aria-label="登录方式">',
      '    <button class="ybam__tab is-on" type="button" role="tab" aria-selected="true" data-ybam-mode="login">登录</button>',
      '    <button class="ybam__tab" type="button" role="tab" aria-selected="false" data-ybam-mode="register">注册</button>',
      '  </div>',
      '  <form class="ybam__form" id="ybamForm" autocomplete="off" novalidate>',
      '    <label class="ybam__label" for="ybamUser">用户名</label>',
      '    <input class="ybam__input" id="ybamUser" name="username" type="text" placeholder="3-64 位" autocapitalize="off" spellcheck="false" autocomplete="username">',
      '    <label class="ybam__label" for="ybamPass">密码</label>',
      '    <input class="ybam__input" id="ybamPass" name="password" type="password" placeholder="至少 8 位" autocomplete="current-password">',
      '    <div class="ybam__error" id="ybamError" role="alert"></div>',
      '    <button class="ybam__submit" id="ybamSubmit" type="submit">登录</button>',
      '  </form>',
      '  <button class="ybam__later" type="button" data-ybam-close>稍后再说</button>',
      '</div>'
    ].join('');
    return box;
  }

  function ui() {
    if (!dom) return null;
    return {
      card: dom.querySelector('.ybam__card'),
      form: dom.querySelector('#ybamForm'),
      user: dom.querySelector('#ybamUser'),
      pass: dom.querySelector('#ybamPass'),
      error: dom.querySelector('#ybamError'),
      submit: dom.querySelector('#ybamSubmit'),
      tabs: dom.querySelectorAll('[data-ybam-mode]')
    };
  }
  function setError(text) { var u = ui(); if (u) u.error.textContent = text || ''; }
  function setBusy(on) {
    var u = ui(); if (!u) return;
    busy = !!on;
    u.submit.disabled = busy;
    u.submit.textContent = busy ? (mode === 'register' ? '正在注册…' : '正在登录…') : (mode === 'register' ? '注册并登录' : '登录');
  }
  function setMode(next) {
    var u = ui(); if (!u) return;
    mode = next === 'register' ? 'register' : 'login';
    Array.prototype.forEach.call(u.tabs, function (t) {
      var on = t.getAttribute('data-ybam-mode') === mode;
      t.classList.toggle('is-on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    u.pass.setAttribute('autocomplete', mode === 'register' ? 'new-password' : 'current-password');
    setBusy(false);
    setError('');
  }

  function focusables() {
    var u = ui(); if (!u) return [];
    return Array.prototype.filter.call(
      u.card.querySelectorAll('button, input, [tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && n.offsetParent !== null; }
    );
  }
  function trap(e) {
    if (e.key !== 'Tab' || !open) return;
    var list = focusables();
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function show() {
    if (open || !dom) return;
    shown = true;
    open = true;
    lastFocus = document.activeElement;
    setMode('login');
    dom.hidden = false;
    dom.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(function () {
      dom.classList.add('is-open');
      var u = ui(); if (u && u.user) u.user.focus({ preventScroll: true });
    });
  }
  function hide(afterLogin) {
    if (!open || !dom) return;
    open = false;
    dom.classList.remove('is-open');
    dom.setAttribute('aria-hidden', 'true');
    dom.hidden = true;
    if (!afterLogin) skip(true);
    if (lastFocus && document.contains(lastFocus)) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    lastFocus = null;
  }

  /* 面板打开 400ms 后确认服务端会话；网络异常/非 401 错误一律不弹，避免打扰 */
  function inspect() {
    if (open || shown || skipped() || !API) return;
    var c = cloud();
    if (c && c.getState && c.getState().user) { shown = true; return; }
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, 6000);
    fetch(API + '/api/auth/me', { credentials: 'include', signal: ctrl.signal })
      .then(function (r) {
        if (r.status === 401) { show(); return; }
        if (!r.ok) return;
        return r.json().then(function (d) {
          shown = true;
          if (c && c.applyUser) c.applyUser(d.user || null);
        });
      })
      .catch(function () { /* 后端不可达：保持本地模式，不弹 */ })
      .then(function () { clearTimeout(t); });
  }
  function onPanelOpen() {
    clearTimeout(timer);
    timer = setTimeout(inspect, DELAY);
  }

  /* 手机端「进入模块」hook：app.js 的 navigate() 会给 .view / .nav-item 切 is-active。
     用 MutationObserver 观察 class 变化，只在当前激活视图真的变化时触发，
     不改 navigate、不改 app.js，也不影响桌面端行为。 */
  var activeView = '';
  function onViewTick() {
    var v = document.querySelector('.view.is-active');
    var name = v ? (v.getAttribute('data-view') || '') : '';
    if (!name || name === activeView) return;
    activeView = name;
    if (name !== 'dashboard' && name !== 'admin') onPanelOpen();
  }
  function watchView() {
    onViewTick(); // 首屏 dashboard：只记录状态，不弹窗
    try {
      new MutationObserver(onViewTick).observe(document.documentElement,
        { attributes: true, subtree: true, attributeFilter: ['class'] });
    } catch (e) {}
  }

  /* 注册接口自带 Set-Cookie，成功后即为已登录；只更新 cloud.js 状态，不拉取/覆盖本地数据 */
  function submit(e) {
    e.preventDefault();
    if (busy || !API) return;
    var u = ui(); if (!u) return;
    var username = String(u.user.value || '').trim();
    var password = String(u.pass.value || '');
    setError('');
    if (!username || !password) { setError('请填写用户名和密码'); return; }
    if (mode === 'register' && password.length < 8) { setError('密码至少 8 位'); return; }
    setBusy(true);
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, 15000);
    fetch(API + '/api/auth/' + mode, {
      method: 'POST',
      credentials: 'include',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: username, password: password })
    }).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          throw new Error((j && j.error && (j.error.message || j.error.code)) || '操作失败，请重试');
        });
      }
      return r.json().catch(function () { return {}; });
    }).then(function (d) {
      var c = cloud();
      if (c && c.applyUser) c.applyUser(d.user || { username: username });
      u.pass.value = '';
      hide(true);
    }).catch(function (err) {
      if (err && err.name === 'AbortError') setError('连接超时，请稍后重试');
      else setError(String(err && err.message || '操作失败，请重试'));
    }).then(function () { clearTimeout(t); setBusy(false); });
  }

  function onClick(e) {
    if (!(e.target instanceof Element)) return;
    var tab = e.target.closest('[data-ybam-mode]');
    if (tab && dom && dom.contains(tab)) { e.preventDefault(); setMode(tab.getAttribute('data-ybam-mode')); return; }
    if (e.target.closest('[data-ybam-close]') && dom && dom.contains(e.target.closest('[data-ybam-close]'))) {
      e.preventDefault(); hide(false);
    }
  }
  function onKey(e) {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(false); return; }
    trap(e);
  }
  function onAuthChange(e) {
    // 数据管理弹窗退出登录后，下一次进入模块可以再次弹一次
    if (e && e.detail && e.detail.user) { shown = true; return; }
    shown = false;
    skip(false);
    activeView = ''; // 登出后允许下一次进入模块重新检查
  }

  function boot() {
    dom = html();
    document.body.appendChild(dom);
    var u = ui();
    u.form.addEventListener('submit', submit);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('yanbian:panel-open', onPanelOpen);
    window.addEventListener('yanbian:auth-change', onAuthChange);
    if (!DESKTOP) watchView();
    window.YANBIAN_AUTH_MODAL = { inspect: inspect, close: function () { hide(false); }, reset: function () { onAuthChange(); } };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
