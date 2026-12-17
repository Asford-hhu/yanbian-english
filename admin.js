/* admin.js —— 管理后台（只读，独立管理员口令）
 * 契约：RENDERERS.admin 负责绘制 #view-admin；window.__yanbianAdminRefresh 负责刷新数据。
 * 所有接口字段进入 DOM 前一律 esc；口令只在表单输入与请求头中存在，不写入 DOM/日志/截图。
 */
(function () {
  'use strict';

  var Y = window.__YANBIAN__;
  if (!Y || !Y.RENDERERS) return;
  var root = document.getElementById('view-admin');
  if (!root) return;
  var RENDERERS = Y.RENDERERS;

  var STORE_KEY = 'yansbian_admin_token';
  var API = String(window.YANBIAN_API_BASE || '').trim().replace(/\/+$/, '');
  if (!API && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) API = 'http://127.0.0.1:3001';
  try {
    var qApi = new URLSearchParams(location.search).get('api');
    if (qApi) API = qApi.trim().replace(/\/+$/, '');
  } catch (e) {}

  var PAGE_SIZE = { users: 8, audit: 10, ai: 8 };
  var RECENT_LIMIT = 5;
  var A = {
    token: '', view: '',
    gateBusy: false, gateError: '', gateConfig: false,
    loading: false, loaded: false,
    data: null, users: [], audit: [], ai: [],
    error: '', errorConfig: false,
    loadedAt: 0, reqSeq: 0,
    tab: 'overview',
    userQuery: '', userFilter: 'all', userPage: 1,
    auditQuery: '', auditFilter: 'all', auditPage: 1,
    aiQuery: '', aiFilter: 'all', aiPage: 1,
    expanded: Object.create(null)
  };
  try { A.token = sessionStorage.getItem(STORE_KEY) || localStorage.getItem(STORE_KEY) || ''; } catch (e) {}

  /* ---------- 基础工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = Number(v); return Number.isFinite(n) ? n : 0; }
  function fmtNum(v) {
    var n = num(v);
    try { return n.toLocaleString('zh-CN'); } catch (e) { return String(n); }
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function dateOf(v) {
    if (v === 0 || v == null || v === '') return null;
    var raw = (typeof v === 'string' && /^\d+$/.test(v)) ? Number(v) : v;
    var d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  }
  function fmtTime(v) {
    var d = dateOf(v);
    if (!d) return '—';
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtFull(v) {
    var d = dateOf(v);
    if (!d) return '—';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function isoTime(v) { var d = dateOf(v); return d ? d.toISOString() : ''; }
  function fmtBytes(v) {
    var n = Math.max(0, num(v));
    if (n < 1024) return fmtNum(n) + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(2) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function fmtUptime(v) {
    var s = Math.max(0, Math.floor(num(v)));
    var days = Math.floor(s / 86400);
    var hours = Math.floor((s % 86400) / 3600);
    var mins = Math.floor((s % 3600) / 60);
    if (days > 0) return days + ' 天 ' + hours + ' 小时';
    if (hours > 0) return hours + ' 小时 ' + mins + ' 分';
    return mins + ' 分钟';
  }
  function share(part, total) {
    total = num(total); part = num(part);
    if (total <= 0) return 0;
    return Math.max(0, Math.min(100, (part / total) * 100));
  }
  function pctText(part, total) { return Math.round(share(part, total)) + '%'; }
  function clampPage(page, total, size) {
    var pages = Math.max(1, Math.ceil(total / size));
    var p = Math.floor(num(page));
    if (p < 1) p = 1;
    if (p > pages) p = pages;
    return p;
  }
  function startOfWeek() {
    var now = new Date();
    var day = now.getDay();
    var diff = day === 0 ? 6 : day - 1;
    now.setHours(0, 0, 0, 0);
    now.setDate(now.getDate() - diff);
    return now.getTime();
  }

  function hashName(s) {
    s = String(s || '');
    var h = 0;
    for (var i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) >>> 0;
    return h;
  }
  function initials(name) {
    var chars = Array.from(String(name == null ? '' : name).trim());
    for (var i = 0; i < chars.length; i++) {
      if (/[A-Za-z0-9\u4e00-\u9fff]/.test(chars[i])) return chars[i].toUpperCase();
    }
    return chars.length ? chars[0].toUpperCase() : '?';
  }
  function avatarHtml(name, small) {
    var cls = 'adx-avatar adx-avatar--' + (hashName(name) % 6) + (small ? ' adx-avatar--sm' : '');
    return '<span class="' + cls + '" aria-hidden="true">' + esc(initials(name)) + '</span>';
  }
  function userKey(u, idx) {
    if (u && u.id != null && u.id !== '') return String(u.id);
    if (u && u.username) return 'name:' + String(u.username);
    return 'row:' + String(idx);
  }
  function userName(u) { return (u && u.username) ? String(u.username) : '未命名用户'; }
  /* 审计 actor 可能是用户 id（线上）或用户名（fixture）；显示时统一映射，原始值留在 title。 */
  function actorDisplay(actor) {
    var raw = actor == null || actor === '' ? 'system' : String(actor);
    if (raw === 'system') return { raw: raw, name: '系统' };
    for (var i = 0; i < A.users.length; i++) {
      var u = A.users[i];
      if (u && u.id != null && String(u.id) === raw) {
        return { raw: raw, name: u.username ? String(u.username) : raw };
      }
    }
    return { raw: raw, name: raw };
  }
  /* 仅在展示层脱敏：IPv4/IPv6 隐藏最后一段，其他格式不冒险透传。 */
  function maskIp(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return '—';
    if (s.charAt(0) === '[') {
      var end = s.indexOf(']');
      if (end > 0) s = s.slice(1, end);
    }
    s = s.split('%')[0];
    if (/^\d{1,3}(?:\.\d{1,3}){2}\.\*$/.test(s)) return s;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) {
      var octets = s.split('.');
      for (var i = 0; i < octets.length; i++) if (Number(octets[i]) > 255) return '—';
      return octets.slice(0, 3).join('.') + '.*';
    }
    if (s.indexOf(':') >= 0) {
      if (/:\*$/.test(s)) return s; // 已脱敏（含 IPv4-mapped 形式）
      var mapped = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
      if (mapped) {
        var tail = mapped[2].split('.');
        for (var j = 0; j < tail.length; j++) if (Number(tail[j]) > 255) return '—';
        return mapped[1] + tail.slice(0, 3).join('.') + '.*';
      }
      if (!/^[0-9a-fA-F:.]+$/.test(s)) return '—';
      if (s.slice(-1) === ':') return s + '*';
      var at = s.lastIndexOf(':');
      if (at < 0 || at === s.length - 1) return '—';
      return s.slice(0, at + 1) + '*';
    }
    return '—';
  }
  function actorHtml(actor, strong) {
    var label = '<span' + (actor.raw !== actor.name ? ' title="' + esc(actor.raw) + '"' : '') + '>' + esc(actor.name) + '</span>';
    if (strong) return '<strong' + (actor.raw !== actor.name ? ' title="' + esc(actor.raw) + '"' : '') + '>' + esc(actor.name) + '</strong>';
    return label;
  }
  function lastUserActivity(u) {
    return Math.max(num(u && u.updatedAt), num(u && u.lastSessionAt)) || num(u && u.createdAt);
  }

  function actionInfo(action) {
    var raw = String(action == null ? '' : action);
    var map = {
      'register': { label: '注册', tone: 'ok' },
      'login': { label: '登录', tone: 'accent' },
      'login_failed': { label: '登录失败', tone: 'danger' },
      'logout': { label: '登出', tone: 'neutral' },
      'state.save': { label: '保存状态', tone: 'warn' },
      'state_update': { label: '状态更新', tone: 'warn' },
      'state_save': { label: '保存状态', tone: 'warn' },
      'ai_report': { label: 'AI 报告', tone: 'accent' }
    };
    return map[raw] || { label: raw || '未知动作', tone: 'neutral' };
  }
  function sourceInfo(source) {
    var raw = String(source == null ? '' : source).toLowerCase();
    if (raw === 'agent') return { label: '已生成', tone: 'ok', raw: raw };
    if (raw === 'none') return { label: '未生成', tone: 'warn', raw: raw };
    return { label: raw || '未知来源', tone: 'neutral', raw: String(source == null ? '' : source) };
  }
  function envInfo(env) {
    var raw = String(env == null ? '' : env).toLowerCase();
    var labels = { production: '生产环境', development: '开发环境', test: '测试环境' };
    return { label: labels[raw] || (raw || '未知环境'), tone: raw === 'production' ? 'ok' : 'neutral' };
  }
  function tag(text, tone) {
    return '<span class="adx-tag adx-tag--' + (tone || 'neutral') + '">' + esc(text) + '</span>';
  }

  /* ---------- 图标（静态 SVG） ---------- */
  var ICONS = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    audit: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    sparkles: '<path d="m12 3 1.8 4.8L18.5 9.5l-4.7 1.7L12 16l-1.8-4.8L5.5 9.5l4.7-1.7L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
    refresh: '<path d="M20 6v5h-5"/><path d="M4 18v-5h5"/><path d="M6.1 9a7 7 0 0 1 11.6-2.6L20 11M4 13l2.3 4.6A7 7 0 0 0 17.9 15"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a18.3 18.3 0 0 1-3 3.9M6.5 6.7A18.8 18.8 0 0 0 2 12s3.6 7 10 7a10.6 10.6 0 0 0 4.6-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    shield: '<path d="M12 3 4.5 6v5.4c0 4.6 3.1 7.6 7.5 9.6 4.4-2 7.5-5 7.5-9.6V6L12 3Z"/><path d="m9 12 2 2 4-4"/>',
    cloud: '<path d="M17.5 19H7a5 5 0 1 1 .9-9.92A6 6 0 0 1 19 11.5 4 4 0 0 1 17.5 19Z"/><path d="m9 13.5 2 2 4-4"/>',
    activity: '<path d="M3 12h4l2-7 4 14 2-7h6"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5l3.5-7Z"/>',
    alert: '<path d="M10.3 3.7 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    book: '<path d="M2 4h7a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H2V4ZM22 4h-7a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H22V4Z"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.2-8.6"/>'
  };
  function icon(name, size, cls) {
    var s = size || 18;
    return '<svg class="adx-ico' + (cls ? ' ' + cls : '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  }

  /* ---------- 请求 ---------- */
  function request(path, tokenOverride) {
    if (!API) {
      var noApi = new Error('管理服务地址未配置');
      noApi.code = 'NO_API';
      return Promise.reject(noApi);
    }
    var auth = tokenOverride != null ? tokenOverride : A.token;
    return fetch(API + path, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { authorization: 'Bearer ' + auth, accept: 'application/json' }
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!res.ok) {
          var err = new Error((j && j.error && j.error.message) || ('请求失败（' + res.status + '）'));
          err.status = res.status;
          err.code = (j && j.error && j.error.code) || '';
          throw err;
        }
        return j || {};
      });
    }).catch(function (err) {
      if (err && (err.status || err.code === 'NO_API')) throw err;
      var ne = new Error('网络连接失败');
      ne.network = true;
      throw ne;
    });
  }
  function isAuthError(err) { return !!(err && err.status === 401); }
  function isConfigError(err) { return !!(err && (err.status === 503 || err.code === 'ADMIN_NOT_CONFIGURED')); }
  function friendlyError(err) {
    if (isConfigError(err)) return '管理后台尚未完成配置。';
    if (!err) return '数据没有加载出来，请重试。';
    if (err.status === 429) return '请求过于频繁，请稍后再试。';
    if (err.status === 403) return '当前口令没有访问该数据的权限。';
    if (err.status === 404) return '管理接口没有找到，请检查后端版本。';
    if (err.status >= 500) return '管理服务暂时不可用，请稍后重试。';
    if (err.network) return '连接不上管理服务，请检查网络后重试。';
    if (err.code === 'NO_API') return '管理服务地址未配置。';
    return '数据没有加载出来，请重试。';
  }
  function loginErrorText(err) {
    if (isConfigError(err)) return '管理后台尚未完成配置。';
    if (isAuthError(err)) return '管理口令不正确，请重新输入。';
    if (err && err.status === 429) return '尝试次数过多，请稍后再试。';
    if (err && err.status >= 500) return '管理服务暂时不可用，请稍后重试。';
    if (err && err.network) return '连接不上管理服务，请检查网络后重试。';
    if (err && err.code === 'NO_API') return '管理服务地址未配置。';
    return '验证没有完成，请重试。';
  }

  function saveToken(token, remember) {
    A.token = token;
    try {
      sessionStorage.setItem(STORE_KEY, token);
      if (remember) localStorage.setItem(STORE_KEY, token);
      else localStorage.removeItem(STORE_KEY);
    } catch (e) {}
  }
  function clearToken() {
    A.token = '';
    try { sessionStorage.removeItem(STORE_KEY); } catch (e) {}
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  }

  /* ---------- 登录 gate ---------- */
  function gatePoint(ico, title, desc) {
    return '<li class="adx-point"><span class="adx-point__icon">' + icon(ico, 17) + '</span><div><strong>' + esc(title) + '</strong><p>' + esc(desc) + '</p></div></li>';
  }
  function gateHtml() {
    var busy = !!A.gateBusy;
    var disabled = busy ? ' disabled' : '';
    var errHidden = (A.gateError && !busy) ? '' : ' hidden';
    var noteHidden = (A.gateConfig && !busy) ? '' : ' hidden';
    return '<div class="adx adx-gate-wrap">' +
      '<section class="adx-gate" aria-labelledby="adxGateTitle">' +
        '<div class="adx-gate__intro">' +
          '<div class="adx-gate__eyebrow"><span class="adx-gate__seal" aria-hidden="true">砚</span><span>砚边 <i>·</i> 管理后台</span></div>' +
          '<h1 id="adxGateTitle">把每一次学习，<br><span>看得更清楚。</span></h1>' +
          '<p class="adx-gate__lede">一屏掌握用户、云端状态与 AI 使用情况。只读、克制、随时可查。</p>' +
        '</div>' +
        '<div class="adx-gate__panel">' +
          '<div class="adx-gate__panelhead">' +
            '<span class="adx-gate__kicker">' + icon('lock', 13) + '管理员入口</span>' +
            '<h2>进入管理面板</h2>' +
            '<p>输入管理员口令，查看站点运行数据。</p>' +
          '</div>' +
          '<form id="adxLoginForm" class="adx-form" novalidate autocomplete="off">' +
            '<label class="adx-label" for="adxToken">管理员口令</label>' +
            '<div class="adx-field">' +
              '<input id="adxToken" name="token" type="password" placeholder="输入管理员口令" autocomplete="current-password" spellcheck="false" autocapitalize="off" aria-describedby="adxLoginError adxConfigNote adxPrivacy" required' + disabled + '>' +
              '<button type="button" id="adxToggleToken" class="adx-field__btn" aria-label="显示口令" aria-pressed="false"' + disabled + '>' + icon('eye', 18) + '</button>' +
            '</div>' +
            '<div id="adxLoginError" class="adx-formerror" role="alert"' + errHidden + '>' + icon('alert', 16) + '<span>' + esc(A.gateError) + '</span></div>' +
            '<div id="adxConfigNote" class="adx-formnote"' + noteHidden + '>' + icon('server', 16) + '<span>服务端尚未设置 <code>ADMIN_TOKEN</code>。配置完成后刷新本页即可进入。</span></div>' +
            '<label class="adx-check"><input type="checkbox" id="adxRemember" name="remember"' + disabled + '><span>记住本机</span><small>仅在此浏览器保留登录状态</small></label>' +
            '<button type="submit" id="adxLoginBtn" class="adx-btn adx-btn--primary adx-btn--lg adx-btn--wide"' + disabled + '>' +
              (busy ? icon('loader', 16, 'adx-spin') + '<span>正在验证…</span>' : '<span>进入面板</span>' + icon('arrowRight', 16)) +
            '</button>' +
          '</form>' +
          '<p id="adxPrivacy" class="adx-gate__privacy">口令仅用于管理接口请求，不会写入学习数据。不勾选时只在当前会话保存；勾选后保存在本机浏览器。</p>' +
        '</div>' +
        '<ul class="adx-gate__points" aria-label="后台能力">' +
          gatePoint('overview', '用户与状态', '注册、学习摘要、活跃会话与云端版本，一屏掌握。') +
          gatePoint('sparkles', 'AI 使用', '区分已生成与未生成，查看模型、调用原因与占比。') +
          gatePoint('audit', '操作留痕', '按动作、用户与关键词检索审计记录，快速定位。') +
        '</ul>' +
        '<div class="adx-gate__foot"><span class="adx-gate__live"><i></i>只读后台</span><span>不会修改任何学习数据</span></div>' +
      '</section>' +
    '</div>';
  }
  function renderGate() {
    A.view = 'gate';
    root.innerHTML = gateHtml();
  }
  function focusLoginInput(select) {
    setTimeout(function () {
      if (A.view !== 'gate') return;
      var input = root.querySelector('#adxToken');
      if (!input || input.disabled) return;
      input.focus();
      if (select) { try { input.select(); } catch (e) {} }
    }, 0);
  }
  function setGateBusy(busy) {
    A.gateBusy = !!busy;
    var input = root.querySelector('#adxToken');
    var toggle = root.querySelector('#adxToggleToken');
    var remember = root.querySelector('#adxRemember');
    var btn = root.querySelector('#adxLoginBtn');
    var form = root.querySelector('#adxLoginForm');
    var err = root.querySelector('#adxLoginError');
    var note = root.querySelector('#adxConfigNote');
    if (input) input.disabled = A.gateBusy;
    if (toggle) toggle.disabled = A.gateBusy;
    if (remember) remember.disabled = A.gateBusy;
    if (err) err.hidden = true;
    if (note) note.hidden = true;
    if (form) form.setAttribute('aria-busy', A.gateBusy ? 'true' : 'false');
    if (btn) {
      btn.disabled = A.gateBusy;
      btn.innerHTML = A.gateBusy ? icon('loader', 16, 'adx-spin') + '<span>正在验证…</span>' : '<span>进入面板</span>' + icon('arrowRight', 16);
    }
  }
  function showGateError(message, configVisible) {
    A.gateError = message || '';
    A.gateConfig = !!configVisible;
    var err = root.querySelector('#adxLoginError');
    var note = root.querySelector('#adxConfigNote');
    if (err) {
      var span = err.querySelector('span');
      if (span) span.textContent = A.gateError;
      err.hidden = !A.gateError;
    }
    if (note) note.hidden = !A.gateConfig;
  }
  function submitLogin(e) {
    if (e) e.preventDefault();
    if (A.gateBusy) return;
    var input = root.querySelector('#adxToken');
    var token = input ? input.value.trim() : '';
    if (!token) {
      A.gateError = '请输入管理员口令。';
      A.gateConfig = false;
      showGateError(A.gateError, false);
      focusLoginInput(false);
      return;
    }
    var rememberEl = root.querySelector('#adxRemember');
    var remember = !!(rememberEl && rememberEl.checked);
    setGateBusy(true);
    request('/api/admin/overview', token).then(function (overview) {
      if (A.view !== 'gate') return;
      A.gateBusy = false;
      A.gateError = '';
      A.gateConfig = false;
      saveToken(token, remember);
      A.loaded = false;
      A.loading = false;
      A.data = null;
      A.users = [];
      A.audit = [];
      A.ai = [];
      A.error = '';
      A.errorConfig = false;
      A.loadedAt = 0;
      A.tab = 'overview';
      resetFilters();
      buildShell();
      updateToolbar();
      renderBanner();
      loadAll(true, overview);
    }).catch(function (err) {
      if (A.view !== 'gate') return;
      setGateBusy(false);
      showGateError(loginErrorText(err), isConfigError(err));
      focusLoginInput(true);
    });
  }

  /* ---------- 数据加载 ---------- */
  function resetFilters() {
    A.userQuery = '';
    A.userFilter = 'all';
    A.userPage = 1;
    A.auditQuery = '';
    A.auditFilter = 'all';
    A.auditPage = 1;
    A.aiQuery = '';
    A.aiFilter = 'all';
    A.aiPage = 1;
    A.expanded = Object.create(null);
  }
  function normalizeFilters() {
    if (['all', 'active', 'new', 'norecord'].indexOf(A.userFilter) < 0) A.userFilter = 'all';
    if (A.auditFilter !== 'all' && auditActionList().indexOf(A.auditFilter) < 0) A.auditFilter = 'all';
    if (A.aiFilter !== 'all' && aiSourceList().indexOf(A.aiFilter) < 0) A.aiFilter = 'all';
  }
  function loadAll(initial, prefetchedOverview) {
    if (!A.token || A.loading) return;
    var seq = ++A.reqSeq;
    A.loading = true;
    A.error = '';
    A.errorConfig = false;
    updateToolbar();
    renderBanner();
    if (initial && !A.loaded) renderMain();
    var p0 = prefetchedOverview ? Promise.resolve(prefetchedOverview) : request('/api/admin/overview');
    Promise.all([
      p0,
      request('/api/admin/users?limit=100'),
      request('/api/admin/audit?limit=200'),
      request('/api/admin/ai?limit=100')
    ]).then(function (results) {
      if (seq !== A.reqSeq || !A.token) return;
      A.loading = false;
      A.data = results[0] || {};
      A.users = results[1] && Array.isArray(results[1].users) ? results[1].users : [];
      A.audit = results[2] && Array.isArray(results[2].logs) ? results[2].logs : [];
      A.ai = results[3] && Array.isArray(results[3].reports) ? results[3].reports : [];
      A.loaded = true;
      A.loadedAt = Date.now();
      normalizeFilters();
      updateToolbar();
      renderMainKeepingScroll();
      renderBanner();
    }).catch(function (err) {
      if (seq !== A.reqSeq || !A.token) return;
      A.loading = false;
      if (isAuthError(err)) {
        handleAuthExpired();
        return;
      }
      A.error = friendlyError(err);
      A.errorConfig = isConfigError(err);
      updateToolbar();
      if (!A.loaded) renderMain();
      renderBanner();
    });
  }
  function handleAuthExpired() {
    A.reqSeq++;
    A.loading = false;
    A.loaded = false;
    A.data = null;
    A.users = [];
    A.audit = [];
    A.ai = [];
    A.error = '';
    A.errorConfig = false;
    A.loadedAt = 0;
    clearToken();
    A.gateBusy = false;
    A.gateError = '管理口令已失效，请重新输入。';
    A.gateConfig = false;
    renderGate();
    focusLoginInput(false);
  }
  function logout() {
    A.reqSeq++;
    A.loading = false;
    A.loaded = false;
    A.data = null;
    A.users = [];
    A.audit = [];
    A.ai = [];
    A.error = '';
    A.errorConfig = false;
    A.loadedAt = 0;
    A.tab = 'overview';
    resetFilters();
    clearToken();
    A.gateBusy = false;
    A.gateError = '';
    A.gateConfig = false;
    renderGate();
    focusLoginInput(false);
  }

  /* ---------- 过滤与分页 ---------- */
  function isUserFiltered() { return A.userFilter !== 'all' || A.userQuery.trim() !== ''; }
  function isAuditFiltered() { return A.auditFilter !== 'all' || A.auditQuery.trim() !== ''; }
  function isAiFiltered() { return A.aiFilter !== 'all' || A.aiQuery.trim() !== ''; }
  function filteredUsers() {
    var q = A.userQuery.trim().toLowerCase();
    var weekStart = startOfWeek();
    return A.users.filter(function (u) {
      if (q && userName(u).toLowerCase().indexOf(q) < 0) return false;
      if (A.userFilter === 'active') return num(u.activeSessions) > 0;
      if (A.userFilter === 'new') return num(u.createdAt) >= weekStart;
      if (A.userFilter === 'norecord') return !num(u.updatedAt) && !num(u.bytes);
      return true;
    });
  }
  function userFilterOptions() {
    var counts = { all: A.users.length, active: 0, 'new': 0, norecord: 0 };
    var weekStart = startOfWeek();
    A.users.forEach(function (u) {
      if (num(u.activeSessions) > 0) counts.active++;
      if (num(u.createdAt) >= weekStart) counts['new']++;
      if (!num(u.updatedAt) && !num(u.bytes)) counts.norecord++;
    });
    return [
      ['all', '全部用户', counts.all],
      ['active', '活跃', counts.active],
      ['new', '本周新增', counts['new']],
      ['norecord', '无记录', counts.norecord]
    ].map(function (o) {
      return '<option value="' + o[0] + '"' + (A.userFilter === o[0] ? ' selected' : '') + '>' + esc(o[1]) + ' (' + fmtNum(o[2]) + ')</option>';
    }).join('');
  }
  function auditActionList() {
    var counts = {};
    A.audit.forEach(function (x) {
      var raw = String(x.action == null ? '' : x.action);
      counts[raw] = (counts[raw] || 0) + 1;
    });
    var known = ['register', 'login', 'login_failed', 'logout', 'state.save', 'state_update', 'state_save', 'ai_report'];
    return Object.keys(counts).sort(function (a, b) {
      var ia = known.indexOf(a); if (ia < 0) ia = 999;
      var ib = known.indexOf(b); if (ib < 0) ib = 999;
      return ia - ib || a.localeCompare(b);
    });
  }
  function auditFilterOptions() {
    var counts = {};
    A.audit.forEach(function (x) {
      var raw = String(x.action == null ? '' : x.action);
      counts[raw] = (counts[raw] || 0) + 1;
    });
    var html = '<option value="all"' + (A.auditFilter === 'all' ? ' selected' : '') + '>全部动作 (' + fmtNum(A.audit.length) + ')</option>';
    auditActionList().forEach(function (raw) {
      html += '<option value="' + esc(raw) + '"' + (A.auditFilter === raw ? ' selected' : '') + '>' + esc(actionInfo(raw).label) + ' (' + fmtNum(counts[raw]) + ')</option>';
    });
    return html;
  }
  function filteredAudit() {
    var q = A.auditQuery.trim().toLowerCase();
    return A.audit.filter(function (x) {
      if (A.auditFilter !== 'all' && String(x.action == null ? '' : x.action) !== A.auditFilter) return false;
      if (!q) return true;
      var actor = actorDisplay(x.actor);
      return [actor.raw, actor.name, x.detail, maskIp(x.ip)].some(function (v) {
        return String(v == null ? '' : v).toLowerCase().indexOf(q) >= 0;
      });
    });
  }
  function aiSourceList() {
    var found = {};
    A.ai.forEach(function (x) {
      var raw = String(x.source == null ? '' : x.source).toLowerCase();
      found[raw] = true;
    });
    var keys = Object.keys(found);
    return keys.sort(function (a, b) {
      var order = { agent: 0, none: 1 };
      var ia = a in order ? order[a] : 9;
      var ib = b in order ? order[b] : 9;
      return ia - ib || a.localeCompare(b);
    });
  }
  function aiFilterOptions() {
    var counts = {};
    A.ai.forEach(function (x) {
      var raw = String(x.source == null ? '' : x.source).toLowerCase();
      counts[raw] = (counts[raw] || 0) + 1;
    });
    var html = '<option value="all"' + (A.aiFilter === 'all' ? ' selected' : '') + '>全部结果 (' + fmtNum(A.ai.length) + ')</option>';
    aiSourceList().forEach(function (raw) {
      var info = sourceInfo(raw);
      html += '<option value="' + esc(raw) + '"' + (A.aiFilter === raw ? ' selected' : '') + '>' + esc(info.label) + ' (' + fmtNum(counts[raw]) + ')</option>';
    });
    return html;
  }
  function filteredAi() {
    var q = A.aiQuery.trim().toLowerCase();
    return A.ai.filter(function (x) {
      if (A.aiFilter !== 'all' && String(x.source == null ? '' : x.source).toLowerCase() !== A.aiFilter) return false;
      if (!q) return true;
      return [x.user, x.model, x.reason].some(function (v) {
        return String(v == null ? '' : v).toLowerCase().indexOf(q) >= 0;
      });
    });
  }
  function pageWindow(page, pages) {
    if (pages <= 7) {
      var all = [];
      for (var i = 1; i <= pages; i++) all.push(i);
      return all;
    }
    var out = [1];
    if (page > 4) out.push(0);
    var from = Math.max(2, page - 1);
    var to = Math.min(pages - 1, page + 1);
    for (var p = from; p <= to; p++) out.push(p);
    if (page < pages - 3) out.push(0);
    out.push(pages);
    return out;
  }
  function paginationHtml(key, total, page, size, noun) {
    var pages = Math.max(1, Math.ceil(total / size));
    if (pages <= 1) {
      return '<div class="adx-tablefoot"><span>共 ' + fmtNum(total) + ' ' + esc(noun) + '</span></div>';
    }
    var html = '<div class="adx-tablefoot"><span>第 ' + page + ' / ' + pages + ' 页 · 共 ' + fmtNum(total) + ' ' + esc(noun) + '</span><nav class="adx-pager" aria-label="分页">';
    html += '<button type="button" class="adx-page adx-page--nav" data-adx-page="' + (page - 1) + '" data-adx-key="' + key + '" aria-label="上一页"' + (page <= 1 ? ' disabled' : '') + '>' + icon('chevronLeft', 15) + '</button>';
    pageWindow(page, pages).forEach(function (p) {
      if (p === 0) html += '<span class="adx-pagegap" aria-hidden="true">…</span>';
      else html += '<button type="button" class="adx-page' + (p === page ? ' is-active' : '') + '" data-adx-page="' + p + '" data-adx-key="' + key + '"' + (p === page ? ' aria-current="page"' : '') + '>' + p + '</button>';
    });
    html += '<button type="button" class="adx-page adx-page--nav" data-adx-page="' + (page + 1) + '" data-adx-key="' + key + '" aria-label="下一页"' + (page >= pages ? ' disabled' : '') + '>' + icon('chevronRight', 15) + '</button></nav></div>';
    return html;
  }

  /* ---------- 可复用片段 ---------- */
  function pagehead(title, desc, note) {
    return '<div class="adx-pagehead"><div><h2>' + esc(title) + '</h2><p>' + esc(desc) + '</p></div>' +
      (note ? '<span class="adx-countnote">' + esc(note) + '</span>' : '') + '</div>';
  }
  function countNote(total, loaded, unit) {
    total = num(total);
    if (total > loaded) return '共 ' + fmtNum(total) + ' ' + unit + ' · 已载入最近 ' + fmtNum(loaded) + ' ' + unit;
    return '共 ' + fmtNum(total) + ' ' + unit;
  }
  function summaryHtml(u) {
    var s = (u && u.summary) || {};
    var items = [
      ['打卡', s.checkins], ['错题', s.mistakes], ['生词', s.vocabSaved], ['记背', s.vocabMarked], ['练习', s.practice]
    ];
    return '<div class="adx-minis" aria-label="学习摘要">' + items.map(function (it) {
      return '<span class="adx-mini"><b>' + fmtNum(it[1]) + '</b><span>' + esc(it[0]) + '</span></span>';
    }).join('') + '</div>';
  }
  function detailItem(label, valueHtml) {
    return '<div class="adx-detailitem"><span>' + esc(label) + '</span><strong>' + valueHtml + '</strong></div>';
  }
  function userDetailHtml(u) {
    var s = (u && u.summary) || {};
    return '<div class="adx-detail">' +
      '<div class="adx-detailgrid">' +
        detailItem('用户 ID', '<code>' + esc(u && u.id != null ? u.id : '—') + '</code>') +
        detailItem('注册时间', esc(fmtFull(u && u.createdAt))) +
        detailItem('最近状态更新', esc(fmtFull(u && u.updatedAt))) +
        detailItem('最近会话', esc(fmtFull(u && u.lastSessionAt))) +
        detailItem('状态版本', num(u && u.version) > 0 ? 'v' + fmtNum(u && u.version) : '尚无状态') +
        detailItem('状态大小', esc(fmtBytes(u && u.bytes))) +
        detailItem('最近停留视图', s.lastView ? '<span class="adx-code">' + esc(s.lastView) + '</span>' : '—') +
        detailItem('活跃会话 / AI 调用', fmtNum(u && u.activeSessions) + ' / ' + fmtNum(u && u.aiCalls)) +
      '</div>' +
      '<div class="adx-detailsummary"><span>学习摘要（完整）</span>' + summaryHtml(u) + '</div>' +
    '</div>';
  }
  function emptyState(ico, title, desc, actionAttr, actionLabel) {
    return '<div class="adx-empty">' +
      '<span class="adx-empty__icon" aria-hidden="true">' + icon(ico, 22) + '</span>' +
      '<h3>' + esc(title) + '</h3><p>' + esc(desc) + '</p>' +
      (actionAttr ? '<button type="button" class="adx-btn adx-btn--soft" ' + actionAttr + '>' + esc(actionLabel) + '</button>' : '') +
    '</div>';
  }
  function errorStateHtml() {
    return '<div class="adx-empty adx-empty--error" role="alert">' +
      '<span class="adx-empty__icon" aria-hidden="true">' + icon('alert', 22) + '</span>' +
      '<h3>数据没有加载出来</h3>' +
      '<p>' + esc(A.error || '请稍后重试。') + '</p>' +
      '<button type="button" class="adx-btn adx-btn--primary" data-adx-retry>重新加载</button>' +
    '</div>';
  }
  function feedEmpty(text) { return '<p class="adx-inlineempty">' + esc(text) + '</p>'; }

  /* ---------- 骨架 / 外壳 ---------- */
  function skeletonHtml(tab) {
    var sr = '<span class="adx-sr">正在加载管理数据…</span>';
    if (tab && tab !== 'overview') {
      var rows = '';
      for (var i = 0; i < 6; i++) {
        rows += '<div class="adx-skelrow"><span class="adx-skel adx-skel--round"></span><span class="adx-skel adx-skel--line" style="width:' + (30 + (i % 3) * 8) + '%"></span><span class="adx-skel adx-skel--line adx-skel--short" style="width:' + (16 + (i % 2) * 8) + '%"></span></div>';
      }
      return sr + '<div class="adx-pagehead"><div><span class="adx-skel adx-skel--title"></span><span class="adx-skel adx-skel--sub"></span></div></div>' +
        '<div class="adx-card adx-skel-list"><div class="adx-skel--toolbar"><span class="adx-skel adx-skel--field"></span><span class="adx-skel adx-skel--field adx-skel--short"></span></div>' + rows + '</div>';
    }
    var cards = '';
    for (var k = 0; k < 4; k++) {
      cards += '<div class="adx-card adx-skel-kpi"><span class="adx-skel adx-skel--round"></span><span class="adx-skel adx-skel--label"></span><span class="adx-skel adx-skel--value"></span><span class="adx-skel adx-skel--sub"></span></div>';
    }
    var insights = '';
    for (var j = 0; j < 2; j++) {
      insights += '<div class="adx-card adx-skel-insight"><span class="adx-skel adx-skel--label"></span><span class="adx-skel adx-skel--chart"></span><span class="adx-skel adx-skel--sub"></span><span class="adx-skel adx-skel--sub adx-skel--short"></span></div>';
    }
    var feeds = '';
    for (var m = 0; m < 2; m++) {
      feeds += '<div class="adx-card adx-skel-feed"><span class="adx-skel adx-skel--label"></span>' +
        '<span class="adx-skel adx-skel--line"></span><span class="adx-skel adx-skel--line"></span><span class="adx-skel adx-skel--line adx-skel--short"></span><span class="adx-skel adx-skel--line"></span></div>';
    }
    return sr + '<div class="adx-pagehead"><div><span class="adx-skel adx-skel--title"></span><span class="adx-skel adx-skel--sub"></span></div></div>' +
      '<div class="adx-kpis">' + cards + '</div>' +
      '<div class="adx-insights">' + insights + '</div>' +
      '<div class="adx-feeds">' + feeds + '</div>';
  }

  var TABS = [
    { key: 'overview', label: '运行总览', icon: 'overview', counted: false },
    { key: 'users', label: '用户', icon: 'users', counted: true },
    { key: 'audit', label: '审计', icon: 'audit', counted: true },
    { key: 'ai', label: 'AI 调用', icon: 'sparkles', counted: true }
  ];
  function tabButtonHtml(tab) {
    var active = A.tab === tab.key;
    return '<button type="button" class="adx-tab' + (active ? ' is-active' : '') + '" role="tab" id="adxTab-' + tab.key + '" aria-selected="' + (active ? 'true' : 'false') + '" aria-controls="adxMain" tabindex="' + (active ? '0' : '-1') + '" data-adx-tab="' + tab.key + '">' +
      icon(tab.icon, 16) + '<span>' + esc(tab.label) + '</span>' +
      (tab.counted ? '<span class="adx-tab__count" aria-hidden="true">—</span>' : '') +
    '</button>';
  }
  function shellHtml() {
    return '<div class="adx adx-dashboard">' +
      '<header class="adx-topbar" role="region" aria-label="管理工具条">' +
        '<div class="adx-topbar__brand">' +
          '<span class="adx-topbar__mark" aria-hidden="true">' + icon('shield', 18) + '</span>' +
          '<div class="adx-topbar__titles">' +
            '<div class="adx-topbar__title">管理后台</div>' +
            '<div class="adx-topbar__meta"><span class="adx-live"><i aria-hidden="true"></i>只读</span><span id="adxUpdated">正在加载…</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="adx-topbar__actions">' +
          '<span id="adxSync" class="adx-sync" role="status" aria-live="polite" aria-atomic="true"></span>' +
          '<button type="button" id="adxRefresh" class="adx-btn adx-btn--soft adx-btn--sm" title="刷新数据" aria-label="刷新管理数据">' + icon('refresh', 15) + '<span class="adx-btn__label">刷新</span></button>' +
          '<button type="button" id="adxLogout" class="adx-btn adx-btn--ghost adx-btn--sm" title="退出管理" aria-label="退出管理">' + icon('logout', 15) + '<span class="adx-btn__label">退出</span></button>' +
        '</div>' +
      '</header>' +
      '<nav class="adx-tabs" role="tablist" aria-label="管理面板分区">' + TABS.map(tabButtonHtml).join('') + '</nav>' +
      '<div id="adxBanner" class="adx-banner" role="alert" hidden></div>' +
      '<div id="adxMain" class="adx-main" role="tabpanel" tabindex="0" aria-labelledby="adxTab-overview" aria-busy="true">' + skeletonHtml('overview') + '</div>' +
    '</div>';
  }
  function buildShell() {
    A.view = 'shell';
    root.innerHTML = shellHtml();
  }
  function ensureShell() {
    if (A.view === 'shell' && root.querySelector('.adx-topbar')) return;
    buildShell();
  }
  function updateToolbar() {
    if (A.view !== 'shell') return;
    var updated = root.querySelector('#adxUpdated');
    if (updated) {
      if (A.data) {
        var ts = A.data.generatedAt || A.loadedAt;
        updated.textContent = '更新于 ' + fmtTime(ts);
        updated.title = fmtFull(ts);
      } else if (A.loading) {
        updated.textContent = '正在加载…';
        updated.title = '';
      } else if (A.error) {
        updated.textContent = '尚未更新';
        updated.title = '';
      } else {
        updated.textContent = '等待加载…';
        updated.title = '';
      }
    }
    var sync = root.querySelector('#adxSync');
    if (sync) sync.innerHTML = A.loading ? icon('loader', 14, 'adx-spin') + '<span>同步中…</span>' : '';
    var refresh = root.querySelector('#adxRefresh');
    if (refresh) {
      refresh.disabled = A.loading;
      refresh.setAttribute('aria-busy', A.loading ? 'true' : 'false');
      var ri = refresh.querySelector('.adx-ico');
      if (ri) ri.classList.toggle('adx-spin', A.loading);
    }
    var tabs = root.querySelectorAll('[data-adx-tab]');
    tabs.forEach(function (tab) {
      var key = tab.getAttribute('data-adx-tab');
      var active = key === A.tab;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.setAttribute('tabindex', active ? '0' : '-1');
      var count = tab.querySelector('.adx-tab__count');
      if (count) {
        var total = null;
        if (A.data) {
          if (key === 'users') total = A.data.users && A.data.users.total;
          else if (key === 'audit') total = A.data.audit && A.data.audit.total;
          else if (key === 'ai') total = A.data.ai && A.data.ai.total;
        }
        count.textContent = total == null ? '—' : fmtNum(total);
      }
    });
    var main = root.querySelector('#adxMain');
    if (main) {
      main.setAttribute('aria-labelledby', 'adxTab-' + A.tab);
      main.setAttribute('aria-busy', A.loading ? 'true' : 'false');
    }
  }
  function renderBanner() {
    if (A.view !== 'shell') return;
    var b = root.querySelector('#adxBanner');
    if (!b) return;
    if (!A.error) { b.hidden = true; b.innerHTML = ''; return; }
    b.hidden = false;
    b.innerHTML = icon('alert', 18) +
      '<div class="adx-banner__text"><strong>' + (A.loaded ? '同步没有完成' : '加载没有完成') + '</strong><span>' + esc(A.error) +
      (A.errorConfig ? ' 请检查服务端的 <code>ADMIN_TOKEN</code> 配置后重试。' : '') + '</span></div>' +
      '<button type="button" class="adx-btn adx-btn--soft adx-btn--sm" data-adx-retry>重新加载</button>';
  }
  function renderMainKeepingScroll() {
    var x = window.pageXOffset || 0;
    var y = window.pageYOffset || 0;
    renderMain();
    if ((window.pageYOffset || 0) === y && (window.pageXOffset || 0) === x) return;
    try { window.scrollTo({ left: x, top: y, behavior: 'instant' }); }
    catch (e) { window.scrollTo(x, y); }
  }
  function renderMain() {
    if (A.view !== 'shell') return;
    var main = root.querySelector('#adxMain');
    if (!main) return;
    main.setAttribute('aria-labelledby', 'adxTab-' + A.tab);
    if (!A.loaded && !A.error) {
      main.innerHTML = skeletonHtml(A.tab);
      main.setAttribute('aria-busy', 'true');
      return;
    }
    if (!A.loaded && A.error) {
      main.innerHTML = errorStateHtml();
      main.setAttribute('aria-busy', 'false');
      return;
    }
    if (A.tab === 'users') main.innerHTML = usersTabHtml();
    else if (A.tab === 'audit') main.innerHTML = auditTabHtml();
    else if (A.tab === 'ai') main.innerHTML = aiTabHtml();
    else main.innerHTML = overviewHtml();
    main.setAttribute('aria-busy', A.loading ? 'true' : 'false');
  }

  /* ---------- 总览 ---------- */
  function kpi(ico, label, value, unit, sub) {
    return '<article class="adx-card adx-kpi">' +
      '<div class="adx-kpi__top"><span class="adx-iconbox" aria-hidden="true">' + icon(ico, 18) + '</span><span class="adx-kpi__label">' + esc(label) + '</span></div>' +
      '<div class="adx-kpi__value"><strong>' + esc(value) + '</strong><span>' + esc(unit) + '</span></div>' +
      '<p class="adx-kpi__sub">' + esc(sub) + '</p>' +
    '</article>';
  }
  function cardHead(ico, titleId, title, desc, rightHtml, smallIcon) {
    return '<div class="adx-card__head">' +
      '<span class="adx-iconbox' + (smallIcon ? ' adx-iconbox--sm' : '') + '" aria-hidden="true">' + icon(ico, smallIcon ? 17 : 18) + '</span>' +
      '<div class="adx-card__titles"><h3 id="' + titleId + '">' + esc(title) + '</h3><p>' + esc(desc) + '</p></div>' +
      (rightHtml || '') +
    '</div>';
  }
  function feedAuditRow(x) {
    var info = actionInfo(x.action);
    var actor = actorDisplay(x.actor);
    return '<div class="adx-feedrow">' +
      '<div class="adx-feedrow__top"><strong class="adx-feedrow__who"' + (actor.raw !== actor.name ? ' title="' + esc(actor.raw) + '"' : '') + '>' + esc(actor.name) + '</strong>' + tag(info.label, info.tone) +
      '<time datetime="' + esc(isoTime(x.at)) + '" title="' + esc(fmtFull(x.at)) + '">' + esc(fmtTime(x.at)) + '</time></div>' +
      '<p class="adx-feedrow__detail">' + esc(x.detail || info.label) + '</p>' +
    '</div>';
  }
  function feedAiRow(x) {
    var info = sourceInfo(x.source);
    var model = x.model ? ' <span class="adx-feedrow__meta">' + esc(x.model) + '</span>' : '';
    return '<div class="adx-feedrow">' +
      '<div class="adx-feedrow__top"><strong class="adx-feedrow__who">' + esc(x.user || '未知用户') + '</strong>' + tag(info.label, info.tone) +
      '<time datetime="' + esc(isoTime(x.at)) + '" title="' + esc(fmtFull(x.at)) + '">' + esc(fmtTime(x.at)) + '</time></div>' +
      '<p class="adx-feedrow__detail">' + esc(x.reason || '未填写原因') + model + '</p>' +
    '</div>';
  }
  function overviewHtml() {
    var d = A.data || {};
    var users = d.users || {};
    var states = d.states || {};
    var ai = d.ai || {};
    var audit = d.audit || {};
    var sessions = d.sessions || {};
    var service = d.service || {};
    var db = d.db || {};

    var kpis = '<div class="adx-kpis">' +
      kpi('users', '用户总数', fmtNum(users.total), '位', '今日新增 ' + fmtNum(users.newToday) + ' · 近 7 日活跃 ' + fmtNum(users.active7d)) +
      kpi('cloud', '云端状态', fmtNum(states.total), '份', num(states.total) ? '平均 ' + fmtBytes(states.avgBytes) + ' · 最大版本 v' + fmtNum(states.maxVersion) : '尚未产生云端状态') +
      kpi('sparkles', 'AI 调用', fmtNum(ai.total), '次', '近 24 小时 ' + fmtNum(ai.last24h) + ' · 未生成 ' + fmtNum(ai.none)) +
      kpi('activity', '活跃会话', fmtNum(sessions.active), '个', '总会话 ' + fmtNum(sessions.total) + (num(sessions.total) ? ' · 占比 ' + pctText(sessions.active, sessions.total) : ' · 尚无会话记录')) +
    '</div>';

    var dbBytes = num(db.sizeBytes);
    var walBytes = num(db.walBytes);
    var storageTotal = dbBytes + walBytes;
    var dbPct = storageTotal > 0 ? share(dbBytes, storageTotal) : 0;
    var walPct = storageTotal > 0 ? Math.max(0, 100 - dbPct) : 0;
    var env = envInfo(service.env);
    var vol = d.volume || {};
    var volTotal = num(vol.totalBytes);
    var volFree = num(vol.freeBytes);
    var volUsed = num(vol.usedBytes);
    // 容量条必须用「卷已用/卷总量」；旧版误用「主库/(主库+WAL)」，两段相加恒为 100%，永远满格
    var diskPct = volTotal > 0 ? share(volUsed, volTotal) : 0;
    var diskLabel = volTotal > 0
      ? '磁盘已用 ' + fmtBytes(volUsed) + ' / 共 ' + fmtBytes(volTotal) + '，剩余 ' + fmtBytes(volFree) + '（' + diskPct.toFixed(1) + '%）'
      : '暂未读取到磁盘配额，下方仅显示数据库文件构成';
    var fileLabel = storageTotal > 0
      ? '数据库文件 主库 ' + fmtBytes(dbBytes) + '、WAL ' + fmtBytes(walBytes) + '，合计 ' + fmtBytes(storageTotal) + '（此为文件构成，相加恒为 100%，非容量占用）'
      : '暂未读取到数据库文件占用';
    var svc = '<section class="adx-card adx-insight" aria-labelledby="adxSvcTitle">' +
      cardHead('server', 'adxSvcTitle', '服务与存储', (service.name || '管理服务') + ' · 运行与数据占用', tag(env.label, env.tone)) +
      '<div class="adx-card__body">' +
        '<div class="adx-metrics">' +
          '<div class="adx-metric"><span>运行时长</span><strong>' + esc(fmtUptime(service.uptimeSec)) + '</strong></div>' +
          '<div class="adx-metric"><span>平均状态体积</span><strong>' + esc(fmtBytes(states.avgBytes)) + '</strong></div>' +
          '<div class="adx-metric"><span>最大状态版本</span><strong>' + (num(states.maxVersion) > 0 ? 'v' + fmtNum(states.maxVersion) : '—') + '</strong></div>' +
        '</div>' +
        '<div class="adx-storage">' +
          '<div class="adx-storage__top"><span>磁盘占用' + (volTotal > 0 ? ' · 数据卷' : ' · 配额未知') + '</span><strong>' + (volTotal > 0 ? esc(diskPct.toFixed(1) + '%') : '—') + '</strong></div>' +
          '<div class="adx-bar" role="img" aria-label="' + esc(diskLabel) + '">' +
            (volTotal > 0 ? '<span class="adx-bar__seg adx-bar__seg--db" style="width:' + diskPct.toFixed(2) + '%"></span>' : '') +
          '</div>' +
          (volTotal > 0
            ? '<div class="adx-legend"><span>已用 <strong>' + esc(fmtBytes(volUsed)) + '</strong></span><span>剩余 <strong>' + esc(fmtBytes(volFree)) + '</strong></span><span>共 <strong>' + esc(fmtBytes(volTotal)) + '</strong></span></div>'
            : '') +
        '</div>' +
        '<div class="adx-storage">' +
          '<div class="adx-storage__top"><span>数据库文件构成' + (db.file ? ' · <code title="' + esc(db.file) + '">' + esc(db.file) + '</code>' : '') + '</span><strong>' + esc(fmtBytes(storageTotal)) + '</strong></div>' +
          '<div class="adx-bar" role="img" aria-label="' + esc(fileLabel) + '">' +
            (storageTotal > 0 ? '<span class="adx-bar__seg adx-bar__seg--db" style="width:' + dbPct.toFixed(2) + '%"></span><span class="adx-bar__seg adx-bar__seg--wal" style="width:' + walPct.toFixed(2) + '%"></span>' : '') +
          '</div>' +
          '<div class="adx-legend"><span><i class="adx-dot adx-dot--accent" aria-hidden="true"></i>主库 <strong>' + esc(fmtBytes(dbBytes)) + '</strong></span><span><i class="adx-dot adx-dot--wal" aria-hidden="true"></i>WAL <strong>' + esc(fmtBytes(walBytes)) + '</strong></span></div>' +
          '<p class="adx-storage__note">此条为主库与 WAL 的构成占比，相加恒为 100%，不代表磁盘容量；上方磁盘占用才是真实配额用量。</p>' +
        '</div>' +
      '</div>' +
    '</section>';

    var aiTotal = num(ai.total);
    var aiOk = num(ai.agent);
    var aiNone = num(ai.none);
    var aiOther = Math.max(0, aiTotal - aiOk - aiNone);
    var okRate = aiTotal ? pctText(aiOk, aiTotal) : '—';
    var deg = aiTotal ? Math.max(0, Math.min(360, (aiOk / aiTotal) * 360)) : 0;
    var convRow = function (label, count, dotClass) {
      return '<div class="adx-convrow"><span><i class="adx-dot ' + dotClass + '" aria-hidden="true"></i>' + esc(label) + '</span><strong>' + fmtNum(count) + ' <small>· ' + (aiTotal ? pctText(count, aiTotal) : '—') + '</small></strong></div>';
    };
    var aiCard = '<section class="adx-card adx-insight" aria-labelledby="adxAiTitle">' +
      cardHead('sparkles', 'adxAiTitle', 'AI 转化', '生成结果与调用时段', '') +
      '<div class="adx-card__body">' +
        '<div class="adx-conversion">' +
          '<div class="adx-donut' + (aiTotal ? '' : ' adx-donut--empty') + '" style="--adx-deg:' + deg.toFixed(2) + 'deg" role="img" aria-label="已生成 ' + esc(fmtNum(aiOk)) + ' 条，未生成 ' + esc(fmtNum(aiNone)) + ' 条，共 ' + esc(fmtNum(aiTotal)) + ' 条">' +
            '<div class="adx-donut__hole"><strong>' + esc(okRate) + '</strong><span>' + (aiTotal ? '已生成' : '暂无调用') + '</span></div>' +
          '</div>' +
          '<div class="adx-convlist">' +
            convRow('已生成', aiOk, 'adx-dot--accent') +
            convRow('未生成', aiNone, 'adx-dot--rest') +
            (aiOther ? convRow('其他来源', aiOther, 'adx-dot--rest') : '') +
            '<div class="adx-convmeta"><span>近 24 小时</span><strong>' + fmtNum(ai.last24h) + '</strong></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</section>';

    var insights = '<div class="adx-insights">' + svc + aiCard + '</div>';

    var recAudit = Array.isArray(d.recentAudit) ? d.recentAudit : A.audit;
    var recAi = Array.isArray(d.recentAi) ? d.recentAi : A.ai;
    var auditFeed = '<section class="adx-card adx-feedcard" aria-labelledby="adxRecentAuditTitle">' +
      cardHead('audit', 'adxRecentAuditTitle', '最近审计', '按时间倒序', '<button type="button" class="adx-btn adx-btn--link adx-push" data-adx-goto="audit">查看全部' + icon('arrowRight', 14) + '</button>', true) +
      '<div class="adx-feed">' + (recAudit.length ? recAudit.slice(0, RECENT_LIMIT).map(feedAuditRow).join('') : feedEmpty('暂无审计记录')) + '</div>' +
    '</section>';
    var aiFeed = '<section class="adx-card adx-feedcard" aria-labelledby="adxRecentAiTitle">' +
      cardHead('sparkles', 'adxRecentAiTitle', '最近 AI 调用', '按时间倒序', '<button type="button" class="adx-btn adx-btn--link adx-push" data-adx-goto="ai">查看全部' + icon('arrowRight', 14) + '</button>', true) +
      '<div class="adx-feed">' + (recAi.length ? recAi.slice(0, RECENT_LIMIT).map(feedAiRow).join('') : feedEmpty('暂无 AI 调用')) + '</div>' +
    '</section>';

    return pagehead('运行总览', '站点运行与用户数据的即时快照。', '') + kpis + insights + '<div class="adx-feeds">' + auditFeed + aiFeed + '</div>';
  }

  /* ---------- 用户 ---------- */
  function usersTabHtml() {
    var total = A.data && A.data.users ? num(A.data.users.total) : A.users.length;
    var note = countNote(total, A.users.length, '位');
    return pagehead('用户', '注册用户、学习摘要与云端状态。', note) +
      '<section class="adx-card adx-listcard" aria-label="用户列表">' +
        '<div class="adx-filters" role="search">' +
          '<label class="adx-search">' + icon('search', 16) + '<span class="adx-sr">搜索用户名</span><input id="adxUserSearch" type="search" placeholder="搜索用户名" autocomplete="off" value="' + esc(A.userQuery) + '"></label>' +
          '<label class="adx-selectwrap"><span class="adx-sr">用户状态筛选</span><select id="adxUserFilter" class="adx-select">' + userFilterOptions() + '</select></label>' +
          '<button type="button" id="adxUserClear" class="adx-btn adx-btn--link" data-adx-clear-users' + (isUserFiltered() ? '' : ' hidden') + '>清除筛选</button>' +
          '<span id="adxUserCount" class="adx-resultcount" aria-live="polite">显示 ' + fmtNum(filteredUsers().length) + ' / ' + fmtNum(A.users.length) + '</span>' +
        '</div>' +
        '<div id="adxUsersBody">' + usersBodyHtml() + '</div>' +
      '</section>';
  }
  function usersBodyHtml() {
    var list = filteredUsers();
    var loaded = A.users.length;
    if (!loaded) return emptyState('users', '还没有用户记录', '用户注册后会出现在这里。');
    if (!list.length) return emptyState('search', '没有匹配的用户', '试试更换关键词或状态筛选，或清除筛选查看全部用户。', 'data-adx-clear-users', '清除筛选');
    A.userPage = clampPage(A.userPage, list.length, PAGE_SIZE.users);
    var page = A.userPage;
    var start = (page - 1) * PAGE_SIZE.users;
    var rows = list.slice(start, start + PAGE_SIZE.users);
    var tbody = '';
    var cards = '';
    rows.forEach(function (u, i) {
      var key = userKey(u, start + i);
      var expanded = !!A.expanded[key];
      var name = userName(u);
      var detailT = 'adx-ud-t-' + page + '-' + i;
      var detailC = 'adx-ud-c-' + page + '-' + i;
      var expLabel = (expanded ? '收起 ' : '展开 ') + name + ' 的详情';
      var detail = userDetailHtml(u);
      tbody += '<tr class="adx-userrow' + (expanded ? ' is-open' : '') + '" data-adx-user-row="' + esc(key) + '">' +
        '<td><div class="adx-user">' + avatarHtml(name) + '<div class="adx-user__txt"><strong>' + esc(name) + '</strong><span>注册于 ' + esc(fmtTime(u.createdAt)) + '</span></div></div></td>' +
        '<td>' + summaryHtml(u) + '</td>' +
        '<td class="adx-num"><strong>' + fmtNum(u.aiCalls) + '</strong></td>' +
        '<td class="adx-num"><strong>' + fmtNum(u.activeSessions) + '</strong></td>' +
        '<td><time datetime="' + esc(isoTime(lastUserActivity(u))) + '" title="' + esc(fmtFull(lastUserActivity(u))) + '">' + esc(fmtTime(lastUserActivity(u))) + '</time></td>' +
        '<td class="adx-num"><button type="button" class="adx-rowtoggle" data-adx-user-toggle="' + esc(key) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="' + detailT + '" aria-label="' + esc(expLabel) + '">' + icon('chevronDown', 16) + '</button></td>' +
      '</tr>' +
      '<tr class="adx-expand" id="' + detailT + '"' + (expanded ? '' : ' hidden') + '><td colspan="6">' + detail + '</td></tr>';

      cards += '<article class="adx-rowcard adx-usercard" aria-label="' + esc(name) + '">' +
        '<div class="adx-rowcard__head">' +
          avatarHtml(name) +
          '<div class="adx-user__txt"><strong>' + esc(name) + '</strong><span>注册 ' + esc(fmtTime(u.createdAt)) + ' · 最近活动 ' + esc(fmtTime(lastUserActivity(u))) + '</span></div>' +
          '<button type="button" class="adx-rowtoggle" data-adx-user-toggle="' + esc(key) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="' + detailC + '" aria-label="' + esc(expLabel) + '">' + icon('chevronDown', 16) + '</button>' +
        '</div>' +
        '<div class="adx-rowcard__summary">' + summaryHtml(u) + '</div>' +
        '<div class="adx-usercard__meta"><span><small>AI 调用</small><strong>' + fmtNum(u.aiCalls) + '</strong></span><span><small>活跃会话</small><strong>' + fmtNum(u.activeSessions) + '</strong></span><span><small>状态版本</small><strong>' + (num(u.version) > 0 ? 'v' + fmtNum(u.version) : '尚无状态') + '</strong></span></div>' +
        '<div class="adx-userdetail" id="' + detailC + '"' + (expanded ? '' : ' hidden') + '>' + detail + '</div>' +
      '</article>';
    });

    var table = '<div class="adx-desk"><div class="adx-tablewrap"><table class="adx-table adx-usertable">' +
      '<colgroup><col class="adx-col-user"><col class="adx-col-learn"><col class="adx-col-num"><col class="adx-col-num"><col class="adx-col-time"><col class="adx-col-toggle"></colgroup>' +
      '<thead><tr><th scope="col">用户</th><th scope="col">学习摘要</th><th scope="col" class="adx-num">AI 调用</th><th scope="col" class="adx-num">活跃会话</th><th scope="col">最近活动</th><th scope="col" class="adx-num"><span class="adx-sr">详情</span></th></tr></thead>' +
      '<tbody>' + tbody + '</tbody></table></div></div>';
    var cardList = '<div class="adx-mob"><div class="adx-cards">' + cards + '</div></div>';
    return table + cardList + paginationHtml('users', list.length, page, PAGE_SIZE.users, '位用户');
  }
  function updateUsersChrome() {
    var clear = root.querySelector('#adxUserClear');
    if (clear) clear.hidden = !isUserFiltered();
    var count = root.querySelector('#adxUserCount');
    if (count) count.textContent = '显示 ' + fmtNum(filteredUsers().length) + ' / ' + fmtNum(A.users.length);
  }
  function renderUsersBody(refocus) {
    var el = root.querySelector('#adxUsersBody');
    if (!el) return;
    el.innerHTML = usersBodyHtml();
    updateUsersChrome();
    if (refocus) refocusBodyControl('users');
  }
  function clearUserFilters() {
    A.userQuery = '';
    A.userFilter = 'all';
    A.userPage = 1;
    var s = root.querySelector('#adxUserSearch');
    var f = root.querySelector('#adxUserFilter');
    if (s) s.value = '';
    if (f) f.value = 'all';
    renderUsersBody(false);
    if (s) s.focus();
  }

  /* ---------- 审计 ---------- */
  function auditTabHtml() {
    var total = A.data && A.data.audit ? num(A.data.audit.total) : A.audit.length;
    var note = countNote(total, A.audit.length, '条');
    return pagehead('审计', '登录与状态变更记录，按动作、用户或详情检索。', note) +
      '<section class="adx-card adx-listcard" aria-label="审计记录">' +
        '<div class="adx-filters" role="search">' +
          '<label class="adx-search">' + icon('search', 16) + '<span class="adx-sr">搜索用户或详情</span><input id="adxAuditSearch" type="search" placeholder="搜索用户、详情或 IP" autocomplete="off" value="' + esc(A.auditQuery) + '"></label>' +
          '<label class="adx-selectwrap"><span class="adx-sr">动作筛选</span><select id="adxAuditFilter" class="adx-select">' + auditFilterOptions() + '</select></label>' +
          '<button type="button" id="adxAuditClear" class="adx-btn adx-btn--link" data-adx-clear-audit' + (isAuditFiltered() ? '' : ' hidden') + '>清除筛选</button>' +
          '<span id="adxAuditCount" class="adx-resultcount" aria-live="polite">显示 ' + fmtNum(filteredAudit().length) + ' / ' + fmtNum(A.audit.length) + '</span>' +
        '</div>' +
        '<div id="adxAuditBody">' + auditBodyHtml() + '</div>' +
      '</section>';
  }
  function auditBodyHtml() {
    var list = filteredAudit();
    if (!A.audit.length) return emptyState('audit', '还没有审计记录', '登录、注册与状态变更发生后会记录在这里。');
    if (!list.length) return emptyState('search', '没有匹配的审计记录', '试试更换动作、关键词，或清除筛选查看全部记录。', 'data-adx-clear-audit', '清除筛选');
    A.auditPage = clampPage(A.auditPage, list.length, PAGE_SIZE.audit);
    var page = A.auditPage;
    var start = (page - 1) * PAGE_SIZE.audit;
    var rows = list.slice(start, start + PAGE_SIZE.audit);
    var tbody = '';
    var cards = '';
    rows.forEach(function (x) {
      var info = actionInfo(x.action);
      var actor = actorDisplay(x.actor);
      var detail = x.detail ? String(x.detail) : '—';
      var ip = maskIp(x.ip);
      tbody += '<tr class="adx-rowplain">' +
        '<td class="adx-nowrap"><time datetime="' + esc(isoTime(x.at)) + '" title="' + esc(fmtFull(x.at)) + '">' + esc(fmtTime(x.at)) + '</time></td>' +
        '<td><span class="adx-actor">' + avatarHtml(actor.name, true) + actorHtml(actor, false) + '</span></td>' +
        '<td>' + tag(info.label, info.tone) + '</td>' +
        '<td class="adx-detailcell">' + esc(detail) + '</td>' +
        '<td class="adx-ipcell"><code>' + esc(ip) + '</code></td>' +
      '</tr>';
      cards += '<article class="adx-rowcard adx-logcard" aria-label="' + esc(actor.name) + ' ' + esc(info.label) + '">' +
        '<div class="adx-logcard__head">' + tag(info.label, info.tone) + '<time datetime="' + esc(isoTime(x.at)) + '" title="' + esc(fmtFull(x.at)) + '">' + esc(fmtTime(x.at)) + '</time></div>' +
        '<div class="adx-actor">' + avatarHtml(actor.name, true) + actorHtml(actor, true) + '</div>' +
        '<p class="adx-logcard__detail">' + esc(detail) + '</p>' +
        '<div class="adx-logcard__foot"><span>来源 IP · 已脱敏</span><code>' + esc(ip) + '</code></div>' +
      '</article>';
    });
    var table = '<div class="adx-desk"><div class="adx-tablewrap"><table class="adx-table adx-audittable">' +
      '<colgroup><col class="adx-col-at"><col class="adx-col-actor"><col class="adx-col-action"><col class="adx-col-detail"><col class="adx-col-ip"></colgroup>' +
      '<thead><tr><th scope="col">时间</th><th scope="col">用户</th><th scope="col">动作</th><th scope="col">详情</th><th scope="col">来源 IP · 已脱敏</th></tr></thead>' +
      '<tbody>' + tbody + '</tbody></table></div></div>';
    var cardList = '<div class="adx-mob"><div class="adx-cards">' + cards + '</div></div>';
    return table + cardList + paginationHtml('audit', list.length, page, PAGE_SIZE.audit, '条记录');
  }
  function updateAuditChrome() {
    var clear = root.querySelector('#adxAuditClear');
    if (clear) clear.hidden = !isAuditFiltered();
    var count = root.querySelector('#adxAuditCount');
    if (count) count.textContent = '显示 ' + fmtNum(filteredAudit().length) + ' / ' + fmtNum(A.audit.length);
  }
  function renderAuditBody(refocus) {
    var el = root.querySelector('#adxAuditBody');
    if (!el) return;
    el.innerHTML = auditBodyHtml();
    updateAuditChrome();
    if (refocus) refocusBodyControl('audit');
  }
  function clearAuditFilters() {
    A.auditQuery = '';
    A.auditFilter = 'all';
    A.auditPage = 1;
    var s = root.querySelector('#adxAuditSearch');
    var f = root.querySelector('#adxAuditFilter');
    if (s) s.value = '';
    if (f) f.value = 'all';
    renderAuditBody(false);
    if (s) s.focus();
  }

  /* ---------- AI ---------- */
  function aiTabHtml() {
    var total = A.data && A.data.ai ? num(A.data.ai.total) : A.ai.length;
    var note = countNote(total, A.ai.length, '条');
    return pagehead('AI 调用', '生成结果、模型与调用原因。', note) +
      '<section class="adx-card adx-listcard" aria-label="AI 调用记录">' +
        '<div class="adx-filters" role="search">' +
          '<label class="adx-search">' + icon('search', 16) + '<span class="adx-sr">搜索用户、模型或原因</span><input id="adxAiSearch" type="search" placeholder="搜索用户、模型或原因" autocomplete="off" value="' + esc(A.aiQuery) + '"></label>' +
          '<label class="adx-selectwrap"><span class="adx-sr">生成结果筛选</span><select id="adxAiFilter" class="adx-select">' + aiFilterOptions() + '</select></label>' +
          '<button type="button" id="adxAiClear" class="adx-btn adx-btn--link" data-adx-clear-ai' + (isAiFiltered() ? '' : ' hidden') + '>清除筛选</button>' +
          '<span id="adxAiCount" class="adx-resultcount" aria-live="polite">显示 ' + fmtNum(filteredAi().length) + ' / ' + fmtNum(A.ai.length) + '</span>' +
        '</div>' +
        '<div id="adxAiBody">' + aiBodyHtml() + '</div>' +
      '</section>';
  }
  function aiBodyHtml() {
    var list = filteredAi();
    if (!A.ai.length) return emptyState('sparkles', '还没有 AI 调用', '用户触发 AI 生成后，记录会出现在这里。');
    if (!list.length) return emptyState('search', '没有匹配的 AI 调用', '试试更换结果筛选、关键词，或清除筛选查看全部记录。', 'data-adx-clear-ai', '清除筛选');
    A.aiPage = clampPage(A.aiPage, list.length, PAGE_SIZE.ai);
    var page = A.aiPage;
    var start = (page - 1) * PAGE_SIZE.ai;
    var rows = list.slice(start, start + PAGE_SIZE.ai);
    var tbody = '';
    var cards = '';
    rows.forEach(function (x) {
      var info = sourceInfo(x.source);
      var user = x.user ? String(x.user) : '未知用户';
      var model = x.model ? String(x.model) : '—';
      var reason = x.reason ? String(x.reason) : '—';
      tbody += '<tr class="adx-rowplain">' +
        '<td class="adx-nowrap"><time datetime="' + esc(isoTime(x.at)) + '" title="' + esc(fmtFull(x.at)) + '">' + esc(fmtTime(x.at)) + '</time></td>' +
        '<td><span class="adx-actor">' + avatarHtml(user, true) + '<span>' + esc(user) + '</span></span></td>' +
        '<td>' + tag(info.label, info.tone) + '</td>' +
        '<td><code class="adx-model">' + esc(model) + '</code></td>' +
        '<td class="adx-detailcell">' + esc(reason) + '</td>' +
      '</tr>';
      cards += '<article class="adx-rowcard adx-aicard" aria-label="' + esc(user) + ' ' + esc(info.label) + '">' +
        '<div class="adx-logcard__head">' + tag(info.label, info.tone) + '<time datetime="' + esc(isoTime(x.at)) + '" title="' + esc(fmtFull(x.at)) + '">' + esc(fmtTime(x.at)) + '</time></div>' +
        '<div class="adx-actor">' + avatarHtml(user, true) + '<strong>' + esc(user) + '</strong></div>' +
        '<p class="adx-aicard__reason">' + esc(reason) + '</p>' +
        '<div class="adx-logcard__foot"><span>模型</span><code class="adx-model">' + esc(model) + '</code></div>' +
      '</article>';
    });
    var table = '<div class="adx-desk"><div class="adx-tablewrap"><table class="adx-table adx-aitable">' +
      '<colgroup><col class="adx-col-at"><col class="adx-col-actor"><col class="adx-col-action"><col class="adx-col-model"><col class="adx-col-detail"></colgroup>' +
      '<thead><tr><th scope="col">时间</th><th scope="col">用户</th><th scope="col">结果</th><th scope="col">模型</th><th scope="col">原因</th></tr></thead>' +
      '<tbody>' + tbody + '</tbody></table></div></div>';
    var cardList = '<div class="adx-mob"><div class="adx-cards">' + cards + '</div></div>';
    return table + cardList + paginationHtml('ai', list.length, page, PAGE_SIZE.ai, '条记录');
  }
  function updateAiChrome() {
    var clear = root.querySelector('#adxAiClear');
    if (clear) clear.hidden = !isAiFiltered();
    var count = root.querySelector('#adxAiCount');
    if (count) count.textContent = '显示 ' + fmtNum(filteredAi().length) + ' / ' + fmtNum(A.ai.length);
  }
  function renderAiBody(refocus) {
    var el = root.querySelector('#adxAiBody');
    if (!el) return;
    el.innerHTML = aiBodyHtml();
    updateAiChrome();
    if (refocus) refocusBodyControl('ai');
  }
  function clearAiFilters() {
    A.aiQuery = '';
    A.aiFilter = 'all';
    A.aiPage = 1;
    var s = root.querySelector('#adxAiSearch');
    var f = root.querySelector('#adxAiFilter');
    if (s) s.value = '';
    if (f) f.value = 'all';
    renderAiBody(false);
    if (s) s.focus();
  }

  /* ---------- 交互 ---------- */
  function visible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    if (typeof el.offsetParent !== 'undefined' && el.offsetParent === null) return false;
    return true;
  }
  function refocusBodyControl(key) {
    var active = root.querySelector('.adx-page[data-adx-key="' + key + '"][aria-current="page"]');
    if (active && visible(active)) { active.focus(); return; }
    var tab = root.querySelector('[data-adx-tab="' + (key === 'users' ? 'users' : key) + '"]');
    if (tab) tab.focus();
  }
  function switchTab(tab, focusTab) {
    if (!tab || ['overview', 'users', 'audit', 'ai'].indexOf(tab) < 0) return;
    if (A.tab === tab) {
      if (focusTab) {
        var current = root.querySelector('[data-adx-tab="' + tab + '"]');
        if (current) current.focus();
      }
      return;
    }
    A.tab = tab;
    updateToolbar();
    renderMain();
    if (focusTab) {
      var btn = root.querySelector('[data-adx-tab="' + tab + '"]');
      if (btn) btn.focus();
    }
  }
  function setPage(key, page) {
    if (key === 'users') {
      A.userPage = Math.max(1, Math.floor(num(page)));
      renderUsersBody(true);
    } else if (key === 'audit') {
      A.auditPage = Math.max(1, Math.floor(num(page)));
      renderAuditBody(true);
    } else if (key === 'ai') {
      A.aiPage = Math.max(1, Math.floor(num(page)));
      renderAiBody(true);
    }
  }
  function toggleUser(key) {
    if (key == null) return;
    if (A.expanded[key]) delete A.expanded[key];
    else A.expanded[key] = true;
    renderUsersBody(false);
    var buttons = root.querySelectorAll('[data-adx-user-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].getAttribute('data-adx-user-toggle') === key && visible(buttons[i])) {
        buttons[i].focus();
        break;
      }
    }
  }
  function toggleTokenVisibility() {
    var input = root.querySelector('#adxToken');
    var btn = root.querySelector('#adxToggleToken');
    if (!input || !btn || input.disabled) return;
    var showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.setAttribute('aria-label', showing ? '显示口令' : '隐藏口令');
    btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
    btn.innerHTML = showing ? icon('eye', 18) : icon('eyeOff', 18);
  }

  root.addEventListener('submit', function (e) {
    var form = e.target.closest ? e.target.closest('#adxLoginForm') : null;
    if (!form) return;
    submitLogin(e);
  });
  root.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var btn = t.closest('button');
    if (btn && root.contains(btn)) {
      if (btn.id === 'adxToggleToken') { toggleTokenVisibility(); return; }
      if (btn.id === 'adxRefresh') { loadAll(!A.loaded); return; }
      if (btn.id === 'adxLogout') { logout(); return; }
      if (btn.hasAttribute('data-adx-tab')) { switchTab(btn.getAttribute('data-adx-tab'), false); return; }
      if (btn.hasAttribute('data-adx-goto')) { switchTab(btn.getAttribute('data-adx-goto'), true); return; }
      if (btn.hasAttribute('data-adx-retry')) { loadAll(!A.loaded); return; }
      if (btn.hasAttribute('data-adx-clear-users')) { clearUserFilters(); return; }
      if (btn.hasAttribute('data-adx-clear-audit')) { clearAuditFilters(); return; }
      if (btn.hasAttribute('data-adx-clear-ai')) { clearAiFilters(); return; }
      if (btn.hasAttribute('data-adx-page')) { setPage(btn.getAttribute('data-adx-key'), parseInt(btn.getAttribute('data-adx-page'), 10)); return; }
      if (btn.hasAttribute('data-adx-user-toggle')) { toggleUser(btn.getAttribute('data-adx-user-toggle')); return; }
      return;
    }
    var row = t.closest('tr[data-adx-user-row]');
    if (row) toggleUser(row.getAttribute('data-adx-user-row'));
  });
  root.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'adxUserSearch') { A.userQuery = t.value; A.userPage = 1; renderUsersBody(false); }
    else if (t.id === 'adxAuditSearch') { A.auditQuery = t.value; A.auditPage = 1; renderAuditBody(false); }
    else if (t.id === 'adxAiSearch') { A.aiQuery = t.value; A.aiPage = 1; renderAiBody(false); }
  });
  root.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'adxUserFilter') { A.userFilter = t.value; A.userPage = 1; renderUsersBody(false); }
    else if (t.id === 'adxAuditFilter') { A.auditFilter = t.value; A.auditPage = 1; renderAuditBody(false); }
    else if (t.id === 'adxAiFilter') { A.aiFilter = t.value; A.aiPage = 1; renderAiBody(false); }
  });
  root.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var tab = t.closest('[data-adx-tab]');
    if (!tab) return;
    var key = e.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-adx-tab]'));
    var idx = tabs.indexOf(tab);
    if (idx < 0) return;
    e.preventDefault();
    if (key === 'ArrowLeft') idx = (idx - 1 + tabs.length) % tabs.length;
    else if (key === 'ArrowRight') idx = (idx + 1) % tabs.length;
    else if (key === 'Home') idx = 0;
    else if (key === 'End') idx = tabs.length - 1;
    switchTab(tabs[idx].getAttribute('data-adx-tab'), true);
  });

  /* ---------- 对外契约 ---------- */
  function paint() {
    if (!A.token) {
      if (A.view !== 'gate' || !root.querySelector('#adxLoginForm')) renderGate();
      return;
    }
    ensureShell();
    updateToolbar();
    renderBanner();
    renderMain();
    if (!A.loaded && !A.loading) loadAll(true);
  }
  RENDERERS.admin = paint;
  window.__yanbianAdminRefresh = function () {
    if (A.token) loadAll(false);
    else paint();
  };
})();
