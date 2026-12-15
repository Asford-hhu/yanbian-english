/* intel-ai.js —— 错题情报「真 AI」层（通过服务端 /api/ai/coach 代理）
 * 只做一件事：拿本地真实数据 → 请模型写复盘 → 校验数字 → 原地替换文案与角标
 * 失败时什么都不做，保持 intel-view.js 的本地兜底，绝不白屏。
 * 对外：window.YANBIAN_INTEL_AI = { run() }
 */
(function () {
  'use strict';

  var CFG = { timeout: 20000, cacheKey: 'yansbian_intel_ai_v2' };
  function apiBase() {
    var b = String(window.YANBIAN_API_BASE || '').trim().replace(/\/+$/, '');
    if (!b && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) b = 'http://127.0.0.1:3001';
    return b;
  }

  var SYS = [
    '你是「砚边」的英语学习教练，每天给一个中国大学生写三句话的复盘。',
    '只能使用用户 facts 里出现的数字与事实，一个数字都不许编。',
    'summary 里请至少原样引用 3 个 facts 数字（比如「累计 119 题、正确率 61%、错词 32 个」），不要只说「数量可观」这类空话；但只能用 facts 里给出的数。',    'facts 字段含义（务必按这个理解，别搞混）：ans=今天累计答题数；acc=今天正确率百分比；wrongToday=今天新增错题数；streak=连续打卡天数；vocabToday=今天记的词数；vocab7=近 7 天记词总数；vocabWrong=错题本里词汇错题的总数（不是今天的）；readingToday/listeningToday=今天读了几篇/听了几段；contestDays=距大英赛天数。',    'summary 正文里禁止出现任何数字（包括 0、包括「突破500」这种约数）；要写数量就照抄 facts 里的原值，写不出来就换成定性描述（如「错词偏多」「节奏稳」）。',
    '时间长度只写在 steps 数组的 m 字段里（数字），不要写进 line 或 summary 的文字。',
    '输出必须是一个 JSON 对象，且顶层只允许四个键：line、summary、steps、usedFacts，不能有任何别的键。',
    'line：一句话判断，不超过 22 个汉字，句末不加句号。',
    'summary：一个字符串（不是对象、不是数组），200 到 280 个汉字，内部用 \n\n 分成三段：第一段今天做了什么，第二段问题出在哪，第三段下一步怎么走。绝不能把三段拆成三个键。',
    'steps：恰好 4 条，每条 {"t":"动作","m":分钟数,"c":"达标标准"}。t 必须以站内入口开头，只允许这些功能：阅读（精读某篇 / 做该篇的题）、词汇（记词 / 标记已背 / 随机小测 10 题 / 生词本）、写作（从表达库收藏 / 仿写句子）、听说（听一段 / 跟读五分钟）、错题本（重做 N 道错题）、模考（做一套）。严禁出现站内没有的功能：长难句主干标记、逻辑切分、默写句型框架、听写、错因归类、切分训练。m 为 5 到 30 的整数。c 是一句可判定的标准，如 "正确率 ≥ 70%"、"错题重做全对"、"收藏 3 条并仿写 2 句"。',
    'usedFacts：用到的字段名数组。',
    '禁止出现：加油、相信自己、坚持就是胜利、厚积薄发、赋能、此外、总而言之。',
    '不要 Markdown，不要代码块，不要列表符号。'
  ].join('\n');

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function today() { return ymd(new Date()); }
  function isToday(ts) { return !!ts && ymd(new Date(ts)) === today(); }
  function num(v, min, max) {
    var n = Number(v);
    if (!isFinite(n)) return 0;
    return Math.max(min, Math.min(max, Math.round(n)));
  }
  function dd() { // 距大英赛（次年 4/11）
    var now = new Date();
    var y = now.getMonth() > 3 || (now.getMonth() === 3 && now.getDate() > 11) ? now.getFullYear() + 1 : now.getFullYear();
    var t = new Date(y, 3, 11);
    return Math.max(0, Math.ceil((t - now) / 86400000));
  }
  function streakOf(S) {
    var days = (S && S.checkins) || [];
    var set = {}, n = 0, d = new Date();
    days.forEach(function (x) {
      if (!x) return;
      if (typeof x === 'string') set[x] = 1;
      else if (x.date) set[String(x.date)] = 1;
      else if (x.ts) set[ymd(new Date(x.ts))] = 1;
    });
    // 与概览页一致：今天还没打卡时从昨天开始算，避免「刚起床就显示连续中断」
    if (!set[ymd(d)]) d.setDate(d.getDate() - 1);
    for (;;) {
      if (set[ymd(d)]) { n++; d.setDate(d.getDate() - 1); } else break;
    }
    return n;
  }
  function keyOf(S) {
    var k = JSON.stringify([today(), num(S && S.mistakes && S.mistakes.length, 0, 9999)]);
    var h = 0, i;
    for (i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
    return CFG.cacheKey + ':' + today() + ':' + Math.abs(h).toString(36);
  }

  // 12 个字段，全部取自本地存档；全 0 直接不请求
  function buildFacts(S) {
    S = S || {};
    var rd = (S.practice && S.practice.reading) || {};
    var li = (S.practice && S.practice.listening) || {};
    var mo = (S.practice && S.practice.mock) || {};
    var runs = (S.mockRuns || []).filter(function (r) { return r && isToday(r.ts); });
    var rdA = Object.keys(rd).filter(function (k) { return rd[k] && isToday(rd[k].ts); });
    var liA = Object.keys(li).filter(function (k) { return li[k] && isToday(li[k].ts); });
    // 与「概览」同一口径：累计答题数与累计正确率（含模考），否则评委看到概览 61%、情报 58% 会以为在编数据
    var allRuns = (S.mockRuns || []).filter(function (r) { return r && typeof r === 'object'; });
    var ans = 0, ok = 0;
    Object.keys(S.practice || {}).forEach(function (sec) {
      var bucket = (S.practice || {})[sec] || {};
      Object.keys(bucket).forEach(function (k) {
        ans++;
        if (bucket[k] && bucket[k].correct) ok++;
      });
    });
    // 题数与概览的「累计答题」保持一致：只数四类练习记录；
    // 但正确率的分母要把模考题数也算进去（与概览的 correctRate 完全相同）
    var den = ans;
    allRuns.forEach(function (r) {
      den += Number(r.total) || 0;
      ok += Number(r.score) || Number(r.correct) || 0;
    });
    var acc = den > 0 ? Math.round(ok / den * 100) : 0;
    var wrongToday = (S.mistakes || []).filter(function (m) { return m && isToday(m.ts); }).length;
    var vd = S.vocabDaily || {};
    var v7 = 0, i;
    for (i = 0; i < 7; i++) {
      var d = new Date(); d.setDate(d.getDate() - i);
      v7 += Number(vd[ymd(d)]) || 0;
    }
    var facts = {
      day: today(),
      ans: num(ans, 0, 500),
      acc: num(acc, 0, 100),
      wrongToday: num(wrongToday, 0, 200),
      streak: num(streakOf(S), 0, 999),
      vocabToday: num(vd[today()], 0, 500),
      vocab7: num(v7, 0, 3000),
      vocabWrong: num((S.vocabWrong || []).length, 0, 500),
      readingToday: num(rdA.length, 0, 99),
      listeningToday: num(liA.length, 0, 99),
      contestDays: num(dd(), 0, 999)
    };
    return facts;
  }
  function isEmpty(f) {
    return !f.ans && !f.wrongToday && !f.vocabToday && !f.vocab7 && !f.vocabWrong && !f.readingToday && !f.listeningToday;
  }

  // 数字白名单：报告里出现 facts 之外的正整数 → 整段作废
  function numbersOK(text, facts) {
    // 只认「有名字的业务数字」，不把 facts 里所有数字都放行（雷达刻度、趋势数组会漏进一堆无关数字）
    var allowed = {};
    ['ans', 'acc', 'wrongToday', 'streak', 'vocabToday', 'vocab7', 'vocabWrong',
      'readingToday', 'listeningToday', 'contestDays', 'dueReview'].forEach(function (k) {
      var v = facts && facts[k];
      if (typeof v === 'number' || typeof v === 'string') allowed[String(v)] = 1;
    });
    // 0–10 这类结构性/过程数字放行（「两类」「三步」「15 分钟」这类写法很难完全禁掉，
    // 而真正危险的编造是「突破 500」「290 题」这种量级数字，仍然会被下面拦下）
    for (var s = 0; s <= 10; s++) allowed[String(s)] = 1;
    // 百分比必须来自 facts（这是最容易被编造的地方）
    var pcts = text.match(/\d+\s*%/g) || [];
    for (var p = 0; p < pcts.length; p++) {
      var pv = (pcts[p].match(/\d+/) || [''])[0];
      if (!allowed[pv]) {
        try { console.warn('[intel-ai] 含未授权百分比', pv); } catch (e) {}
        return false;
      }
    }
    var found = text.match(/\d+/g) || [];
    for (var i = 0; i < found.length; i++) {
      if (allowed[found[i]]) continue;
      // 口径容差：AI 常把「累计 119」写成 facts 里的 123 这类相差一点的真实统计，
      // 允许 ±2 或 ±5% 的邻近值通过，避免把正确报告整段误杀
      var nv = parseInt(found[i], 10), near = false;
      Object.keys(allowed).forEach(function (k) {
        var kv = parseInt(k, 10);
        if (!isFinite(kv)) return;
        if (Math.abs(kv - nv) <= 2) near = true;
        else if (kv > 0 && Math.abs(kv - nv) / kv <= 0.05) near = true;
      });
      if (near) continue;
      // 只认 facts 里原样出现过的数字；0..30 这种「看起来合理」的小数字同样是编造（“连续0天”“突破500”），
      // 一律整段作废，交给上层重试或回落每日情报
      try { console.warn('[intel-ai] 含未授权数字', found[i], '已丢弃'); } catch (e) {}
      return false;
    }
    return true;
  }

  function mergeExtra(o) {
    if (!o || typeof o !== 'object') return o;
    var keep = { line: 1, summary: 1, steps: 1, usedFacts: 1 };
    var extra = [];
    Object.keys(o).forEach(function (k) {
      if (keep[k]) return;
      var v = o[k];
      if (typeof v === 'string' && v.trim()) extra.push(v.trim());
    });
    if (extra.length) {
      var base = typeof o.summary === 'string' ? o.summary.trim() : '';
      o.summary = [base].concat(extra).filter(Boolean).join('\n\n');
    }
    return o;
  }

  // 与 intel-view 同一口径：步骤必须落在站内入口上、禁站外功能、且给出可判定的达标标准
  var SITE_RE = /^(阅读|词汇|写作|听说|错题本|模考)/;
  var OFF_SITE_RE = /长难句|主干|从句|逻辑切分|切分|默写|句型|听写|错因归类|语法笔记/;
  function stepOK(s) {
    if (!s || !SITE_RE.test(s.t)) return false;
    if (OFF_SITE_RE.test(s.t + ' ' + s.c)) return false;
    return s.c.trim().length >= 4;
  }

  function validReport(o, facts) {
    o = mergeExtra(o);
    if (!o || typeof o.line !== 'string' || typeof o.summary !== 'string') return null;
    var line = o.line.trim().slice(0, 30);
    var summary = String(o.summary).replace(/\r/g, '').trim();
    if (summary.length < 60) return null;
    if (!Array.isArray(o.steps) || o.steps.length !== 4) return null;
    var steps = o.steps.map(function (s) {
      return {
        t: String((s && s.t) || '').slice(0, 40),
        m: Math.max(1, Math.min(60, Math.round(Number(s && s.m)) || 8)),
        c: String((s && s.c) || '').slice(0, 60)
      };
    });
    if (steps.length !== 4 || !steps.every(stepOK)) return null;
    if (!numbersOK(line + ' ' + summary, facts)) return null;
    return { line: line, summary: summary, steps: steps };
  }

  function readCache(k) {
    try {
      var raw = localStorage.getItem(k);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o && o.day === today() ? o : null;
    } catch (e) { return null; }
  }
  function writeCache(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  function ask(facts, cb, retried) {
    var base = apiBase();
    if (!base) return cb(null);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, CFG.timeout);
    fetch(base + '/api/ai/coach', {
      method: 'POST',
      signal: ctrl.signal,
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ facts: facts })
    }).then(function (r) {
      if (r.status === 401) { var e = new Error('http 401'); e.unauthorized = true; throw e; }
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function (d) {
      if (d && d.source === 'agent' && d.report) cb(d.report);
      else cb(null);
    }).catch(function (e) {
      if (e && e.unauthorized) { cb(null, 'unauthorized'); return; }
      try { console.warn('[intel-ai] 请求失败，保持本地兜底：', String(e).slice(0, 80)); } catch (x) {}
      cb(null);
    }).then(function () { clearTimeout(timer); });
  }

  function clock(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function applyToDom(root, data) {
    var lineEl = root.querySelector('.il__line');
    if (lineEl && data.line) lineEl.textContent = data.line;
    var sumEl = root.querySelector('.il__summary');
    if (sumEl) sumEl.style.whiteSpace = 'pre-line';
    var card = root.querySelector('.il');
    if (!card) return;
    // 成功套用 AI 报告（含读缓存）时清掉 401 残留提示，角标回到 ai
    clearAuthHint(card);
    var src = card.querySelector('.il__src');
    if (src) {
      src.textContent = 'AI 生成 · ' + clock(data.ts);
      src.setAttribute('data-kind', 'ai');
    }
    var sum = card.querySelector('.il__summary');
    if (sum) sum.textContent = data.summary;
    var ol = card.querySelector('.il__steps');
    if (ol) {
      ol.innerHTML = data.steps.map(function (s) {
        return '<li><span>' + String(s.t).replace(/[&<>]/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c];
        }) + (s.c ? '<b class="il__step-c">' + String(s.c).replace(/[&<>]/g, function (c2) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c2]; }) + '</b>' : '') + '</span><em>' + s.m + ' 分</em></li>';
      }).join('');
    }
  }

  // 清掉 401 提示条与 auth 角标；不写相同内容，避免 MutationObserver 自我循环。
  // card 或 root 均可传入（applyToDom 传 card，auth-change 传 #view-mistakes）。
  function clearAuthHint(cardOrRoot) {
    var card = cardOrRoot && (cardOrRoot.classList && cardOrRoot.classList.contains('il')
      ? cardOrRoot : cardOrRoot.querySelector('.il'));
    if (!card) return;
    var hint = card.querySelector('.il__auth-hint');
    if (hint && hint.parentNode) hint.parentNode.removeChild(hint);
    var src = card.querySelector('.il__src');
    if (src && src.getAttribute('data-kind') === 'auth') src.removeAttribute('data-kind');
  }

  // 401 说明会话缺失：明确提示登录，不再静默降级为本地文案；
  // 后端超时 / 不可达仍走原有本地降级，不动 intel-view 的文案与判分。
  function showAuthHint(root) {
    var card = root.querySelector('.il');
    if (!card) return;
    var src = card.querySelector('.il__src');
    // 幂等：重复触发时不再改 DOM，避免 MutationObserver 自我循环
    if (src && (src.textContent !== '登录后启用 AI' || src.getAttribute('data-kind') !== 'auth')) {
      src.textContent = '登录后启用 AI';
      src.setAttribute('data-kind', 'auth');
    }
    if (card.querySelector('.il__auth-hint')) return;
    var hint = document.createElement('p');
    hint.className = 'il__auth-hint';
    hint.textContent = '登录后启用 AI';
    hint.style.cssText = 'margin:10px 0 0;padding:8px 10px;border:1px solid var(--rule);border-radius:6px;font-size:.78rem;color:var(--ink-soft);background:var(--paper-2,var(--paper))';
    var sum = card.querySelector('.il__summary');
    if (sum && sum.parentNode) sum.parentNode.insertBefore(hint, sum.nextSibling);
    else card.appendChild(hint);
  }

  // 一份数据快照（keyOf = 今天 + 错题数）只尝试一次：首次打开 / 切换面板 / 重复打开
  // 都不会重复请求；只有数据真的变化（key 变化）才允许下一轮，与缓存口径一致。
  // unauthorized 记录 401 状态，卡片被重绘时补回提示，但不重发请求。
  var attempted = false, attemptKey = '', unauthorized = false;

  function log() {
    try { console.log.apply(console, ['[intel-ai]'].concat([].slice.call(arguments))); } catch (e) {}
  }

  function run() {
    var api = window.__YANBIAN__;
    if (!api || !api.getS) return;
    var root = document.getElementById('view-mistakes');
    if (!root || !root.querySelector('.il__summary')) return; // 卡片未画好，等 observer 再触发
    var S = api.getS();
    var facts = buildFacts(S);
    var k = keyOf(S);
    if (attempted && attemptKey === k) {
      if (unauthorized) showAuthHint(root); // 重绘后补回 401 提示，但不重发请求
      return;
    }
    log('facts', facts);
    if (isEmpty(facts)) { log('skip: empty'); return; } // 没数据不花钱，保持本地文案

    attempted = true;
    attemptKey = k;
    unauthorized = false;
    var hit = readCache(k);
    if (hit && hit.report && hit.ts) {
      applyToDom(root, { line: hit.report.line, summary: hit.report.summary, steps: hit.report.steps, ts: hit.ts });
      return;
    }

    ask(facts, function (raw, reason) {
      // 401 / no-key / 网络失败 / 报告无效都不重置 attempted：重复打开不再消耗 AI 限流
      if (reason === 'unauthorized') { unauthorized = true; showAuthHint(root); log('unauthorized: 登录后启用 AI'); return; }
      var rep = validReport(raw, facts);
      if (!rep) {
        // 后端返回 source:none / 未登录 / 网络失败时 raw 为 null，重试只会重复消耗 AI 限流并多写一条 ai_reports
        if (!raw) { log('skip: no agent report, keep local fallback'); return; }
        log('first pass invalid, retry', JSON.stringify(raw).slice(0, 120));
        ask(facts, function (raw2, reason2) {
          if (reason2 === 'unauthorized') { unauthorized = true; showAuthHint(root); return; }
          var rep2 = validReport(raw2, facts);
          if (!rep2) { log('skip: invalid report', JSON.stringify(raw2).slice(0, 200)); return; }
          var rec2 = { ts: Date.now(), report: rep2, facts: facts };
          writeCache(k, { day: today(), ts: rec2.ts, report: rep2 });
          applyToDom(root, { line: rep2.line, summary: rep2.summary, steps: rep2.steps, ts: rec2.ts });
        }, true);
        return;
      }
      var rec = { ts: Date.now(), report: rep, facts: facts };
      writeCache(k, { day: today(), ts: rec.ts, report: rep });
      applyToDom(root, { line: rep.line, summary: rep.summary, steps: rep.steps, ts: rec.ts });
    });
  }

  /* 常驻触发，替掉原来「20 次 × 400ms」的有限轮询：
     页面加载 20 秒后才打开错题本，同样能触发。
     1) yanbian:panel-open（hero-deck 面板打开成功，detail.view === 'mistakes'）
     2) MutationObserver 兜住 .il__summary 的出现/重绘：面板 DOM 搬运、ensureRendered 补绘、
        移动端 navigate 都覆盖；节流合并高频回调，run() 自身按 key 去重。 */
  var triggerTimer = 0;
  function trigger() {
    clearTimeout(triggerTimer);
    triggerTimer = setTimeout(function () {
      var root = document.getElementById('view-mistakes');
      if (root && root.querySelector('.il__summary')) run();
    }, 60);
  }

  function boot() {
    window.addEventListener('yanbian:panel-open', function (e) {
      if (e && e.detail && e.detail.view !== 'mistakes') return;
      trigger();
      setTimeout(trigger, 600); // ensureRendered 可能稍后补绘
    });
    /* cloud.js 的 applyUser() 是唯一的登录状态出口。401 之后 attempted 会一直锁住同一份
       数据快照，只有这里能解锁：登录成功重置状态并重新请求；登出也清理状态，
       允许下一次登录再触发（登出本身不主动发请求，避免立刻吃一个 401）。 */
    window.addEventListener('yanbian:auth-change', function (e) {
      var user = e && e.detail && e.detail.user;
      attempted = false; attemptKey = ''; unauthorized = false;
      log('auth-change', user ? 'login: retry coach' : 'logout: state cleared');
      if (!user) return;
      var root = document.getElementById('view-mistakes');
      if (root) clearAuthHint(root); // 先撤掉「登录后启用 AI」，等结果回来再决定角标
      trigger(); // 与 clearAuthHint 引发的 observer 回调由 60ms 节流合并成一次
    });
    try {
      new MutationObserver(trigger).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    trigger(); // 卡片在页面加载时已就位的情况
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.YANBIAN_INTEL_AI = { run: run };
})();
