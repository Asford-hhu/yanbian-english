/* admin.js —— 侧边栏管理面板（只读，独立管理员口令） */
(function () {
  'use strict';
  var Y = window.__YANBIAN__;
  if (!Y) return;
  var RENDERERS = Y.RENDERERS;
  var STORE_KEY = 'yansbian_admin_token';
  var API = String(window.YANBIAN_API_BASE || '').trim().replace(/\/+$/, '');
  if (!API && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) API = 'http://127.0.0.1:3001';
  try {
    var qApi = new URLSearchParams(location.search).get('api');
    if (qApi) API = qApi.trim().replace(/\/+$/, '');
  } catch (e) {}
  var A = { token: '', loading: false, loaded: false, data: null, users: [], audit: [], ai: [], error: '' };
  try { A.token = sessionStorage.getItem(STORE_KEY) || localStorage.getItem(STORE_KEY) || ''; } catch (e) {}

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtTime(ms) {
    if (!ms) return '—';
    var d = new Date(ms);
    return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function fmtBytes(n) {
    n = Number(n || 0);
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  function fmtNum(n) { return Number(n || 0).toLocaleString('zh-CN'); }
  function actionLabel(a) {
    return ({ register: '注册', login: '登录', login_failed: '登录失败', logout: '登出', 'state.save': '保存状态' })[a] || a;
  }
  function request(path) {
    return fetch(API + path, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { authorization: 'Bearer ' + A.token }
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!res.ok) {
          var e = new Error((j && j.error && j.error.message) || ('请求失败 ' + res.status));
          e.status = res.status; e.code = j && j.error && j.error.code; throw e;
        }
        return j;
      });
    });
  }
  function setToken(token, remember) {
    A.token = token;
    try {
      sessionStorage.setItem(STORE_KEY, token);
      if (remember) localStorage.setItem(STORE_KEY, token); else localStorage.removeItem(STORE_KEY);
    } catch (e) {}
  }
  function clearToken() {
    A.token = ''; A.loaded = false; A.data = null; A.error = '';
    try { sessionStorage.removeItem(STORE_KEY); localStorage.removeItem(STORE_KEY); } catch (e) {}
  }
  function load() {
    if (!A.token || A.loading) return;
    A.loading = true; A.error = '';
    paint();
    Promise.all([
      request('/api/admin/overview'),
      request('/api/admin/users?limit=60'),
      request('/api/admin/audit?limit=80'),
      request('/api/admin/ai?limit=30')
    ]).then(function (r) {
      A.data = r[0]; A.users = r[1].users || []; A.audit = r[2].logs || []; A.ai = r[3].reports || [];
      A.loaded = true;
    }).catch(function (err) {
      if (err && err.status === 401) {
        clearToken();
        A.error = '管理口令无效，请重新输入。';
      } else {
        A.error = err && err.message ? err.message : '无法连接管理接口';
      }
    }).then(function () {
      A.loading = false; paint();
    });
  }
  function loginHtml() {
    return '' +
      '<div class="adm adm--login">' +
      '<div class="adm-login-card">' +
      '<div class="adm-login-eyebrow">YANBIAN · ADMIN</div>' +
      '<h2>管理面板</h2>' +
      '<p>查看站点运行数据与用户活动概览。只读，不影响学习功能。</p>' +
      '<form id="admLoginForm" class="adm-form">' +
      '<label class="adm-label" for="admToken">管理员口令</label>' +
      '<input class="adm-input" id="admToken" type="password" autocomplete="current-password" placeholder="输入 ADMIN_TOKEN" required>' +
      '<label class="adm-check"><input type="checkbox" id="admRemember"> 记住本机</label>' +
      '<div class="adm-error" id="admLoginError">' + esc(A.error) + '</div>' +
      '<button class="adm-btn adm-btn--primary" type="submit">进入面板</button>' +
      '</form>' +
      '<p class="adm-note">口令保存在本页会话中，不写入普通学习数据。若未设置 <code>ADMIN_TOKEN</code>，请先在 Railway 环境变量中配置。</p>' +
      '</div></div>';
  }
  function kpi(label, value, sub) {
    return '<div class="adm-kpi"><div class="adm-kpi__label">' + esc(label) + '</div><div class="adm-kpi__value">' + value + '</div>' + (sub ? '<div class="adm-kpi__sub">' + esc(sub) + '</div>' : '') + '</div>';
  }
  function table(headers, rows) {
    return '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' +
      headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  }
  function dashHtml() {
    var d = A.data;
    if (!d) return '<div class="adm-loading">正在读取管理数据…</div>';
    var html = '' +
      '<div class="adm">' +
      '<div class="adm-bar">' +
      '<div><div class="adm-eyebrow">YANBIAN · ADMIN</div><h2>运行数据</h2><p>只读概览 · 更新于 ' + esc(fmtTime(d.generatedAt)) + '</p></div>' +
      '<div class="adm-bar__actions"><button class="adm-btn" id="admRefresh" type="button"' + (A.loading ? ' disabled' : '') + '>' + (A.loading ? '刷新中…' : '刷新') + '</button><button class="adm-btn" id="admLogout" type="button">退出</button></div>' +
      '</div>' +
      (A.error ? '<div class="adm-error adm-error--block">' + esc(A.error) + '</div>' : '') +
      '<div class="adm-kpis">' +
      kpi('注册用户', fmtNum(d.users.total), '今日新增 ' + fmtNum(d.users.newToday) + ' · 7 日活跃 ' + fmtNum(d.users.active7d)) +
      kpi('云端状态', fmtNum(d.states.total), '平均 ' + fmtBytes(d.states.avgBytes) + ' · 最大版本 v' + fmtNum(d.states.maxVersion)) +
      kpi('AI 调用', fmtNum(d.ai.total), '成功 ' + fmtNum(d.ai.agent) + ' · 未生成 ' + fmtNum(d.ai.none) + ' · 24h ' + fmtNum(d.ai.last24h)) +
      kpi('会话', fmtNum(d.sessions.active) + ' 活跃', '累计 ' + fmtNum(d.sessions.total) + ' 个会话') +
      '</div>' +
      '<div class="adm-meta">服务 ' + esc(d.service.name) + ' · ' + esc(d.service.env) + ' · 运行 ' + esc(Math.round(d.service.uptimeSec / 60)) + ' 分钟　|　数据库 ' + esc(d.db.file) + ' · ' + fmtBytes(d.db.sizeBytes) + ' · WAL ' + fmtBytes(d.db.walBytes) + '</div>';

    html += '<section class="adm-section"><h3>用户</h3>';
    if (!A.users.length) html += '<div class="adm-empty">暂无用户</div>';
    else {
      html += table(['用户', '注册', '状态', '学习摘要', 'AI', '活跃会话', '最近会话'], A.users.map(function (u) {
        var s = u.summary || {};
        return '<tr><td><strong>' + esc(u.username) + '</strong><div class="adm-sub">' + esc(u.id.slice(0, 8)) + '…</div></td>' +
          '<td>' + esc(fmtTime(u.createdAt)) + '</td>' +
          '<td>v' + fmtNum(u.version) + '<div class="adm-sub">' + esc(fmtBytes(u.bytes)) + '</div></td>' +
          '<td>打卡 ' + fmtNum(s.checkins) + ' · 错题 ' + fmtNum(s.mistakes) + ' · 生词 ' + fmtNum(s.vocabSaved) + ' · 记背 ' + fmtNum(s.vocabMarked) + ' · 练习 ' + fmtNum(s.practice) + '</td>' +
          '<td>' + fmtNum(u.aiCalls) + '</td>' +
          '<td>' + fmtNum(u.activeSessions) + '</td>' +
          '<td>' + esc(fmtTime(u.lastSessionAt)) + '</td></tr>';
      }));
    }
    html += '</section>';

    html += '<section class="adm-section"><h3>最近审计</h3>';
    if (!A.audit.length) html += '<div class="adm-empty">暂无审计记录</div>';
    else {
      html += table(['时间', '用户', '动作', '详情', '来源'], A.audit.map(function (x) {
        return '<tr><td>' + esc(fmtTime(x.at)) + '</td><td>' + esc(x.actor) + '</td><td><span class="adm-tag">' + esc(actionLabel(x.action)) + '</span></td><td>' + esc(x.detail || '—') + '</td><td>' + esc(x.ip || '—') + '</td></tr>';
      }));
    }
    html += '</section>';

    html += '<section class="adm-section"><h3>最近 AI 调用</h3>';
    if (!A.ai.length) html += '<div class="adm-empty">暂无 AI 调用</div>';
    else {
      html += table(['时间', '用户', '来源', '模型', '原因'], A.ai.map(function (x) {
        return '<tr><td>' + esc(fmtTime(x.at)) + '</td><td>' + esc(x.user || '—') + '</td><td><span class="adm-tag ' + (x.source === 'agent' ? 'adm-tag--ok' : '') + '">' + esc(x.source) + '</span></td><td>' + esc(x.model || '—') + '</td><td>' + esc(x.reason || '—') + '</td></tr>';
      }));
    }
    html += '</section></div>';
    return html;
  }
  function paint() {
    var root = document.getElementById('view-admin');
    if (!root) return;
    if (!API) {
      root.innerHTML = '<div class="adm adm--login"><div class="adm-login-card"><div class="adm-login-eyebrow">YANBIAN · ADMIN</div><h2>管理面板</h2><p>未配置后端地址 <code>YANBIAN_API_BASE</code>。</p></div></div>';
      return;
    }
    if (!A.token) {
      root.innerHTML = loginHtml();
      var form = root.querySelector('#admLoginForm');
      if (form) form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var input = root.querySelector('#admToken');
        var token = input ? input.value.trim() : '';
        if (!token) return;
        setToken(token, !!(root.querySelector('#admRemember') && root.querySelector('#admRemember').checked));
        A.loaded = false; A.data = null; A.error = '';
        paint(); load();
      });
      return;
    }
    root.innerHTML = dashHtml();
    var refresh = root.querySelector('#admRefresh');
    if (refresh) refresh.addEventListener('click', function () { A.loaded = false; load(); });
    var logout = root.querySelector('#admLogout');
    if (logout) logout.addEventListener('click', function () { clearToken(); paint(); });
    if (!A.loaded && !A.loading) load();
  }
  RENDERERS.admin = paint;
  window.__yanbianAdminRefresh = load;
})();
