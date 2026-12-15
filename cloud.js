/* cloud.js —— 可选云端同步（只增强数据管理弹窗，不改站内布局）
 * - 未配置 YANBIAN_API_BASE 时完全不发请求，站点保持本机模式
 * - 登录后拉取云端状态；本机有真实记录而云端为空时自动上传
 * - 所有本地保存自动防抖同步（带 baseVersion，409 冲突时载入云端最新值）
 */
(function () {
  'use strict';

  var KEY = 'yansbian_study_v1';
  var API = String(window.YANBIAN_API_BASE || '').trim().replace(/\/+$/, '');
  if (!API && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) API = 'http://127.0.0.1:3001';

  var state = {
    user: null,
    version: 0,
    applying: false,
    timer: null,
    inFlight: false,
    pending: false,
    lastSync: 0,
    apiReady: !!API
  };
  var ui = null;

  function api() { return window.__YANBIAN__ || null; }
  function isDemo() {
    try { return localStorage.getItem('yansbian_demo_on') === '1' && localStorage.getItem('yansbian_demo_off') !== '1'; }
    catch (e) { return false; }
  }
  function hasData(s) {
    if (!s || typeof s !== 'object') return false;
    if ((s.checkins || []).length) return true;
    if ((s.vocabSaved || []).length) return true;
    if ((s.mistakes || []).length) return true;
    if (s.vocabMarked && Object.keys(s.vocabMarked).length) return true;
    if (s.vocabDaily && Object.keys(s.vocabDaily).length) return true;
    if (s.practice) {
      for (var sec in s.practice) {
        if (s.practice[sec] && Object.keys(s.practice[sec]).length) return true;
      }
    }
    return false;
  }
  function request(path, opts) {
    opts = opts || {};
    var headers = opts.headers || {};
    if (opts.body && !headers['content-type']) headers['content-type'] = 'application/json';
    return fetch(API + path, Object.assign({ credentials: 'include', headers: headers }, opts));
  }
  function errorText(res, fallback) {
    return res.json().then(function (j) {
      return (j && j.error && (j.error.message || j.error.code)) || fallback;
    }).catch(function () { return fallback; });
  }
  function setStatus(text) {
    if (ui && ui.status) ui.status.textContent = text;
  }
  function setError(text) {
    if (ui && ui.error) ui.error.textContent = text || '';
  }
  // 唯一的登录状态出口：任何登录/登出/会话过期都从这里广播，供登录弹窗等 UI 同步。
  // 不在别处另存一份 user，避免出现两套登录状态。
  function emitAuth() {
    try { window.dispatchEvent(new CustomEvent('yanbian:auth-change', { detail: { user: state.user } })); } catch (e) {}
  }
  function applyUser(user) {
    state.user = user || null;
    showSigned();
    if (state.user) setStatus('已登录 · 同步仍为手动');
    emitAuth();
  }
  function showSigned() {
    if (!ui) return;
    var signed = !!state.user;
    if (ui.form) ui.form.hidden = !state.apiReady || signed;
    if (ui.signed) ui.signed.hidden = !signed;
    if (ui.who) ui.who.textContent = state.user ? state.user.username : '未登录';
    if (!state.apiReady) {
      if (ui.hint) ui.hint.textContent = '云端地址未配置：当前只保存在本机，所有功能照常使用。';
      setStatus('本机模式');
    } else if (signed) {
      if (ui.hint) ui.hint.textContent = '已登录：本机保存会自动同步到云端。演示数据不会上传。';
    } else {
      if (ui.hint) ui.hint.textContent = '登录后可跨设备同步；不登录也能继续只用本机记录。';
    }
  }
  function clock(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function leaveDemo() {
    try {
      localStorage.setItem('yansbian_demo_off', '1');
      localStorage.removeItem('yansbian_demo_on');
    } catch (e) {}
    document.documentElement.removeAttribute('data-demo');
    var bar = document.getElementById('demoBar');
    if (bar) bar.remove();
  }

  function hydrate(fresh) {
    var yb = api();
    if (!yb || !fresh || typeof fresh !== 'object') return;
    var target = yb.getS();
    var copy = JSON.parse(JSON.stringify(fresh));
    state.applying = true;
    try {
      Object.keys(target).forEach(function (k) { if (!(k in copy)) delete target[k]; });
      Object.keys(copy).forEach(function (k) { target[k] = copy[k]; });
      try { localStorage.setItem(KEY, JSON.stringify(target)); } catch (e) {}
      if (isDemo()) leaveDemo();
      if (yb.applyTheme) yb.applyTheme();
      if (yb.updateChrome) yb.updateChrome();
      if (yb.refresh) yb.refresh();
    } finally {
      state.applying = false;
    }
  }

  function schedulePush() {
    if (state.applying || !state.user) return;
    state.pending = true;
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(function () { pushNow(); }, 1200);
  }

  function pushNow() {
    if (!state.user) return Promise.resolve();
    if (isDemo()) { setStatus('演示数据 · 不上传'); return Promise.resolve(); }
    if (state.inFlight) { state.pending = true; return Promise.resolve(); }
    if (!api()) return Promise.resolve();
    state.inFlight = true;
    var snapshot = JSON.parse(JSON.stringify(api().getS()));
    return request('/api/state', {
      method: 'PUT',
      body: JSON.stringify({ baseVersion: state.version, state: snapshot })
    }).then(function (res) {
      if (res.status === 401) {
        applyUser(null);
        setStatus('登录已过期');
        return null;
      }
      if (res.status === 409) {
        return res.json().then(function (d) {
          state.version = Number(d.version) || 0;
          hydrate(d.state);
          setStatus('已合并云端更新');
          return null;
        });
      }
      if (!res.ok) return errorText(res, '保存失败').then(function (msg) { throw new Error(msg); });
      return res.json().then(function (d) {
        state.version = Number(d.version) || state.version;
        state.lastSync = Date.now();
        setStatus('已同步 · ' + clock(state.lastSync));
      });
    }).catch(function (err) {
      setStatus('离线 · 仅本机保存');
      try { console.warn('[cloud] push failed', String(err && err.message || err)); } catch (e) {}
    }).then(function () {
      state.inFlight = false;
      if (state.pending) {
        state.pending = false;
        schedulePush();
      }
    });
  }

  function pull() {
    return request('/api/state').then(function (res) {
      if (res.status === 401) { applyUser(null); setStatus('未登录'); return null; }
      if (!res.ok) return errorText(res, '读取失败').then(function (msg) { throw new Error(msg); });
      return res.json().then(function (d) {
        state.version = Number(d.version) || 0;
        var cloud = d.state || {};
        var local = api().getS();
        if (!hasData(cloud)) {
          if (hasData(local) && !isDemo()) return pushNow();
          setStatus(isDemo() ? '演示数据 · 不上传' : '云端暂无记录');
          return null;
        }
        hydrate(cloud);
        state.lastSync = Date.now();
        setStatus('已同步 · ' + clock(state.lastSync));
        return null;
      });
    }).catch(function (err) {
      setStatus('无法连接云端 · 仅本机');
      try { console.warn('[cloud] pull failed', String(err && err.message || err)); } catch (e) {}
    });
  }

  function check() {
    if (!state.apiReady) { showSigned(); return; }
    request('/api/auth/me').then(function (res) {
      if (res.status === 401) { applyUser(null); setStatus('未登录'); return null; }
      if (!res.ok) throw new Error('me');
      return res.json().then(function (d) {
        applyUser(d.user || null);
        if (state.user) return pull();
        return null;
      });
    }).catch(function () {
      setStatus('后端未连接 · 仅本机');
      showSigned();
    });
  }

  function submitAuth(mode) {
    if (!ui) return;
    setError('');
    var username = String(ui.user.value || '').trim();
    var password = String(ui.pass.value || '');
    if (!username || !password) { setError('请填写用户名和密码'); return; }
    if (mode === 'register' && password.length < 8) { setError('密码至少 8 位'); return; }
    ui.login.disabled = true; ui.register.disabled = true;
    request('/api/auth/' + mode, {
      method: 'POST',
      body: JSON.stringify({ username: username, password: password })
    }).then(function (res) {
      if (!res.ok) return errorText(res, '操作失败').then(function (msg) { throw new Error(msg); });
      return res.json().then(function (d) {
        applyUser(d.user || { username: username });
        ui.pass.value = '';
        return pull();
      });
    }).catch(function (err) { setError(String(err && err.message || '操作失败')); })
      .then(function () { ui.login.disabled = false; ui.register.disabled = false; });
  }

  function logout() {
    if (!state.user) return;
    request('/api/auth/logout', { method: 'POST' }).catch(function () {}).then(function () {
      state.version = 0; state.pending = false;
      applyUser(null);
      setStatus('已退出 · 仅本机');
    });
  }

  function injectPanel() {
    var modal = document.getElementById('dataModal');
    if (!modal || document.getElementById('cloudPanel')) return;
    var stats = document.getElementById('modalStats');
    if (!stats) return;
    var panel = document.createElement('div');
    panel.className = 'cloud-panel';
    panel.id = 'cloudPanel';
    panel.innerHTML = [
      '<div class="cloud-panel__head"><strong>云端同步</strong><span class="cloud-status" id="cloudStatus">检查中…</span></div>',
      '<p class="cloud-hint" id="cloudHint">登录后可跨设备同步；不登录也能继续只用本机记录。</p>',
      '<form class="cloud-form" id="cloudForm" autocomplete="off">',
      '  <input id="cloudUser" name="username" placeholder="用户名（3-64 位）" autocapitalize="off" spellcheck="false">',
      '  <input id="cloudPass" name="password" type="password" placeholder="密码（至少 8 位）" autocomplete="current-password">',
      '  <div class="cloud-actions">',
      '    <button type="button" class="btn btn--primary" id="cloudLogin">登录</button>',
      '    <button type="button" class="btn" id="cloudRegister">注册</button>',
      '  </div>',
      '  <div class="cloud-error" id="cloudError" role="alert"></div>',
      '</form>',
      '<div class="cloud-signed" id="cloudSigned" hidden>',
      '  <span>已登录：<b id="cloudWho"></b></span>',
      '  <button type="button" class="btn btn--sm" id="cloudSync">立即同步</button>',
      '  <button type="button" class="btn btn--sm" id="cloudLogout">退出登录</button>',
      '</div>'
    ].join('');
    stats.insertAdjacentElement('afterend', panel);
    ui = {
      panel: panel,
      status: panel.querySelector('#cloudStatus'),
      hint: panel.querySelector('#cloudHint'),
      form: panel.querySelector('#cloudForm'),
      user: panel.querySelector('#cloudUser'),
      pass: panel.querySelector('#cloudPass'),
      login: panel.querySelector('#cloudLogin'),
      register: panel.querySelector('#cloudRegister'),
      signed: panel.querySelector('#cloudSigned'),
      who: panel.querySelector('#cloudWho'),
      sync: panel.querySelector('#cloudSync'),
      logout: panel.querySelector('#cloudLogout'),
      error: panel.querySelector('#cloudError')
    };
    ui.form.addEventListener('submit', function (e) { e.preventDefault(); submitAuth('login'); });
    ui.login.addEventListener('click', function () { submitAuth('login'); });
    ui.register.addEventListener('click', function () { submitAuth('register'); });
    ui.sync.addEventListener('click', function () { if (state.user) pushNow(); });
    ui.logout.addEventListener('click', logout);
  }

  function installSaveHook() {
    try {
      var proto = Storage.prototype;
      if (proto.__ybCloudHooked) return;
      var orig = proto.setItem;
      proto.setItem = function (k, v) {
        orig.call(this, k, v);
        if (this === window.localStorage && k === KEY) schedulePush();
      };
      proto.__ybCloudHooked = true;
    } catch (e) {}
  }

  function boot() {
    injectPanel();
    installSaveHook();
    check();
  }

  window.YANBIAN_CLOUD = {
    check: check,
    pull: pull,
    pushNow: pushNow,
    // 供「进入模块弹一次」登录弹窗复用同一份登录状态：只更新状态，不 pull、不覆盖本地数据。
    applyUser: applyUser,
    getState: function () { return { user: state.user, version: state.version, lastSync: state.lastSync, api: API }; }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
