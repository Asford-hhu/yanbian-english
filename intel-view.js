/* 错题情报：六维雷达 + 错题闭环 + 词汇保持曲线（本地引擎优先，Agent 可选）
   对外：window.YANBIAN_INTEL = { render(S), hydrate(root, S) } */
(function () {
  'use strict';

  const STORE_KEY = 'yansbian_intel_v1';          // 每日情报文件缓存 {day,data}
  const EP_KEY = 'yansbian_intel_v1_ep';          // 外部端点按指纹缓存
  const INTEL_FILE = 'https://raw.githubusercontent.com/Asford-hhu/yanbian-english/main/intel/latest.json';
  const INTEL_TIMEOUT = 6000;
  const CACHE_MS = 24 * 3600 * 1000;
  const attempted = new Set();
  let inflight = null;
  let fileIntel = null;                           // 已取得的每日 AI 文案
  let fileLoading = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const round = n => Math.round(n);
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const today = () => ymd(new Date());
  const isToday = ts => !!ts && ymd(new Date(ts)) === today();

  function readIntelCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (raw && raw.day && raw.data) return raw;
    } catch (e) {}
    return null;
  }

  function restoreIntel() {
    if (fileIntel) return fileIntel;
    const cached = readIntelCache();
    if (cached && cached.day === today()) fileIntel = cached.data;
    return fileIntel;
  }

  // 一天只拉一次；断网 / 超时 / 字段不全一律静默回落
  function fetchIntelFile() {
    const cached = readIntelCache();
    if (cached && cached.day === today()) { fileIntel = cached.data; return Promise.resolve(fileIntel); }
    if (fileLoading) return fileLoading;
    fileLoading = new Promise(resolve => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), INTEL_TIMEOUT);
      fetch(INTEL_FILE + '?t=' + Date.now(), { signal: ctrl.signal, cache: 'no-store' })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          clearTimeout(timer);
          if (!data || !data.day || !data.line || !data.summary || !Array.isArray(data.steps)) return resolve(null);
          if (!data.steps.length || !data.steps.every(s => s && s.t)) return resolve(null);
          try { localStorage.setItem(STORE_KEY, JSON.stringify({ day: today(), data })); } catch (e) {}
          fileIntel = data;
          resolve(data);
        })
        .catch(() => { clearTimeout(timer); resolve(null); });
    }).finally(() => { fileLoading = null; });
    return fileLoading;
  }

  function secEntries(S, key) {
    const sec = (S.practice || {})[key] || {};
    return Object.values(sec).filter(r => r && isToday(r.ts));
  }

  function radarSVG(vals, labels, cls) {
    const CX = 104, CY = 96, R = 66, N = 6;
    const pt = (i, r) => {
      const a = -Math.PI / 2 + i / N * Math.PI * 2;
      return [CX + Math.cos(a) * r, CY + Math.sin(a) * r];
    };
    const ring = f => Array.from({ length: N }, (_, i) => pt(i, R * f).join(',')).join(' ');
    const poly = vals.map((v, i) => pt(i, R * Math.max(0.06, v / 100)).join(',')).join(' ');
    return `<svg viewBox="0 0 208 210" class="${cls || 'il-radar'}">
      ${[0.25, 0.5, 0.75, 1].map(f => `<polygon points="${ring(f)}" class="il-radar__ring"/>`).join('')}
      ${Array.from({ length: N }, (_, i) => {
        const [x, y] = pt(i, R);
        return `<line x1="${CX}" y1="${CY}" x2="${x}" y2="${y}" class="il-radar__spoke"/>`;
      }).join('')}
      <polygon points="${poly}" class="il-radar__area"/>
      ${vals.map((v, i) => {
        const [x, y] = pt(i, R * Math.max(0.06, v / 100));
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="il-radar__dot"/>`;
      }).join('')}
      ${labels.map((t, i) => {
        const [x, y] = pt(i, R + 13);
        const v = vals[i] == null ? 0 : round(vals[i]);
        return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="il-radar__lab" text-anchor="middle" dominant-baseline="middle">${esc(t)}</text>` +
          `<text x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" class="il-radar__val" text-anchor="middle" dominant-baseline="middle">${v}</text>`;
      }).join('')}
    </svg>`;
  }

  function decaySeries(S) {
    const words = Object.entries(S.vocabLast || {}).filter(([, ts]) => Number(ts) > 0);
    const dayCount = Object.keys(S.vocabDaily || {}).filter(k => (S.vocabDaily[k] || 0) > 0).length;
    const eligible = words.length >= 20 && dayCount >= 3;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const base = start.getTime();
    const keep = [], review = [];
    for (let i = 0; i < 14; i++) {
      const daysAgo = 13 - i;
      const end = base - daysAgo * 86400000 + 86399999;
      let sum = 0, c = 0;
      for (const [w, ts] of words) {
        if (ts > end) continue;
        const n = Math.max(1, (S.vocabMarked || {})[w] || 1);
        const scale = 1 + 1.8 * n;
        sum += Math.exp(-((end - ts) / 86400000) / scale);
        c++;
      }
      keep.push(c ? sum / c * 100 : null);
      const dk = ymd(new Date(base - daysAgo * 86400000));
      const acts = (S.reviewActs || {})[dk] || {};
      review.push(((S.vocabDaily || {})[dk] || 0) + (acts.retry || 0));
    }
    const maxR = Math.max(1, ...review);
    const lastKeep = [...keep].reverse().find(v => v !== null);
    const keepNow = lastKeep || 0;
    return { eligible, dayCount, count: words.length, keep, review: review.map(v => v / maxR * 100), keepNow };
  }

  function dayKeyOf(d){var p=function(n){return (n<10?'0':'')+n};return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())}
  function buildModel(S) {
    const day = today();
    const rd = secEntries(S, 'reading');
    const li = secEntries(S, 'listening');
    const mo = secEntries(S, 'mock');
    const runs = (S.mockRuns || []).filter(r => r && isToday(r.ts));
    const ans = rd.length + li.length + mo.length + runs.reduce((n, r) => n + (Number(r.total) || 0), 0);
    const ok = rd.filter(r => r.correct).length + li.filter(r => r.correct).length
      + mo.filter(r => r.correct).length + runs.reduce((n, r) => n + (Number(r.score) || 0), 0);
    const acc = ans ? round(ok / ans * 100) : 0;
    const vocabToday = (S.vocabDaily || {})[day] || 0;
    const acts = (S.reviewActs || {})[day] || { open: 0, retry: 0, pass: 0, remove: 0 };
    const loopRaw = (acts.open || 0) * 1 + (acts.retry || 0) * 2 + (acts.pass || 0) * 3 + (acts.remove || 0) * 3;
    const reviewSec = (S.reviewDaily || {})[day] || 0;
    const loop = round(Math.min(100, loopRaw / 12 * 100) * (0.75 + 0.25 * Math.min(1, reviewSec / 300)));
    const doneToday = Object.values(S.readingDone || {}).some(r => r && isToday(r.ts));
    // 三个「一触即满」的口径改成渐进式，避免雷达被三个满分轴压成三角形
    // 雷达口径：最近 7 天滚动窗口（今天没练也有形状，且完全由真实数据决定）
    const inWin = (ts) => {
      const d = new Date(ts); if (isNaN(d)) return false;
      const diff = (Date.now() - d.getTime()) / 86400000;
      return diff >= -0.5 && diff < 7;
    };
    const rd7 = rd.filter(r => r && inWin(r.ts));
    const li7 = li.filter(r => r && inWin(r.ts));
    const mo7 = mo.filter(r => r && inWin(r.ts));
    const runs7 = (S.mockRuns || []).filter(r => r && inWin(r.ts));
    const ans7 = rd7.length + li7.length + mo7.length + runs7.reduce((n, r) => n + (Number(r.total) || 0), 0);
    const ok7 = rd7.filter(r => r.correct).length + li7.filter(r => r.correct).length
      + mo7.filter(r => r.correct).length + runs7.reduce((n, r) => n + (Number(r.score) || 0), 0);
    const acc7 = ans7 ? round(ok7 / ans7 * 100) : 0;
    let vocab7 = 0, doneDays7 = 0, loop7Raw = 0, review7 = 0;
    for (let back = 0; back < 7; back++) {
      const dk = dayKeyOf(new Date(Date.now() - back * 86400000));
      vocab7 += Number((S.vocabDaily || {})[dk]) || 0;
      review7 += Number((S.reviewDaily || {})[dk]) || 0;
      const a7 = (S.reviewActs || {})[dk];
      if (a7) loop7Raw += (a7.open || 0) * 1 + (a7.retry || 0) * 2 + (a7.pass || 0) * 3 + (a7.remove || 0) * 3;
      if (Object.values(S.readingDone || {}).some(r => r && dayKeyOf(new Date(r.ts)) === dk)) doneDays7++;
    }
    const loop7 = round(Math.min(100, loop7Raw / 72 * 100) * (0.75 + 0.25 * Math.min(1, review7 / 1200)));
    const radarVals = [
      clamp(ans7 / 120 * 100, 0, 100),
      clamp(acc7, 0, 100),
      clamp(vocab7 / 400 * 100, 0, 100),
      clamp(li7.length / 40 * 100, 0, 100),
      clamp(55 * Math.min(1, doneDays7 / 3) + rd7.length * 1.5, 0, 100),
      clamp(loop7, 0, 100)
    ].map(v => round(clamp(v, 0, 100)));
    const labels = ['输入量', '正确率', '词汇', '听力投入', '阅读深度', '错题闭环'];
    const radar = {};
    labels.forEach((k, i) => { radar[k] = radarVals[i]; });
    const wrongToday = (S.mistakes || []).filter(m => m && isToday(m.ts)).length;
    const removeToday = acts.remove || 0;
    const checkins = Array.isArray(S.checkins) ? S.checkins.length : 0;
    const decay = decaySeries(S);
    return {
      day, ans, ok, acc, vocabToday, loopRaw, loop, reviewSec,
      listenAns: li.length, rdAns: rd.length, moAns: mo.length,
      removeToday, wrongToday, checkins, radarVals, labels, radar,
      allZero: ans === 0 && vocabToday === 0 && loopRaw === 0,
      decay
    };
  }

  function localText(m) {
    if (m.allZero) {
      return {
        line: '从 6 题阅读开始',
        summary: '今天还没有记录。先做 6 题阅读，或者背 10 个词，明天这里就有曲线了。'
      };
    }
    const wrong = Math.max(0, m.ans - m.ok);
    const p1 = `今天做了 ${m.ans} 道题，答对 ${m.ok} 道，正确率 ${m.acc}%；记背 ${m.vocabToday} 个词，连续学习 ${m.checkins} 天，新增错题 ${m.wrongToday} 道、移除 ${m.removeToday} 道。`;
    let p2;
    if (m.loopRaw < 3) {
      const mins = Math.max(0, 5 - round(m.reviewSec / 60));
      p2 = `卡点主要在错题复盘：今天错题本动作 ${m.loopRaw} 分，停留 ${round(m.reviewSec / 60)} 分钟，还差 ${mins} 分钟才到线，错题只开了个头。`;
    } else if (m.listenAns < 4) {
      const mins = Math.round(m.listenAns * 1.6 * 10) / 10;
      p2 = `卡点主要在听力：今天听力答题 ${m.listenAns} 道，投入约 ${mins} 分钟，耳朵今天没有打开，长篇一上来就吃力。`;
    } else if (m.radarVals[4] < 100) {
      p2 = `卡点主要在阅读：今天在阅读上答了 ${m.rdAns} 道题，但没有完整读完一篇，深度停在 ${m.radarVals[4]} 分，读一半就断了。`;
    } else if (m.acc < 70) {
      p2 = `卡点主要在正确率：${m.ans} 道题里错了 ${wrong} 道，今天新增错题 ${m.wrongToday} 道，错题正在攒成欠账，先复盘再刷新题。`;
    } else if (m.ans < 14) {
      p2 = `卡点主要在输入量：今天 ${m.ans} 道题，离 14 道的日线还差 ${14 - m.ans} 道，量还没垫起来，正确率再高也不够用。`;
    } else {
      p2 = `今天没有明显短板：${m.ans} 道题、${m.acc}% 正确率，节奏稳住了，明天守住这个量，再往上加一点难度。`;
    }
    const first = pickSteps(m)[0];
    const p3 = `明天先做一件事：${first.t}，大概 ${first.m} 分钟。做完再回来看这条情报，雷达和曲线都会跟着变。今天欠下的量不会自己补上，先做这一件，比列一份长清单有用。`;
    return { line: localLine(m), summary: `${p1}\n${p2}\n${p3}` };
  }

  function localLine(m) {
    const v = m.radarVals;
    if (m.allZero) return '从 6 题阅读开始';
    const worst = v.indexOf(Math.min(...v));
    const cands = [
      `今天 ${m.ans} 题，离 14 道还差 ${Math.max(0, 14 - m.ans)} 道`,
      `正确率 ${m.acc}%，还有 ${Math.max(0, m.ans - m.ok)} 道错题`,
      `词汇只记 ${m.vocabToday} 个，先背 10 个`,
      `听力只答 ${m.listenAns} 题，先补 3 题精听`,
      m.radarVals[4] < 100 ? '阅读还没读完一篇，先做 6 题' : `今天 ${m.ans} 题，节奏已经踩稳`,
      `复盘动作 ${m.loopRaw} 分，先补 5 分钟`
    ];
    return cands[worst].slice(0, 22);
  }

  /* 行动步骤只许落在站内真实功能上：前缀必须是导航入口，且必须给得出达标标准 */
  const SITE_ENTRY_RE = /^(阅读|词汇|写作|听说|错题本|模考)/;
  function siteStepOk(s) {
    return !!s && SITE_ENTRY_RE.test(String(s.t || '')) && String(s.c || '').trim().length >= 4;
  }
  function siteStepsOk(steps) {
    return Array.isArray(steps) && steps.length === 4 && steps.every(siteStepOk);
  }

  function pickSteps(m) {
    const SITE_STEPS = {
      rd: { t: '阅读 · 精读今日外刊 1 篇，做该篇题', m: 12, c: '该篇正确率 ≥ 70%' },
      vq: { t: '词汇 · 随机小测 10 题', m: 8, c: '正确率 ≥ 80%，错词进生词本' },
      ls: { t: '听说 · 整段跟读五分钟', m: 6, c: '跟读不断句，回听 1 遍' },
      wr: { t: '写作 · 收藏 3 条表达并仿写 2 句', m: 10, c: '收藏 3 条、仿写 2 句' },
      er: { t: '错题本 · 重做错题 3 道', m: 6, c: '3 道全对后从错题本移除' },
      mk: { t: '模考 · 限时做一套', m: 25, c: '完卷提交，按卷面分复盘' }
    };
    const worst = m.radarVals.indexOf(Math.min(...m.radarVals));
    const order = {
      0: ['rd', 'vq', 'er', 'ls'],
      1: ['er', 'rd', 'vq', 'ls'],
      2: ['vq', 'er', 'rd', 'ls'],
      3: ['ls', 'rd', 'vq', 'er'],
      4: ['rd', 'er', 'vq', 'ls'],
      5: ['er', 'rd', 'vq', 'ls']
    }[worst] || ['rd', 'vq', 'ls', 'er'];
    return order.map(k => SITE_STEPS[k]);
  }

  function textFor(m, agent) {
    const f = fileIntel;
    if (f && f.line && f.summary && siteStepsOk(f.steps)) {
      return { line: String(f.line), summary: String(f.summary), steps: f.steps, kind: 'ai' };
    }
    if (agent && agent.line && agent.summary && siteStepsOk(agent.steps)) {
      return { line: String(agent.line).slice(0, 22), summary: String(agent.summary), steps: agent.steps, kind: 'ai' };
    }
    const t = localText(m);
    return { line: t.line, summary: t.summary, steps: pickSteps(m), kind: 'local' };
  }

  function sourceLabel() {
    if (fileIntel && fileIntel.day) {
      return fileIntel.day === today() ? 'AI 生成 · 今日 07:00' : 'AI 生成 · ' + fileIntel.day.slice(5);
    }
    return '';
  }

  function clock(ts) {
    const d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function readCache() {
    try {
      const o = JSON.parse(localStorage.getItem(EP_KEY) || 'null');
      return o && o.data && o.ts && Date.now() - o.ts < CACHE_MS ? o : null;
    } catch (e) { return null; }
  }

  function writeCache(key, data) {
    try { localStorage.setItem(EP_KEY, JSON.stringify({ key, data, ts: Date.now() })); } catch (e) {}
  }

  function fingerprint(m) {
    return [m.day, m.ans, m.vocabToday, m.loop, m.acc].join('-');
  }

  function decayBlock(m) {
    const dcd = m.decay;
    if (!dcd.eligible) {
      return `<p class="il__hint">记满 3 天、累计 20 个词之后，这里会出现词汇保持曲线。</p>`;
    }
    // viewBox 直接按渲染比例给，别再让 preserveAspectRatio=none 把圆点和曲线横向拉扁
    const W = 1000, H = 96, P = 14;
    // 纵轴自适应：真实保持率常常只落在 28–35% 这一小段，用固定 0–100 画会压成一条直线
    function span(vals, padMin) {
      const nums = vals.filter(v => v !== null && isFinite(v));
      if (!nums.length) return { lo: 0, hi: 100 };
      let lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums);
      const pad = Math.max(padMin, (hi - lo) * 0.15);
      lo = Math.max(0, Math.floor((lo - pad) / 2) * 2);
      hi = Math.min(100, Math.ceil((hi + pad) / 2) * 2);
      if (hi - lo < 8) { const mid = (hi + lo) / 2; lo = Math.max(0, Math.round(mid - 4)); hi = Math.min(100, lo + 8); }
      return { lo, hi };
    }
    const KR = span(dcd.keep, 4);
    const RR = span(dcd.review, 8);
    const yOf = (v, R) => H - P - ((v - R.lo) / (R.hi - R.lo)) * (H - 2 * P);
    const xOf = i => P + i * (W - 2 * P) / 13;
    // 没有数据的早期日期不画贴底 0 线，从第一个有坐标的日子起笔
    const path = (series, R) => series.reduce((d, v, i) => {
      if (v === null) return d;
      return d + `${d ? 'L' : 'M'}${xOf(i).toFixed(1)},${yOf(v, R).toFixed(1)}`;
    }, '');
    const dots = (series, R) => series.map((v, i) => v === null ? ''
      : `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(v, R).toFixed(1)}" r="2"/>`).join('');
    const grid = [0, 0.5, 1].map(t => {
      const y = (H - P - t * (H - 2 * P)).toFixed(1);
      return `<line x1="${P}" y1="${y}" x2="${W - P}" y2="${y}" stroke="currentColor" stroke-width=".5" opacity=".14"/>`;
    }).join('');
    return `<div class="il__decay">
      <div class="il__decay-head"><span>词汇保持率</span><span>近 14 日 · 当前 ${round(dcd.keepNow)}% · 纵轴 ${KR.lo}–${KR.hi}%</span></div>
      <svg viewBox="0 0 ${W} ${H}" class="il__decay-svg" preserveAspectRatio="none">
        ${grid}
        <path d="${path(dcd.keep, KR)}" class="il-decay__keep"/>
        <path d="${path(dcd.review, RR)}" class="il-decay__review"/>
        ${dots(dcd.keep, KR)}
      </svg>
      <div class="il__legend"><span class="is-solid">保持率</span><span class="is-dash">复习量（各自独立刻度，只比趋势）</span></div>
      <p class="il__note">保持率是估算：按每个词「上次记背多久之前 + 复习过几次」折算，只反映记背行为，不代表考试成绩。</p>
    </div>`;
  }

  function cardHTML(m, agent) {
    const txt = textFor(m, agent);
    const src = txt.kind === 'ai'
      ? (sourceLabel() || `AI 生成 · ${clock(agent && agent.ts)} 更新`)
      : '本地估算 · 未连接 AI';
    const srcKind = txt.kind === 'ai' ? 'ai' : 'local';
    const shortHint = (txt.kind === 'local' && m.ans === 0)
      ? `<p class="il__short">有数据后，这里会是一段 200–300 字的复盘。</p>` : '';
    const steps = txt.steps.map(s => `<li><span>${esc(s.t)}${s.c ? `<b class="il__step-c">${esc(s.c)}</b>` : ''}</span><em>${Math.max(1, round(s.m) || 5)} 分</em></li>`).join('');
    const body = `<p class="il__line">${esc(txt.line)}</p>
        <div class="il__grid">
          <div class="il__radar">${radarSVG(m.radarVals, m.labels, 'il-radar il-radar--big')}</div>
          <div class="il__right">
            <p class="il__summary">${esc(txt.summary)}</p>
            <ol class="il__steps">${steps}</ol>
          </div>
        </div>
        ${decayBlock(m)}
        ${shortHint}`;
    return `<section class="il is-open" data-il>
      <header class="il__head">
        <div class="il__title"><span class="il__lab">错题情报</span><span class="il__src" data-kind="${srcKind}">${esc(src)}</span></div>
        <span class="il__axis">六维 · 当天</span>
      </header>
      ${body}
    </section>`;
  }

  function render(S) {
    restoreIntel();
    const m = buildModel(S || {});
    const cache = readCache();
    const fp = fingerprint(m);
    const agent = cache && cache.key === fp ? cache.data : null;
    return cardHTML(m, agent);
  }

  function paint(root, S) {
    const old = root.querySelector('.il');
    if (!old) return;
    restoreIntel();
    const m = buildModel(S || {});
    const cache = readCache();
    const fp = fingerprint(m);
    const agent = cache && cache.key === fp ? cache.data : null;
    old.outerHTML = cardHTML(m, agent);
  }

  function validAgent(d) {
    if (!d || d.source !== 'agent') return null;
    if (typeof d.line !== 'string' || typeof d.summary !== 'string') return null;
    if (!Array.isArray(d.steps) || d.steps.length !== 4) return null;
    const steps = d.steps.map(s => ({ t: String(s && s.t || '').slice(0, 40), m: Math.max(1, Math.min(60, round(Number(s && s.m) || 5))), c: String(s && s.c || '').slice(0, 60) })).filter(s => s.t);
    if (steps.length !== 4 || !siteStepsOk(steps)) return null;
    return { line: d.line.trim().slice(0, 30), summary: d.summary.replace(/\r/g, '').trim(), steps, source: 'agent' };
  }

  function maybeFetch(root, S) {
    const endpoint = window.YANBIAN_INTEL_ENDPOINT || '';
    if (!endpoint) return;
    const m = buildModel(S || {});
    if (m.allZero) return;
    const fp = fingerprint(m);
    if (readCache() && readCache().key === fp) return;
    if (attempted.has(fp) || inflight === fp) return;
    attempted.add(fp);
    inflight = fp;
    const payload = {
      day: m.day, fp, acc: m.acc, ans: m.ans,
      modules: { reading: m.rdAns, listening: m.listenAns, vocab: m.vocabToday, mock: m.moAns, wrongNew: m.wrongToday, wrongFixed: m.removeToday },
      radar: m.radar, reviewSec: m.reviewSec
    };
    const timer = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : null;
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: timer || undefined
    }).then(r => r.ok ? r.json() : null).then(d => {
      const data = validAgent(d);
      if (!data) return;
      data.ts = Date.now();
      writeCache(fp, data);
      if (root.isConnected) paint(root, (window.__YANBIAN__ && window.__YANBIAN__.getS && window.__YANBIAN__.getS()) || S);
    }).catch(() => {}).finally(() => {
      if (inflight === fp) inflight = null;
    });
  }

  /* 拿到文件后只替换三块文字与角标，不整卡重绘，折叠状态不丢 */
  function patchText(root, S) {
    const card = root.querySelector('.il');
    if (!card) return;
    const m = buildModel(S || {});
    const txt = textFor(m, null);
    const src = card.querySelector('.il__src');
    if (src) {
      src.textContent = txt.kind === 'ai' ? (sourceLabel() || src.textContent) : '本地估算 · 未连接 AI';
      src.dataset.kind = txt.kind === 'ai' ? 'ai' : 'local';
    }
    card.querySelectorAll('.il__line').forEach(el => { el.textContent = txt.line; });
    const sum = card.querySelector('.il__summary');
    if (sum) sum.textContent = txt.summary;
    const ol = card.querySelector('.il__steps');
    if (ol) {
      ol.innerHTML = txt.steps.map(s => `<li><span>${esc(s.t)}${s.c ? `<b class="il__step-c">${esc(s.c)}</b>` : ''}</span><em>${Math.max(1, round(s.m) || 5)} 分</em></li>`).join('');
    }
    const hint = card.querySelector('.il__short');
    if (hint && txt.kind !== 'local') hint.remove();
  }

  function hydrate(root, S) {
    if (!root || !root.querySelector('.il')) return;
    const live = (window.__YANBIAN__ && window.__YANBIAN__.getS && window.__YANBIAN__.getS()) || S;
    if (restoreIntel()) patchText(root, live);
    else fetchIntelFile().then(d => { if (d && root.isConnected && root.querySelector('.il')) patchText(root, live); });
    maybeFetch(root, S);
  }

  window.YANBIAN_INTEL = { render, hydrate };
})();
