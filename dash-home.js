/* =============================================================================
   dash-home.js —— 概览（Dashboard）重制版
   接管 window.__YANBIAN__.RENDERERS.dashboard，渲染 .dh 仪表盘。
   ========================================================================== */
(() => {
  const Y = window.__YANBIAN__;
  if (!Y) return;
  const { esc, getS, navigate, toast, DATA } = Y;

  const KEY_BRIEF = 'yansbian_brief_v1';
  const MAX_REFRESH = 3;
  // 未配置外部代理时完全不发请求：Sites 函数网关若无 Supabase 会返回 409
  const BRIEF_ENDPOINT = window.YANBIAN_BRIEF_ENDPOINT || '';

  let currentVariant = 0;
  let activeLines = null;
  let activeBrief = null;
  let activeQuote = null;
  let requestState = null;
  let closeBriefHandler = null;

  /* ---------------------------------------------------------------- 工具 */
  const pad = n => String(n).padStart(2, '0');
  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  function daysToContest() {
    const now = new Date();
    let exam = new Date(now.getFullYear(), 3, 11);
    if (now > exam) exam = new Date(now.getFullYear() + 1, 3, 11);
    return Math.max(0, Math.ceil((exam - now) / 86400000));
  }

  function totalAnswered(S) {
    let n = 0;
    Object.values(S.practice || {}).forEach(sec => { n += Object.keys(sec || {}).length; });
    return n;
  }

  function correctRate(S) {
    let total = 0, ok = 0;
    Object.values(S.practice || {}).forEach(sec => {
      Object.values(sec || {}).forEach(r => { total++; if (r && r.correct) ok++; });
    });
    (S.mockRuns || []).forEach(r => { total += r.total || 0; ok += r.score || 0; });
    return total ? Math.round(ok / total * 100) : 0;
  }

  function streakOf(S) {
    const set = new Set(S.checkins || []);
    let n = 0;
    const d = new Date();
    if (!set.has(todayKey())) d.setDate(d.getDate() - 1);
    for (;;) {
      const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (!set.has(k)) break;
      n++;
      d.setDate(d.getDate() - 1);
      if (n > 999) break;
    }
    return n;
  }

  function last7(S) {
    const daily = S.vocabDaily || {};
    const out = [];
    const d = new Date();
    d.setDate(d.getDate() - 6);
    for (let i = 0; i < 7; i++) {
      const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      out.push({ key: k, label: '日一二三四五六'[d.getDay()], n: Number(daily[k] || 0), isToday: i === 6 });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  function seedOf(day) {
    let h = 0;
    for (let i = 0; i < day.length; i++) h = (h * 31 + day.charCodeAt(i)) % 9973;
    return h;
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return '夜里';
    if (h < 11) return '早上';
    if (h < 14) return '中午';
    if (h < 18) return '下午';
    return '晚上';
  }

  /* ---------------------------------------------------------------- 简报 */
  function buildBrief(S, variant = 0) {
    const day = todayKey();
    const v = ((variant % 3) + 3) % 3;
    const acc = correctRate(S);
    const streak = streakOf(S);
    const ans = totalAnswered(S);
    const wrong = (S.vocabWrong || []).length;
    const readingLeft = Math.max(0, ((DATA && DATA.reading) || []).length - Object.keys(S.readingDone || {}).length);

    let states;
    if (!ans && !streak) {
      states = [
        `${greeting()}好。目前还没有答题记录，距大英赛 ${daysToContest()} 天，今天先做一篇短文，把数据跑起来。`,
        `${greeting()}好。你还没开始，别急着定计划，先做一篇限时阅读，数据出来再谈方法。`,
        `${greeting()}好。今天还没有学习记录，先读一篇六级短文，三分钟就能启动。`
      ];
    } else if (acc >= 75) {
      states = [
        `${greeting()}好。近七天你做了 ${ans} 题，正确率 ${acc}%，文章是读得懂的，接下来要拿的是速度和长文。`,
        `${greeting()}好。正确率 ${acc}%，说明理解已经稳了，今天不追分数，追篇幅。`,
        `${greeting()}好。连续 ${streak} 天、正确率 ${acc}%，状态在线，可以开始啃长文了。`
      ];
    } else if (acc >= 50) {
      states = [
        `${greeting()}好。近七天你做了 ${ans} 题，正确率 ${acc}%，文章能读懂，分丢在细节和推断上。`,
        `${greeting()}好。正确率 ${acc}%，理解没问题，问题出在选项上——干扰项读得太快就下了判断。`,
        `${greeting()}好。正确率 ${acc}%，正处在爬坡段，今天的重点是把细节题的错误率压下来。`
      ];
    } else {
      states = [
        `${greeting()}好。近七天你做了 ${ans} 题，正确率 ${acc}%，基础还不稳，今天先保准确，再谈速度。`,
        `${greeting()}好。正确率 ${acc}%，说明干扰项对你作用很强，今天只解决一类错题，别铺开。`,
        `${greeting()}好。正确率 ${acc}%，先慢下来把原文读透，这比多做两篇更有用。`
      ];
    }

    let causes;
    if (wrong >= 8) {
      causes = [
        `原因很清楚：错词攒到 ${wrong} 个，其中近义辨析最多，词义边界没建立，选项只能靠印象排除。`,
        `问题不在记不住，而在分不清。${wrong} 个错词里近义词占多数，所以总在两个词之间犹豫。`,
        `错词已经累积 ${wrong} 个，说明背的时候只记了中文，没记搭配，一到选项里就混。`
      ];
    } else if (acc && acc < 60) {
      causes = [
        '原因集中在推断题：你习惯先看选项再回原文，证据链是断的，所以经常选到看似合理的那个。',
        '推理题占比最高，关键句定位不稳，长句一断，理解就散了，选项自然只能靠感觉。',
        '细节题失分最多，长句里的修饰成分没拆开，信息漏了一环，答案就对不上。'
      ];
    } else if (!ans) {
      causes = [
        '现在还没有数据，任何建议都是猜的——先做一篇，才知道是词汇、长句还是题型拖后腿。',
        '缺少练习样本，我不好判断你卡在哪，先用一篇短文摸底，三分钟就有结论。',
        '还没有做题反馈，请先完成一次限时阅读，下一期播报我就能给你具体归因。'
      ];
    } else {
      causes = [
        '错题是分散的，没有明显短板，这说明问题在稳定性，而不是某个知识点没学会。',
        '节奏是连续的，失误集中在个别长句和固定搭配上，属于正常波动，不用焦虑。',
        '基础题稳定，失分点都在难题上，这是提分瓶颈期的典型特征，正常。'
      ];
    }

    let picks;
    if (readingLeft > 0 && (!ans || acc < 70)) {
      picks = [
        `今天就做一件事：从 ${readingLeft} 篇待读里挑最短的一篇，限时八分钟，读完标出每段的转折句。`,
        `建议这样安排：十分钟精读 ${readingLeft} 篇里最短的一篇，先看题目再读正文，最后回原文找证据。`,
        `今天先完成一篇限时阅读，${readingLeft} 篇待读里挑最短的，做完把错题对应到原文句子上。`
      ];
    } else if (wrong > 0) {
      picks = [
        `先清 ${Math.min(wrong, 10)} 个错词，每个词自己造一句例句，再测一轮，答对就移出错题本。`,
        `用十五分钟复习 ${Math.min(wrong, 10)} 个错词，重点区分近义的那几组，边读边说出搭配。`,
        `今天把 ${Math.min(wrong, 10)} 个错词过一遍：先听发音，再默写，最后放进句子里读一遍。`
      ];
    } else if (streak < 3) {
      picks = [
        '连续记录还没稳住，今天学二十分钟就够，重点是不中断，别一上来就给自己加量。',
        '今天先完成二十分钟练习，把连续天数续上；习惯比强度重要，先稳住节奏。',
        '先把节奏固定下来：二十分钟、一篇短文，不求多，求明天还能坐下来。'
      ];
    } else {
      picks = [
        '写三句话复盘今天，用两个新表达替换直白说法，再读一遍——输出会把输入钉牢。',
        '今天写一段三句话摘要，刻意用两个替换词，写完朗读一遍，语感就是这么练出来的。',
        '用三句话总结今天读的内容，加入两个新学的表达，存进表达库，一周后回看一次。'
      ];
    }
    return { state: states[v], cause: causes[v], pick: picks[v], seed: seedOf(day + ':' + v), acc, streak, ans, wrong, readingLeft };
  }

  function statsOf(S, b) {
    let weak = 'steady';
    if (!b.ans && !b.streak) weak = 'start';
    else if (b.wrong >= 5) weak = 'vocab';
    else if (b.readingLeft > 0 && b.acc < 70) weak = 'reading';
    else if (!Object.keys(S.practice?.listening || {}).length) weak = 'listen';
    return {
      ans: b.ans,
      acc: b.acc,
      streak: b.streak,
      today: Number((S.vocabDaily || {})[todayKey()] || 0),
      wrong: b.wrong,
      readingLeft: b.readingLeft,
      contestDays: daysToContest(),
      weak
    };
  }

  // 卡片里只放「一句话结论」，长文案留给播报浮层，避免撑破网格
  // 卡片用「短结论」，播报浮层用「完整口述稿」——两者同源但长度不同
  function cardDo(b) {
    const left = b.readingLeft || 0;
    const wrong = b.wrong || 0;
    if (left > 0 && (!b.ans || b.acc < 70)) return `今天读一篇短文，限时八分钟（还有 ${left} 篇待读）`;
    if (wrong > 0) return `先清 ${Math.min(wrong, 10)} 个错词，再测一轮`;
    return '写三句话复盘，用两个新表达';
  }
  function cardShort(b) {
    const acc = Math.round(b.acc || 0);
    let t;
    if (!b.ans && !b.streak) t = '还没有答题记录，先做一篇短文';
    else if (acc >= 75) t = `正确率 ${acc}%，节奏稳，今天加一篇长文`;
    else if (acc >= 50) t = `正确率 ${acc}%，能读懂，细节题还漏`;
    else t = `正确率 ${acc}%，先保正确率，再谈速度`;
    let s;
    if (b.wrong >= 8) s = `错词 ${b.wrong} 个，多是近义辨析`;
    else if (b.acc && b.acc < 60) s = '错题集中在推断题，证据链没接上';
    else if (!b.ans) s = '没有样本，先做一篇才知道卡在哪';
    else s = '错题分散，没有明显短板';
    return { t, s };
  }
  function normalizeLines(lines) {
    if (!Array.isArray(lines) || lines.length < 3) return null;
    const labels = ['学情', '归因', '建议'];
    const out = [];
    for (let i = 0; i < labels.length; i++) {
      const item = lines.find(x => x && x.k === labels[i]);
      if (!item || typeof item.v !== 'string' || !item.v.trim()) return null;
      out.push({ k: labels[i], v: item.v.trim() });
    }
    const loop = lines.find(x => x && x.k === '提醒');
    if (loop && typeof loop.v === 'string' && loop.v.trim()) out.push({ k: '提醒', v: loop.v.trim() });
    return out;
  }

  function loopText(b) {
    const days = daysToContest();
    const wrong = b.wrong || 0;
    const left = b.readingLeft || 0;
    const readingFirst = left > 0 && (!b.ans || b.acc < 70);
    if (readingFirst) {
      return `这篇做完，今天的学习闭环就完成了；距大英赛 ${days} 天，明天同一时间我只看一个数，细节题正确率。`;
    }
    if (wrong > 0) {
      return `这 ${Math.min(wrong, 10)} 个词清完，今天闭环就完成了；明天同一时间我再报一次你的正确率变化。`;
    }
    return `保持二十分钟的节奏，连续天数就不会断；明天同一时间我会报你的正确率和错题变化。`;
  }
  function localLines(S, b, variant = currentVariant) {
    try {
      const local = buildBrief(S, variant);
      return [
        { k: '学情', v: local.state },
        { k: '归因', v: local.cause },
        { k: '建议', v: local.pick },
        { k: '提醒', v: loopText(local) }
      ];
    } catch (e) {
      return [
        { k: '学情', v: '还没有答题记录，今天先做一篇短文，把数据跑起来。' },
        { k: '归因', v: '没有练习样本，还看不出卡在词汇、长句还是题型。' },
        { k: '建议', v: '现在读一篇六级短文，限时十分钟，做完看错在哪一类题。' },
        { k: '提醒', v: '明天这个时间我再报一次，那时应该能看到你的正确率曲线。' }
      ];
    }
  }

  function readCache() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY_BRIEF) || 'null');
      return value && normalizeLines(value.lines) ? value : null;
    } catch (e) { return null; }
  }

  function writeCache(value) {
    value.part = greeting(); // 记住这份稿子属于哪个时段
    try { localStorage.setItem(KEY_BRIEF, JSON.stringify(value)); } catch (e) {}
  }

  function cacheForToday() {
    const cache = readCache();
    // 问候语随时段变化：早上缓存的稿子晚上不能再用，否则会「晚上好」出现在早上
    return cache && cache.day === todayKey() && cache.part === greeting() ? cache : null;
  }

  function requestBrief(S, b) {
    if (!BRIEF_ENDPOINT) return;
    if (location.protocol === 'file:') return;
    const stats = statsOf(S, b);
    const statsKey = JSON.stringify(stats);
    const day = todayKey();
    const prev = readCache();
    let refreshCount = 0;
    if (prev && prev.day === day) {
      if (prev.statsKey === statsKey) return;
      refreshCount = prev.refreshDay === day ? Number(prev.refreshCount) || 0 : 0;
      if (refreshCount >= MAX_REFRESH) return;
    }
    const requestKey = day + '|' + statsKey;
    if (requestState && requestState.key === requestKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    requestState = { key: requestKey, controller };
    const seed = seedOf(day + '|' + statsKey + '|' + currentVariant);

    fetch(BRIEF_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, stats, seed }),
      signal: controller.signal,
      credentials: 'same-origin'
    }).then(async response => {
      if (response.status === 204 || !response.ok) return;
      const data = await response.json();
      const lines = normalizeLines(data && data.lines);
      if (!lines) return;
      const cache = {
        day,
        lines,
        source: 'agent',
        ts: Date.now(),
        statsKey,
        refreshDay: day,
        refreshCount: refreshCount + 1
      };
      writeCache(cache);
      patchBrief(lines);
    }).catch(() => {}).finally(() => {
      clearTimeout(timer);
      if (requestState && requestState.key === requestKey) requestState = null;
    });
  }

  function patchBrief(lines) {
    activeLines = lines;
    const root = document.querySelector('.dh');
    if (!root) return;
    if (speakState.status !== 'idle') stopSpeak();
    const title = root.querySelector('.dh-verdict__t');
    const cause = root.querySelector('.dh-verdict__s');
    const go = root.querySelector('#dhGo');
    if (title) title.textContent = lines[0].v;
    if (cause) cause.textContent = lines[1].v;
    if (go) go.textContent = lines[2].v;
    const labels = ['学情', '归因', '建议', '提醒'];
    root.querySelectorAll('.dh-brief__line').forEach((el, i) => {
      if (lines[i]) el.innerHTML = `<i>${labels[i]}</i>${esc(lines[i].v)}`;
    });
  }

  /* ---------------------------------------------------------------- 资料 */
  const QUOTES = [
    ['The limits of my language mean the limits of my world.', '语言的边界，就是世界的边界。'],
    ['A different language is a different vision of life.', '换一种语言，就是换一种看世界的方式。'],
    ['Learning never exhausts the mind.', '学习从不会让心智枯竭。'],
    ['To learn a language is to have one more window from which to look at the world.', '学一门语言，是多开一扇看世界的窗。'],
    ['Reading is to the mind what exercise is to the body.', '阅读之于头脑，如运动之于身体。'],
  ];

  function newsPool() {
    const a = (DATA && Array.isArray(DATA.news) && DATA.news.length) ? DATA.news : null;
    if (a) return a;
    const v2 = window.YANBIAN_NEWS_V2;
    if (v2 && Array.isArray(v2.articles) && v2.articles.length) return v2.articles;
    if (Array.isArray(window.YANBIAN_NEWS) && window.YANBIAN_NEWS.length) return window.YANBIAN_NEWS;
    return [];
  }

  function pickNews() {
    const list = newsPool().filter(n => n && (n.images && n.images.length));
    const any = list.length ? list : newsPool();
    if (!any.length) return null;
    return any[seedOf(todayKey() + 'n') % any.length];
  }

  /* ---------------------------------------------------------------- 演示数据 */
  const demoOn = () => /[?&]demo=1/.test(location.search);
  const DEMO = (() => {
    const iso = off => {
      const t = new Date();
      t.setDate(t.getDate() - off);
      const m = String(t.getMonth() + 1).padStart(2, '0');
      const d = String(t.getDate()).padStart(2, '0');
      return t.getFullYear() + '-' + m + '-' + d;
    };
    const daily = {};
    [22, 34, 0, 18, 41, 12, 26].forEach((n, i) => { daily[iso(6 - i)] = n; });
    const reading = {};
    for (let i = 0; i < 14; i++) reading['r' + i] = { correct: i % 3 !== 0 };
    return {
      theme: 'dark',
      checkins: [iso(0), iso(1), iso(2), iso(3), iso(4)],
      vocabDaily: daily,
      practice: { reading, listening: {}, mock: {} },
      vocabWrong: Array.from({ length: 7 }, (_, i) => ({ word: 'w' + i })),
      mistakes: Array.from({ length: 9 }, (_, i) => ({ id: 'm' + i, src: '阅读' })),
      vocabSaved: [], vocabMarked: {}, favExpr: [], favReading: [], favListening: [],
      readingDone: {}, mockRuns: []
    };
  })();

  function pickQuote() {
    return QUOTES[seedOf(todayKey() + 'q') % QUOTES.length];
  }

  /* ---------------------------------------------------------------- 播报 */
  const ZH_PREF = [
    'Xiaoxiao', 'Xiaoyi', 'Yunxi', 'Yunyang', 'Xiaobei', 'Xiaoni',
    'Ting-Ting', 'Mei-Jia', 'Sinji', 'Google 普通话'
  ];
  const ZH_BAD = /Huihui|Kangkang|Yaoyao|Yating|Zhiwei/i;

  let voiceCache = [];
  function refreshVoices() {
    try { voiceCache = (window.speechSynthesis && speechSynthesis.getVoices()) || []; } catch (e) { voiceCache = []; }
    return voiceCache;
  }
  refreshVoices();
  if (window.speechSynthesis) {
    try {
      speechSynthesis.addEventListener('voiceschanged', () => { refreshVoices(); });
    } catch (e) {}
  }

  function zhVoices() {
    const all = voiceCache && voiceCache.length ? voiceCache : safeVoices();
    const isZh = v => /^zh/i.test(v.lang || '');
    // 只认普通话：剔除粤语(zh-HK/zh-yue)、台湾(zh-TW)与「Chinese (Hong Kong/Cantonese)」
    const isPutonghua = v => {
      const n = (v.name || '') + ' ' + (v.lang || '');
      if (/Cantonese|Hong Kong|Taiwan|粤|yue|zh-HK|zh-TW|zh-yue/i.test(n)) return false;
      return /Chinese \(Simplified|PRC|Mandarin|普通话|zh-CN|zh_CN/i.test(n);
    };
    const zh = all.filter(v => isZh(v) && isPutonghua(v));
    return zh.length ? zh : all.filter(isZh);
  }

  function zhVoice() {
    const cands = zhVoices();
    if (!cands.length) return null;
    // 1) 按偏好表逐个人名找
    for (const name of ZH_PREF) {
      const hit = cands.find(v => v.name.includes(name) && !ZH_BAD.test(v.name));
      if (hit) return hit;
    }
    // 2) 找在线/神经音色（听起来最自然）
    const natural = cands.find(v => /Natural|Online|Neural/i.test(v.name) && !ZH_BAD.test(v.name));
    if (natural) return natural;
    // 3) 兜底：排除已知机械音色
    return cands.find(v => !ZH_BAD.test(v.name)) || cands[0];
  }
  window.zhVoice = zhVoice;

  function speechCandidates() {
    const all = voiceCache.length ? voiceCache : refreshVoices();
    const isZh = v => /^zh|Chinese|Mandarin/i.test(v.lang || '');
    const isYue = v => /Cantonese|Hong Kong|Taiwan|zh-HK|zh-TW|zh-yue|粤/i.test((v.name || '') + ' ' + (v.lang || ''));
    const isPutonghua = v => /Chinese \(Simplified|PRC|Mandarin|普通话|zh-CN/i.test((v.name || '') + ' ' + (v.lang || ''));
    let zh = all.filter(v => isZh(v) && !isYue(v) && isPutonghua(v));
    if (!zh.length) zh = all.filter(v => isZh(v) && !isYue(v));
    if (!zh.length) zh = all.filter(isZh);
    const bad = v => ZH_BAD.test(v.name);
    const nat = v => /Natural|Online|Neural/i.test(v.name);
    const out = [];
    const push = arr => arr.forEach(v => { if (v && out.indexOf(v) < 0) out.push(v); });
    const local = v => v.localService !== false; // Chrome: 本地音色 localService = true
    push(zh.filter(v => nat(v) && !bad(v)).slice(0, 1)); // 先试 1 个在线自然音色（最好听）
    push(zh.filter(local));                              // 不行立刻退到本地（含 Huihui/Kangkang/Yaoyao）
    push(zh.filter(v => nat(v) && !bad(v)));             // 再试其它在线
    push(zh);
    out.push(null); // null = 交给引擎自己挑
    return out;
  }

  // 微信 / QQ / 微博内置浏览器：原生语音合成常缺失或被静默拦截，播报走在线女声
  function isInApp() {
    const ua = navigator.userAgent || '';
    return /MicroMessenger|QQBrowser|QQ\/|Weibo/i.test(ua);
  }
  function canNativeZh() {
    return !isInApp() && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }

  /* 微信 / QQ 内置浏览器：先让微信解锁音频通道，否则后面的 play() 会被静默拦截 */
  function weixinUnlock() {
    try {
      if (window.WeixinJSBridge && typeof WeixinJSBridge.invoke === 'function') {
        WeixinJSBridge.invoke('getNetworkType', {}, function () {});
      }
    } catch (e) {}
  }
  document.addEventListener('WeixinJSBridgeReady', weixinUnlock, false);
  weixinUnlock();
  (function () {
    let done = false;
    const unlock = () => {
      if (done || !isInApp()) return;
      done = true;
      try {
        const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=');
        a.volume = 0.01;
        const p = a.play();
        if (p && p.then) p.then(() => { try { a.pause(); } catch (e) {} }).catch(() => {});
      } catch (e) {}
    };
    document.addEventListener('touchstart', unlock, { once: true, passive: true });
    document.addEventListener('touchend', unlock, { once: true, passive: true });
  })();

  // 在线自然女声（百度 TTS）：比系统离线音色自然得多，断网或失败时自动回落到 speakSafe
  let bhAudio = null;
  let audioToken = 0;
  // —— 单实例播放器：任何一次开口前都把上一段硬停，杜绝叠音 ——
  const AUDIO = new Audio();
  AUDIO.preload = 'auto';
  AUDIO.crossOrigin = 'anonymous';
  function hardStop() {
    try { AUDIO.pause(); } catch (e) {}
    try { AUDIO.removeAttribute('src'); AUDIO.load(); } catch (e) {}
    try { window.speechSynthesis.cancel(); } catch (e) {}
    audioPool.forEach(au => { try { au.pause(); } catch (e) {} });
    audioPool.clear();
    audioToken++;
  }  const audioPool = new Set();
  function stopAllAudio() {
    audioToken++;
    audioPool.forEach(au => { try { au.pause(); } catch (e) {} });
    audioPool.clear();
    bhAudio = null;
  }
  function baiduUrl(text, rate) {
    const spd = Math.max(2, Math.min(7, Math.round((rate || 1) * 5)));
    return 'https://fanyi.baidu.com/gettts?lan=zh&text=' + encodeURIComponent(text) +
      '&spd=' + spd + '&source=web';
  }
  function speakBaidu(text, rate) {
    return new Promise(resolve => {
      let done = false;
      const finish = ok => {
        if (done) return; done = true;
        clearTimeout(timer);
        try { if (bhAudio) { bhAudio.onended = null; bhAudio.onerror = null; } } catch (e) {}
        resolve(ok);
      };
      let au;
      try { au = new Audio(); } catch (e) { return resolve(false); }
      try { au.referrerPolicy = 'no-referrer'; } catch (e) {}
      try { au.setAttribute('referrerpolicy', 'no-referrer'); } catch (e) {}
      au.preload = 'auto';
      au.src = baiduUrl(text, rate);
      bhAudio = au;
      const myToken = audioToken;
      audioPool.add(au);
      // 6s 还没结束就当作失败（在线 TTS 被墙/超时）
      const timer = setTimeout(() => { if (!done) { try { au.pause(); } catch (e) {} finish(false); } }, 6000);
      au.onended = () => { audioPool.delete(au); finish(true); };
      au.onerror = () => { audioPool.delete(au); finish(false); };
      const p = au.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          // 播放期间用户又点了一次：这份音频已经过期，立刻停掉，避免两个声音叠在一起
          if (myToken !== audioToken) { try { au.pause(); } catch (e) {} audioPool.delete(au); finish(false); }
        }).catch(() => { audioPool.delete(au); finish(false); });
      }
    });
  }
  /* 生成一段「嘟」的测试音：用来确认是手机外放的问题，还是语音服务的问题 */
  let beepCache = '';
  function beepUrl() {
    if (beepCache) return beepCache;
    const rate = 8000, dur = 0.45, n = Math.floor(rate * dur);
    const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const env = Math.max(0, Math.min(1, t / 0.02, (dur - t) / 0.06));
      dv.setInt16(44 + i * 2, Math.sin(2 * Math.PI * 880 * t) * 0.4 * env * 32767, true);
    }
    beepCache = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    return beepCache;
  }

  /* 播放失败时先把话说清楚：状态、原因、下一步都显示出来，不再空着 */
  function speakFail(say, detail) {
    if (onlineHint) {
      onlineHint.textContent = '⚠️ ' + say;
      onlineHint.style.color = '#ffb4b4';
    }
    if (onlineBox) {
      const row = onlineBox.querySelector('#dh-online-actions');
      if (row) row.style.display = 'flex';
    }
    const note = document.querySelector('.dh-brief__note');
    if (note) note.textContent = say + (detail ? '。' + detail : '');
    if (typeof toast === 'function') toast(say);
  }
  function testSpeaker() {
    try {
      const a = new Audio(beepUrl());
      a.volume = 1;
      const p = a.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (onlineHint) {
            onlineHint.textContent = '🔔 听到「嘟」声说明手机能正常外放，问题在语音服务；请点「重试播放」';
            onlineHint.style.color = '#c9f7d0';
          }
        }).catch(() => {
          if (onlineHint) {
            onlineHint.textContent = '🔇 测试音也没响：请调高手机媒体音量、关闭静音模式；或在微信右上角「···」改用浏览器打开';
            onlineHint.style.color = '#ffb4b4';
          }
        });
      }
    } catch (e) {
      if (onlineHint) onlineHint.textContent = '这台设备不能播放网页音频，请改用浏览器打开';
    }
  }

  /* 移动端在线播放器：微信拦截自动播放时，用户点大按钮（自己的手势）一定能出声 */
  let onlineBox = null, onlineAudio = null, onlineHint = null;
  function ensureOnlinePlayer() {
    if (onlineAudio && onlineAudio.isConnected) { onlineBox.style.display = 'block'; return onlineAudio; }
    hideOnlinePlayer();
    const box = document.createElement('div');
    box.id = 'dh-online-tts';
    // 微信底部有工具栏，固定在底部可能被盖住：内置浏览器里把播放器摆到屏幕中间
    const inapp = isInApp();
    box.style.cssText = inapp
      ? 'position:fixed;left:14px;right:14px;top:50%;transform:translateY(-50%);z-index:2147483300;max-width:520px;margin:0 auto;' +
        'background:rgba(18,14,38,.97);border:1px solid rgba(167,139,250,.45);border-radius:16px;' +
        'box-shadow:0 16px 48px rgba(0,0,0,.6);padding:12px;font:13px/1.5 -apple-system,system-ui,sans-serif;color:#ece9ff'
      : 'position:fixed;left:12px;right:12px;bottom:calc(' + (document.getElementById('demoBar') ? 92 : 16) + 'px + env(safe-area-inset-bottom,0px));z-index:2147483300;max-width:560px;margin:0 auto;' +
        'background:rgba(18,14,38,.97);border:1px solid rgba(167,139,250,.45);border-radius:14px;' +
        'box-shadow:0 10px 36px rgba(0,0,0,.5);padding:10px 12px;font:13px/1.5 -apple-system,system-ui,sans-serif;color:#ece9ff';
    // 微信里原生 <audio controls> 常常不渲染可点的播放键，必须给一个网页按钮
    const play = document.createElement('button');
    play.type = 'button';
    play.id = 'dh-online-play';
    play.textContent = '▶ 播放语音';
    play.style.cssText = 'display:block;width:100%;border:0;border-radius:10px;padding:12px 0;margin-bottom:8px;' +
      'background:linear-gradient(135deg,#7c5cff,#a78bfa);color:#fff;font-size:16px;font-weight:600;cursor:pointer';
    play.onclick = () => { onlineToggle(); };
    const hint = document.createElement('div');
    hint.textContent = '正在加载语音…（若一直没声音，点下面的「测试外放」）';
    hint.style.cssText = 'font-size:12.5px;line-height:1.6;color:#a79fd0;margin-bottom:6px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,.04)';
    const au = document.createElement('audio');
    au.controls = true;
    au.preload = 'auto';
    // 百度 TTS 有防盗链：音频请求不能带 Referer
    try { au.referrerPolicy = 'no-referrer'; } catch (e) {}
    try { au.setAttribute('referrerpolicy', 'no-referrer'); } catch (e) {}
    au.style.cssText = 'width:100%;height:34px;display:block';
    const row = document.createElement('div');
    row.id = 'dh-online-actions';
    row.style.cssText = 'display:flex;gap:8px;margin-top:8px';
    const test = document.createElement('button');
    test.type = 'button';
    test.textContent = '🔔 测试外放';
    test.style.cssText = 'flex:1;border:1px solid rgba(167,139,250,.45);background:rgba(167,139,250,.14);color:#e4ddff;' +
      'border-radius:9px;padding:9px 0;font-size:13px;cursor:pointer';
    test.onclick = () => testSpeaker();
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '↻ 重试播放';
    retry.style.cssText = 'flex:1;border:1px solid rgba(167,139,250,.45);background:rgba(167,139,250,.14);color:#e4ddff;' +
      'border-radius:9px;padding:9px 0;font-size:13px;cursor:pointer';
    retry.onclick = () => {
      const dhPlay = document.getElementById('dhPlay');
      if (dhPlay) dhPlay.click();
      else onlineToggle();
    };
    row.appendChild(test); row.appendChild(retry);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '收起';
    close.style.cssText = 'display:block;width:100%;margin-top:8px;border:0;background:rgba(167,139,250,.16);color:#d9d2ff;' +
      'border-radius:8px;padding:6px 14px;font-size:12px;cursor:pointer';
    close.onclick = () => { stopSpeak(); };
    box.appendChild(play); box.appendChild(hint); box.appendChild(au); box.appendChild(row); box.appendChild(close);
    document.body.appendChild(box);
    onlineBox = box; onlineAudio = au; onlineHint = hint;
    return au;
  }
  function onlineToggle() {
    const au = onlineAudio;
    if (!au) return;
    // 这次点击本身就是微信认可的用户手势，直接 play 不会被视为“自动播放”
    if (!au.paused) {
      try { au.pause(); } catch (e) {}
      if (speakState.status === 'playing') { speakState.status = 'paused'; setPlayLabel('继续播放'); }
      if (onlineHint) onlineHint.textContent = '已暂停 · 点「播放语音」继续';
      return;
    }
    if (au.readyState === 0 && au.src) { try { au.load(); } catch (e) {} }
    const p = au.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (speakState.status === 'paused' || speakState.status === 'idle') {
          speakState.status = 'playing';
          setPlayLabel('暂停');
        }
        if (onlineHint) {
          onlineHint.textContent = '正在播放 · 可暂停或收起';
          onlineHint.style.color = '#a79fd0';
        }
      }).catch(err => {
        if (err && err.name === 'NotAllowedError') {
          speakFail('微信拦住了自动播放', '请再点一次上面的「播放语音」按钮');
        } else {
          speakFail('播放失败：音频没能加载', '请检查网络后点「重试播放」；也可以点「测试外放」确认手机能出声');
        }
      });
    }
  }
  function hideOnlinePlayer() {
    if (onlineAudio) { try { onlineAudio.pause(); } catch (e) {} }
    if (onlineBox && onlineBox.parentNode) { try { onlineBox.parentNode.removeChild(onlineBox); } catch (e) {} }
    onlineBox = null; onlineAudio = null; onlineHint = null;
  }

  function speakOnlineZh(text, rate) {
    return new Promise(resolve => {
      let au;
      try { au = ensureOnlinePlayer(); } catch (e) { return resolve(false); }
      let done = false, started = false;
      const finish = ok => {
        if (done) return; done = true;
        clearTimeout(timer);
        try { au.onended = null; au.onerror = null; } catch (e) {}
        resolve(ok);
      };
      au.src = baiduUrl(text, rate);
      bhAudio = au;
      const myToken = audioToken;
      audioPool.add(au);
      au.onplaying = () => {
        started = true;
        clearTimeout(timer);
        if (onlineHint) {
          onlineHint.textContent = '正在播放 · 可暂停或收起';
          onlineHint.style.color = '#a79fd0';
        }
      };
      au.onended = () => { audioPool.delete(au); finish(true); };
      au.onerror = () => {
        audioPool.delete(au);
        if (onlineHint) {
          onlineHint.textContent = '在线语音加载失败，正在改用系统语音…';
          onlineHint.style.color = '#ffd479';
        }
        finish(false);
      };
      const timer = setTimeout(() => {
        if (done || started) return;
        audioPool.delete(au);
        finish(false);
      }, 9000);
      try { au.load(); } catch (e) {}
      const p = au.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (myToken !== audioToken) { try { au.pause(); } catch (e) {} audioPool.delete(au); finish(false); }
        }).catch(err => {
          // 微信拦截自动播放：不判失败，保留播放器等用户点「播放语音」（end 后继续下一行）
          if (err && err.name === 'NotAllowedError') {
            clearTimeout(timer);
            if (onlineHint) {
              onlineHint.textContent = '微信拦住了自动播放：请点上方「播放语音」按钮继续';
              onlineHint.style.color = '#ffd479';
            }
            if (speakState.status === 'playing') { speakState.status = 'paused'; setPlayLabel('继续播放'); }
          }
        });
      }
    });
  }

  function speakZh(text, rate) {
    hardStop();
    if (canNativeZh()) {
      // 直接用系统里的那一个普通话音色：不等待网络女声，点了就出声
      return speakSafe(text, 'zh-CN', rate);
    }
    return speakOnlineZh(text, rate).then(ok => {
      if (ok) return true;
      // 百度被墙 / 防盗链拦下：微信里也再试一次系统语音，能响总比没声音好
      if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
        if (onlineHint) {
          onlineHint.textContent = '已改用系统语音播放（音色可能不如在线女声自然）';
          onlineHint.style.color = '#ffd479';
        }
        return speakSafe(text, 'zh-CN', rate);
      }
      return false;
    });
  }
  function speakSafe(text, lang, rate) {
    hardStop();
    return new Promise(resolve => {
      if (!window.speechSynthesis) return resolve(false);
      const list = speechCandidates().slice(0, 1); // 只用一个音色，绝不中途换声
      let i = 0;
      let done = false;
      const finish = ok => { if (done) return; done = true; resolve(ok); };
      const tryNext = () => {
        if (done) return;
        if (i >= list.length) return finish(false);
        const v = list[i++];
        try { console.info('[speak] try', v ? v.name : 'engine-default'); } catch (e) {}
        try { speechSynthesis.cancel(); } catch (e) {}
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang || 'zh-CN';
        u.rate = rate || 1;
        u.volume = 1;
        if (v) u.voice = v;
        let started = false;
        let timer = 0;
        u.onstart = () => { started = true; clearTimeout(timer); };
        u.onend = () => { clearTimeout(timer); started ? finish(true) : tryNext(); };
        u.onerror = () => { clearTimeout(timer); tryNext(); };
        // 1.1s 还没开口就换下一个候选（远程音色连不上时就是这里救场）
        timer = setTimeout(() => {
          if (done || started) return;
          try { speechSynthesis.cancel(); } catch (e) {}
          tryNext();
        }, 3500);
        try { setTimeout(() => { try { speechSynthesis.speak(u); } catch (e) { clearTimeout(timer); tryNext(); } }, 60); } catch (e) { clearTimeout(timer); tryNext(); }
      };
      tryNext();
    });
  }

  const speakState = { status: 'idle', idx: -1, timer: 0, generation: 0 };

  function setPlayLabel(text) {
    const btn = document.getElementById('dhPlay');
    if (btn) {
      const span = btn.querySelector('span');
      if (span) span.textContent = text;
    }
  }

  function clearLive() {
    document.querySelectorAll('.dh-brief__line.is-live').forEach(n => n.classList.remove('is-live'));
  }

  function stopSpeak(reset = true) {
    speakState.generation++;
    stopAllAudio();
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
    clearTimeout(speakState.timer);
    speakState.status = 'idle';
    speakState.idx = -1;
    clearLive();
    const root = document.querySelector('.dh');
    if (root) root.classList.remove('is-speaking');
    const btn = document.getElementById('dhSpeak');
    if (btn) btn.setAttribute('aria-pressed', 'false');
    if (reset) { hideOnlinePlayer(); setPlayLabel('开始播放'); }
  }

  function finishSpeak(textOnly = false) {
    stopSpeak(false);
    hideOnlinePlayer();
    setPlayLabel(textOnly ? '仅文字' : '再播一次');
  }

  function pauseSpeak() {
    if (speakState.status !== 'playing') return;
    audioPool.forEach(au => { try { au.pause(); } catch (e) {} });
    try { window.speechSynthesis.pause(); } catch (e) {}
    speakState.status = 'paused';
    setPlayLabel('继续播放');
  }

  function resumeSpeak() {
    if (speakState.status !== 'paused') return;
    if (audioPool.size) {
      audioPool.forEach(au => { try { au.play().catch(() => {}); } catch (e) {} });
    } else {
      try { window.speechSynthesis.resume(); } catch (e) {}
    }
    speakState.status = 'playing';
    setPlayLabel('暂停');
  }

  function speakLines(lines, onStep) {
    stopSpeak(false);
    stopAllAudio();
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
    const root = document.querySelector('.dh');
    if (root) root.classList.add('is-speaking');
    const btn = document.getElementById('dhSpeak');
    if (btn) btn.setAttribute('aria-pressed', 'true');
    const generation = speakState.generation;

    speakState.status = 'playing';
    setPlayLabel('暂停');
    let i = 0;
    const step = () => {
      if (generation !== speakState.generation || speakState.status !== 'playing') return;
      if (i >= lines.length) { finishSpeak(); return; }
      speakState.idx = i;
      clearLive();
      onStep && onStep(i);
      speakZh(lines[i].v, 1).then(ok => {
        if (generation !== speakState.generation) return;
        if (!ok && i === 0) {
          // 首句就没出声：在线女声和系统语音都没成功，明确告诉用户原因与下一步
          speakState.status = 'text';
          setPlayLabel('仅文字');
          speakFail('语音播放失败：这台设备没能出声',
            '请调高手机媒体音量后点「重试播放」，或点「测试外放」确认手机能响；仍无声可在微信右上角「···」改用浏览器打开');
          return;
        }
        speakState.timer = setTimeout(() => { i++; step(); }, 260);
      });
    };
    step();
  }

  function speakOne(line, index, lineEls) {
    hardStop();
    // 点某一行单独听：先把在播的音频与合成队列清掉，避免两个声音叠在一起
    stopAllAudio();
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
    stopSpeak(false);
    speakState.status = 'playing';
    speakState.idx = index;
    setPlayLabel('暂停');
    clearLive();
    if (lineEls[index]) lineEls[index].classList.add('is-live');
    const generation = speakState.generation;
    speakZh(line.v, 1).then(() => {
      if (generation !== speakState.generation) return;
      finishSpeak();
    });
  }

  /* ---------------------------------------------------------------- 图标 */
  const ICON = {
    reading: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 5.5v15"/>',
    writing: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z"/>',
    vocab: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v11"/>',
    listening: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="14" width="4" height="6" rx="1.6"/><rect x="17.5" y="14" width="4" height="6" rx="1.6"/>',
    news: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    sound: '<path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8"/>',
  };
  const icon = (k, cls = '') =>
    `<svg class="dh-ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;

  /* ---------------------------------------------------------------- 渲染 */
  /* 封面缓存：同一张图只请求一次，之后每次进概览都同步上屏，不再闪白 */
  const coverState = new Map();
  /* 桌面首屏会把概览整块搬进未挂载的 dashWrap，
     所以找卡片不能只查 document，要记住上一次渲染出来的根节点 */
  let lastDh = null;
  function newsCard() {
    return (lastDh && lastDh.querySelector('.dh-news')) || document.querySelector('.dh-news');
  }
  function coverEntry(url) {
    let e = coverState.get(url);
    if (e) return e;
    e = { status: 'loading', waiters: [] };
    coverState.set(url, e);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      e.status = 'ok';
      e.waiters.splice(0).forEach(fn => fn(true));
    };
    img.onerror = () => {
      e.status = 'fail';
      e.waiters.splice(0).forEach(fn => fn(false));
    };
    img.src = url;
    return e;
  }
  function coverReady(url) {
    const e = url && coverState.get(url);
    return !!e && e.status === 'ok';
  }
  function whenCover(url, cb) {
    const e = coverEntry(url);
    if (e.status === 'ok') return cb(true);
    if (e.status === 'fail') return cb(false);
    e.waiters.push(cb);
  }

  function newsInner(news) {
    const cover = (news && news.images && news.images[0]) || '';
    const title = news ? (news.title || news.titleZh || '') : '暂无外刊';
    const meta = news
      ? [news.level || '', news.words ? `${news.words} 词` : '', news.source || ''].filter(Boolean).join(' · ')
      : '';
    const ready = coverReady(cover);
    return `
      <div class="dh-news__shot${ready ? ' has-cover' : ''}" data-cover="${esc(cover)}"${ready ? ` style="background-image:url(&quot;${esc(cover)}&quot;)"` : ''}>
        <span class="dh-news__badge" data-lv="${esc(((news && news.level) || '外刊').toUpperCase())}">${esc((news && news.level) || '外刊')}</span>
      </div>
      <div class="dh-news__body">
        <p class="dh-lab">今日外刊</p>
        <h3 class="dh-news__t">${esc(title)}</h3>
        <p class="dh-news__m">${esc(meta || '每天一篇，三分钟读完')}</p>
        <button type="button" class="dh-link dh-link--gold" id="dhNews">读这篇</button>
      </div>`;
  }

  function loadCover() {
    const card = newsCard();
    const shot = card && card.querySelector('.dh-news__shot');
    if (!shot) return;
    const url = shot.dataset.cover;
    if (!url) { card.classList.add('is-empty'); return; }
    const shown = shot.classList.contains('has-cover') && shot.dataset.coverReady === url;
    if (shown) return;
    whenCover(url, ok => {
      if (shot.dataset.cover !== url) return;
      if (ok) {
        shot.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
        shot.dataset.coverReady = url;
        shot.dataset.coverRetry = '0';
        card.classList.remove('is-empty');
        shot.classList.add('has-cover');
      } else if (!shot.classList.contains('has-cover')) {
        card.classList.add('is-empty');
        const tries = Number(shot.dataset.coverRetry || 0);
        if (tries < 3) {
          shot.dataset.coverRetry = String(tries + 1);
          setTimeout(() => {
            if (shot.classList.contains('has-cover')) return;
            coverState.delete(url);
            loadCover();
          }, 2500);
        }
      }
    });
  }

  /* 页面启动即预取当天外刊封面，进概览时通常已解码完成 */
  (function prefetchDailyCover() {
    let tries = 0;
    const tick = () => {
      const news = pickNews();
      if (news) {
        const url = (news.images && news.images[0]) || '';
        if (url) coverEntry(url);
        return;
      }
      if (tries++ < 40) setTimeout(tick, 500);
    };
    tick();
  })();

  function patchNews(card, news) {
    card.innerHTML = newsInner(news);
    card.querySelector('#dhNews')?.addEventListener('click', () => navigate('news'));
    loadCover();
  }

  function render(preferCache = true) {
    stopSpeak();
    const root = document.getElementById('view-dashboard');
    if (!root) return;
    // 演示数据已由 demo-seed.js 写进 localStorage，这里统一读真实状态
  const S = getS();
    const day = todayKey();
    const b = buildBrief(S, currentVariant);
    const cached = preferCache ? cacheForToday() : null;
    const lines = cached ? normalizeLines(cached.lines) : localLines(S, b, currentVariant);
    const week = last7(S);
    const maxWeek = Math.max(1, ...week.map(w => w.n));
    const weekTotal = week.reduce((n, w) => n + w.n, 0);
    const todayWords = (S.vocabDaily || {})[day] || 0;
    const checked = (S.checkins || []).includes(day);
    const news = pickNews();
    const quote = pickQuote();
    const dateText = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
    activeBrief = b;
    activeLines = lines;
    activeQuote = quote;

    const bars = week.map(w => `
      <li class="dh-week__d${w.isToday ? ' is-today' : ''}">
        <span class="dh-week__bar" style="--h:${w.n ? Math.max(8, Math.round((w.n / maxWeek) * 100)) + '%' : '4px'}"></span>
        <span class="dh-week__lab">${w.label}</span>
      </li>`).join('');

    const newsCover = (news && news.images && news.images[0]) || '';
    const acts = [
      { v: 'reading', name: '阅读', note: b.readingLeft ? `${b.readingLeft} 篇待读` : '今天已读', k: 'reading' },
      { v: 'vocab', name: '词汇', note: b.wrong ? `${b.wrong} 个待复习` : '错词已清', k: 'vocab' },
      { v: 'writing', name: '写作', note: '三句话起笔', k: 'writing' },
      { v: 'listening', name: '听说', note: '跟读五分钟', k: 'listening' },
    ].map(a => `
      <button type="button" class="dh-act" data-goto="${a.v}">
        ${icon(a.k, 'dh-act__ic')}
        <span class="dh-act__t">${a.name}</span>
        <span class="dh-act__n">${esc(a.note)}</span>
        ${icon('arrow', 'dh-act__go')}
      </button>`).join('');

    root.innerHTML = `
      <section class="dh" data-state="idle">
        <header class="dh-top">
          <p class="dh-top__when">${esc(dateText)} · ${greeting()}好</p>
          <div class="dh-top__right">
            <span class="dh-pill${checked ? ' is-done' : ''}" id="dhCheck" role="button" tabindex="0" aria-label="${checked ? '今日已打卡' : '今日打卡'}">
              ${checked ? icon('check') + '已打卡' : '打卡'}
            </span>
            <span class="dh-pill dh-pill--ghost">距大英赛 ${daysToContest()} 天</span>
          </div>
        </header>

        <div class="dh-grid">
          <article class="dh-card dh-verdict">
            <div class="dh-verdict__main">
              <p class="dh-lab">今日</p>
              <div class="dh-verdict__row">
                <h2 class="dh-verdict__t">${esc(cardShort(b).t)}</h2>
                <p class="dh-verdict__s">${esc(cardShort(b).s)}</p>
                <div class="dh-verdict__foot">
                  <button type="button" class="dh-link" id="dhReroll">换一条</button>
                  <button type="button" class="dh-link dh-link--gold" id="dhGo">${esc(cardDo(b))}</button>
                </div>
              </div>
            </div>
            <ul class="dh-verdict__stats">
              <li><b>${todayWords}</b><span>今日记词</span></li>
              <li><b>${b.streak}</b><span>连续天数</span></li>
              <li><b>${b.acc}%</b><span>正确率</span></li>
            </ul>
          </article>

          <article class="dh-card dh-speak">
            <div class="dh-speak__head">
              <p class="dh-lab">AI 播报</p>
              <span class="dh-speak__tag">学情 · ${Math.round(b.streak)} 天</span>
            </div>
            <div class="dh-wave" aria-hidden="true">
              ${Array.from({ length: 16 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}
            </div>
            <button type="button" class="dh-speak__btn" id="dhSpeak" aria-pressed="false">
              ${icon('sound')}<span>听今天的学情</span>
            </button>
          </article>

          <article class="dh-card dh-week">
            <p class="dh-lab">近 7 日 · 记词</p>
            <ul class="dh-week__list">${bars}</ul>
            <div class="dh-week__foot">
              <span><b>${weekTotal}</b> 词 · 近 7 日</span>
              <span><b>${b.ans}</b> 累计答题</span>
            </div>
          </article>

          <article class="dh-card dh-news${newsCover && !coverReady(newsCover) ? ' is-empty' : ''}">
            ${newsInner(news)}
          </article>

          <article class="dh-card dh-quote">
            <p class="dh-lab">今日一句</p>
            <p class="dh-quote__en">${esc(quote[0])}</p>
            <p class="dh-quote__zh">${esc(quote[1])}</p>
            <button type="button" class="dh-link" id="dhSay">${icon('sound', 'dh-ic--sm')}读这句</button>
          </article>

          <nav class="dh-acts">${acts}</nav>
        </div>

        <div class="dh-brief" id="dhBrief" hidden aria-hidden="true">
          <div class="dh-brief__veil" data-close></div>
          <div class="dh-brief__sheet" role="dialog" aria-modal="true" aria-label="今日学情播报">
            <header class="dh-brief__head">
              <div>
                <p class="dh-lab">AI 播报 · 文字稿</p>
                <p class="dh-brief__date">${esc(dateText)}</p>
              </div>
              <button type="button" class="dh-brief__close" data-close aria-label="关闭">✕</button>
            </header>
            <div class="dh-brief__lines">
              ${lines.map(l => `<p class="dh-brief__line"><i>${esc(l.k)}</i>${esc(l.v)}</p>`).join('')}
            </div>
            <footer class="dh-brief__foot">
              <button type="button" class="dh-brief__play" id="dhPlay">${icon('sound')}<span>开始播放</span></button>
              <p class="dh-brief__note">语音为在线自然女声，断网时自动改用系统音色</p>
            </footer>
          </div>
        </div>
      </section>`;

    bind(root, S, b, quote);
    lastDh = root.querySelector('.dh');
    loadCover();
    if (preferCache) requestBrief(S, b);
  }

  function bind(root, S, b, quote) {
    const brief = root.querySelector('#dhBrief');
    const playBtn = root.querySelector('#dhPlay');
    const getLines = () => activeLines || localLines(S, b, currentVariant);
    const briefRoot = () => brief.closest('.dh') || document.querySelector('.dh') || root;

    const startPlay = () => {
      const now = Date.now();
      if (now - (speakState.lastAt || 0) < 260) return; // 连点去抖：260ms 内的重复点击直接吞掉
      speakState.lastAt = now;
      if (speakState.status === 'playing') { pauseSpeak(); return; }
      if (speakState.status === 'paused') { resumeSpeak(); return; }
      const lineEls = [...briefRoot().querySelectorAll('.dh-brief__line')];
      speakLines(getLines(), i => {
        lineEls.forEach((el, k) => el.classList.toggle('is-live', k === i));
      });
    };

    const openBrief = () => {
      const lines = getLines();
      // 关键：必须在这用户点击的手势栈里第一时间开口，微信才认这次播放
      startPlay();
      const labels = ['学情', '归因', '建议', '提醒'];
      briefRoot().querySelectorAll('.dh-brief__line').forEach((el, i) => {
        el.innerHTML = `<i>${labels[i]}</i>${esc(lines[i].v)}`;
      });
      brief.hidden = false;
      brief.setAttribute('aria-hidden', 'false');
      const noteEl = brief.querySelector('.dh-brief__note');
      if (noteEl) {
        noteEl.textContent = (zhVoice() || isInApp())
          ? '语音为在线自然女声，点一次会按顺序播完全部卡片'
          : '本机没有中文音色，播放时会逐行高亮，文字稿可直接阅读';
      }
      requestAnimationFrame(() => {
        brief.classList.add('is-open');
        brief.querySelector('.dh-brief__close')?.focus({ preventScroll: true });
        try { brief.scrollIntoView({ block: 'center' }); } catch (e) {}
      });
    };
    const closeBrief = () => {
      stopSpeak();
      brief.classList.remove('is-open');
      brief.setAttribute('aria-hidden', 'true');
      setTimeout(() => { brief.hidden = true; }, 220);
    };
    closeBriefHandler = closeBrief;

    brief.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) closeBrief();
    });

    root.querySelector('#dhSpeak')?.addEventListener('click', openBrief);
    root.querySelector('#dhReroll')?.addEventListener('click', () => {
      currentVariant = (currentVariant + 1) % 3;
      render(false);
    });
    const checkIn = () => {
      const st = getS();
      if ((st.checkins || []).includes(todayKey())) return;
      st.checkins = st.checkins || [];
      st.checkins.push(todayKey());
      Y.save && Y.save();
      Y.updateChrome && Y.updateChrome();
      toast && toast('已打卡 · 第 ' + streakOf(st) + ' 天');
      render(true);
    };
    root.querySelector('#dhCheck')?.addEventListener('click', checkIn);
    root.querySelector('#dhCheck')?.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); checkIn(); }
    });
    root.querySelector('#dhGo')?.addEventListener('click', () => {
      const target = (b.readingLeft > 0 || !b.ans) ? 'reading' : (b.wrong ? 'vocab' : 'writing');
      navigate(target);
    });
    root.querySelector('#dhNews')?.addEventListener('click', () => navigate('news'));
    root.querySelector('#dhSay')?.addEventListener('click', () => {
      if (Y.speak && activeQuote) Y.speak(activeQuote[0], 0.92);
    });

    root.querySelectorAll('.dh-act').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.goto));
    });

    playBtn?.addEventListener('click', startPlay);

    root.querySelectorAll('.dh-brief__line').forEach((el, i) => {
      el.addEventListener('click', () => speakOne(getLines()[i], i, [...briefRoot().querySelectorAll('.dh-brief__line')]));
    });
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && closeBriefHandler) closeBriefHandler();
  });

  /* ---------------------------------------------------------------- 挂载 */
  const R = Y.RENDERERS;
  if (R) {
    R.dashboard = function () {
      render(true);
      /* 外刊数据/封面可能比本脚本晚到：只补一次，已有真实标题就不再重绘，避免封面闪白 */
      let tries = 0;
      const ensureNews = () => {
        const card = newsCard();
        if (!card) return;
        const news = pickNews();
        if (news) {
          const t = card.querySelector('.dh-news__t');
          if (!t || !t.textContent.trim() || t.textContent.trim() === '暂无外刊') patchNews(card, news);
          else loadCover();
          return;
        }
        if (tries++ < 30) setTimeout(ensureNews, 400);
      };
      setTimeout(ensureNews, 0);
    };
    R.dashboard.__dh = true;
    if (typeof Y.currentView === 'function' && Y.currentView() === 'dashboard') R.dashboard();
  }
})();

/* 首次进入时容器尺寸可能还没算完，导致卡片挤在中间；这里强制重排一次 */
(function () {
  if (window.__dhRelayout) return;
  window.__dhRelayout = 1;
  var n = 0;
  function kick() {
    var dh = document.querySelector('.dh');
    if (!dh) return;
    // 面板里首次插入时，入场动画会先停在透明首帧，看起来像「没渲染出来」；
    // 补到完成态，让首次打开与关掉再进完全一致（普通页保留入场动画）
    var settle = function () {
      if (!dh.closest('.vd-panel__body')) return;
      try {
        dh.getAnimations({ subtree: true }).forEach(function (a) {
          var t = a.effect && a.effect.getTiming ? a.effect.getTiming() : null;
          if (t && t.iterations === Infinity) return;
          try { a.finish(); } catch (e) {}
        });
      } catch (e) {}
    };
    settle();
    void dh.offsetWidth;
    // 面板内滚轮步长放慢：把 wheel 事件统一到面板容器上，步长 ×0.8（避免滚动过快）
    (function () {
      var host = dh.closest('.vd-panel__body');
      if (!host || host.__wheelFix) return;
      host.__wheelFix = 1;
      host.style.overscrollBehavior = 'contain';
      host.addEventListener('wheel', function (e) {
        if (e.ctrlKey) return;
        var max = host.scrollHeight - host.clientHeight;
        if (max <= 0) return;
        var dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 16;
        else if (e.deltaMode === 2) dy *= host.clientHeight;
        var next = host.scrollTop + dy * 0.8;
        if ((next <= 0 && dy < 0) || (next >= max && dy > 0)) return;
        e.preventDefault();
        host.scrollTop = next;
      }, { passive: false });
    })();
    // 首帧后把滚动位置钉回顶部（面板入场动画期间偶发非 0 偏移）
    [320, 900, 1600].forEach(function (ms) {
      setTimeout(function () {
        var h2 = dh.closest('.vd-panel__body');
        if (h2) h2.scrollTop = 0;
      }, ms);
    });    // 首次绘制强制提升为合成层再撤回，避免渐变/毛玻璃首帧只画一半
    try {
      dh.style.willChange = 'transform';
      dh.style.transform = 'translateZ(0)';
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          dh.style.transform = '';
          dh.style.willChange = '';
          settle();
        });
      });
    } catch (e) {}
    window.dispatchEvent(new Event('resize'));
    var host = dh.closest('.vd-panel__body') || dh.parentElement;
    if (host) { host.style.overflowY = 'auto'; host.style.overflowX = 'hidden'; host.scrollTop = 0; }
    // 自愈：若检测到卡片互相压住，切到「无 areas + 显式栅格」的兜底排版
    try {
      var grid = dh.querySelector('.dh-grid');
      if (grid) {
        var rs = [].map.call(grid.children, function (c) { return c.getBoundingClientRect(); });
        var hit = false;
        for (var i = 0; i < rs.length && !hit; i++) {
          for (var k = i + 1; k < rs.length; k++) {
            var a = rs[i], b = rs[k];
            if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) { hit = true; break; }
          }
        }
        if (hit) { dh.classList.add('dh--safe'); window.dispatchEvent(new Event('resize')); }
      }
    } catch (e) {}
    if (n++ < 4) setTimeout(kick, 140);
  }
  document.addEventListener('DOMContentLoaded', kick);
  window.addEventListener('load', kick);
  new MutationObserver(function () { if (document.querySelector('.dh')) kick(); })
    .observe(document.body, { childList: true, subtree: true });
})();