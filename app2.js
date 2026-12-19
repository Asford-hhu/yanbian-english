/* ============================================================
   砚边 · 后半模块渲染器
   词汇 / 听说 / 错题本 / 模考计时 / 进度 / 资源导航
   由 app.js 的 init() 调用 window.__registerLateRenderers() 挂载
   ============================================================ */

(function registerLateRenderers() {
  'use strict';
  const { $, $$, esc, DATA, toast, speak, speakWord, addMistake, navigate } = window.__YANBIAN__;
  const R = window.__YANBIAN__.RENDERERS;
  const getS = () => window.__YANBIAN__.getS();
  const save = () => window.__YANBIAN__.save();
  const reviewAct = k => { const f = window.__YANBIAN__ && window.__YANBIAN__.reviewAct; if (f) f(k); };

  /* ---------- 词汇：四六级词库（音标/英美音/词形/短语 + 随机刷新 + 已记背次数） ---------- */
  // 合并完整四六级词库 + 旧1500词库，按单词去重（已移除精讲模块）
  // 词库 3.2MB 由 lazy-data.js 在启动后预取到达时回填（__ybOnData），避免阻塞首屏
  const VOCAB_ALL = [];
  let VOCAB_LEVEL_COUNT = {};
  function rebuildVocab() {
    if (VOCAB_ALL.length) return;
    const seen = new Set();
    const push = (v) => {
      const k = String(v.word || '').toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k); VOCAB_ALL.push(v);
    };
    (window.YANBIAN_CET_VOCAB || []).forEach(v => push(v));
    (window.YANBIAN_VOCAB_1500 || []).forEach(v => push(v));
    // 各难度词条数：筛选 chip 的计数只算一次
    VOCAB_LEVEL_COUNT = VOCAB_ALL.reduce((m, v) => { const k = v.level; if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
  }
  rebuildVocab();
  window.__ybOnData = (view) => { if (view === 'vocab') rebuildVocab(); };
  // 供 vocab-quiz.js / dict-pop.js 复用词库（数组原地填充，引用保持有效）
  window.__YANBIAN__.VOCAB_ALL = VOCAB_ALL;
  // Fisher-Yates 洗牌：每次进入词汇模块换一批顺序，方便日积月累不同的词
  const shuffleWords = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  R.vocab = function () {
    const root = $('#view-vocab');
    const S = getS();
    if (!S.vocabMarked || typeof S.vocabMarked !== 'object' || Array.isArray(S.vocabMarked)) S.vocabMarked = {};
    const PAGE = 24;
    const MAX_SHOWN = 120;
    let filter = 'all';       // all | marked | saved | 四级 | 六级
    let query = '';
    let shown = PAGE;
    let pool = shuffleWords(VOCAB_ALL);   // 进入模块先随机打乱，点「换一批」重新打乱

    const markedTimes = (w) => S.vocabMarked[w] || 0;
    const markedWordCount = () => Object.keys(S.vocabMarked).filter(w => S.vocabMarked[w] > 0).length;
    const totalMarkTimes = () => Object.keys(S.vocabMarked).reduce((n, w) => n + (S.vocabMarked[w] > 0 ? S.vocabMarked[w] : 0), 0);

    const matches = () => {
      const q = query.trim().toLowerCase();
      let list = pool.filter(v => {
        if (filter === 'marked' && !markedTimes(v.word)) return false;
        if (filter === 'saved' && !S.vocabSaved.includes(v.word)) return false;
        if ((filter === '四级' || filter === '六级') && v.level !== filter) return false;
        if (q && !(v.word.toLowerCase().includes(q) || (v.meaning || '').includes(q) || (v.sentence || '').toLowerCase().includes(q))) return false;
        return true;
      });
      if (filter === 'marked') list = list.slice().sort((a, b) => markedTimes(b.word) - markedTimes(a.word));
      /* 生词本里可能有站内词库没有的词（阅读查词收录），它们不在 pool 里，需要补进来 */
      if (filter === 'saved') {
        const known = {};
        VOCAB_ALL.forEach(v => { known[String(v.word).toLowerCase()] = 1; });
        const extra = (S.vocabSaved || [])
          .filter(w => !known[String(w).toLowerCase()])
          .filter(w => !q || String(w).toLowerCase().includes(q))
          .map(w => {
            const meta = (S.vocabExtra && S.vocabExtra[w]) || {};
            return {
              word: w,
              meaning: meta.zh || '（阅读查词收录，暂无中文释义）',
              phonetic: meta.phonetic || '',
              level: '',
              isExtra: true
            };
          });
        list = list.concat(extra);
      }
      return list;
    };

    const cardHtml = (v) => {
      const saved = S.vocabSaved.includes(v.word);
      const times = markedTimes(v.word);
      const lvl = v.level === '六级' ? '<span class="tag tag--pine">六级</span>'
        : v.level === '四级' ? '<span class="tag">四级</span>' : '';
      const phonetic = v.phonetic ? `<span class="word-card__phonetic">/${esc(v.phonetic)}/</span>` : '';
      const forms = (v.forms && v.forms.length)
        ? `<div class="word-card__extra"><b>词形</b> ${v.forms.map(f => `${esc(f.label)} <i>${esc(f.word)}</i>`).join(' · ')}</div>` : '';
      const phrases = (v.phrases && v.phrases.length)
        ? `<div class="word-card__extra"><b>短语</b> ${v.phrases.map(p => `${esc(p.en)}（${esc(p.zh)}）`).join('；')}</div>` : '';
      const syns = (v.synonyms && v.synonyms.length)
        ? `<div class="word-card__extra word-card__syn"><b>近义</b> ${v.synonyms.map(s => `<i>${esc(s.en)}${s.zh ? `（${esc(s.zh)}）` : ''}</i>`).join(' · ')}</div>` : '';
      const ants = (v.antonyms && v.antonyms.length)
        ? `<div class="word-card__extra word-card__ant"><b>反义</b> ${v.antonyms.map(a => `<i>${esc(a.en)}${a.zh ? `（${esc(a.zh)}）` : ''}</i>`).join(' · ')}</div>` : '';
      const sentence = v.sentence ? `<p class="word-card__sentence">${highlightWord(v.sentence, v.word)}</p>` : '';
      return `<div class="card card--hover word-card">
        <div class="word-card__head">
          <div><span class="word-card__word">${esc(v.word)}</span>${phonetic}${v.pos ? `<span class="word-card__pos">${esc(v.pos)}</span>` : ''}${lvl}</div>
          <div class="word-card__pron">
            <button class="pron-btn" data-word="${esc(v.word)}" data-accent="us" title="美音">美 ▶</button>
            <button class="pron-btn" data-word="${esc(v.word)}" data-accent="uk" title="英音">英 ▶</button>
          </div>
        </div>
        <div class="word-card__meaning">释义：${esc(v.meaning)}</div>
        ${forms}${phrases}${syns}${ants}${sentence}
        <div class="word-card__actions">
          ${v.sentence ? `<button class="speak-btn" data-speak="${esc(v.sentence)}"><svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15 9a4 4 0 0 1 0 6"/></svg>读例句</button>` : ''}
          <button class="btn btn--sm ${times ? 'btn--pine' : ''}" data-mark="${esc(v.word)}" title="每点一次，已记背次数 +1">${times ? `✓ 已记背 ${times} 次` : '○ 标记已背'}</button>
          <button class="btn btn--sm ${saved ? 'btn--pine' : ''}" data-save="${esc(v.word)}">${saved ? '✓ 已在生词本' : '+ 生词本'}</button>
        </div>
      </div>`;
    };

    const render = (keepFocus) => {
      const list = matches();
      const slice = list.slice(0, shown);
      let emptyMsg = '没有找到匹配的词，换个关键词试试。';
      if (filter === 'marked') emptyMsg = '还没有标记过的词，点单词卡里的「○ 标记已背」，每点一次记一次。';
      else if (filter === 'saved') emptyMsg = '生词本还是空的，遇到好词点「+ 生词本」吧。';
      const cards = slice.length ? slice.map(cardHtml).join('')
        : `<div class="empty"><span class="empty__mark">∅</span><p>${emptyMsg}</p></div>`;
      // 微信内存有限：单次最多展开 120 条，避免 DOM 无限堆积导致卡顿/闪退
      const moreBtn = list.length > shown
        ? (shown < MAX_SHOWN
            ? `<div class="load-more"><button class="btn btn--outline" id="vocab-more">加载更多 · 还有 ${(list.length - shown)} 个</button><span style="font-family:var(--font-serif);font-size:.74rem;color:var(--ink-faint);margin-left:10px">建议用上方搜索精确查找</span></div>`
            : `<div class="load-more"><span style="font-family:var(--font-serif);font-size:.8rem;color:var(--ink-faint)">已显示前 ${shown} 个，共 ${list.length} 个 · 请用搜索框精确定位（微信下限制展开数量以保证流畅）</span></div>`)
        : '';
      const chips = [['all', '全部'], ['marked', '已记背'], ['saved', '生词本'], ['四级', '四级'], ['六级', '六级']]
        .map(([k, label]) => {
          let n = VOCAB_ALL.length;
          if (k === 'marked') n = markedWordCount();
          else if (k === 'saved') n = S.vocabSaved.length;
          else if (k !== 'all') n = VOCAB_LEVEL_COUNT[k] || 0;
          return `<button class="filter-chip ${filter === k ? 'is-active' : ''}" data-fav="${k}">${label}${n ? ' (' + n + ')' : ''}</button>`;
        }).join('');
      const markedIntro = filter === 'marked'
        ? `<div class="vocab-marked-note">📌 这里汇总你标记过的 <b>${markedWordCount()}</b> 个单词，累计记背 <b>${totalMarkTimes()}</b> 次；按记背次数从多到少排列，每点一次「已记背」加一次。</div>` : '';
      root.innerHTML = `
        <div class="filter-bar">${chips}
          <button class="btn btn--sm btn--outline" id="vocab-shuffle" style="margin-left:auto" title="重新随机排列，换一批单词积累">↻ 换一批</button>
          <button class="btn btn--sm btn--outline" id="vocab-quiz-entry" title="随机抽 10 个词做选择题"><svg class="vq-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="12" height="12" rx="2" transform="rotate(-10 9.5 10.5)"/><rect x="8.5" y="7.5" width="12" height="12" rx="2"/><path d="M11.5 11.5h6M11.5 14.5h6M11.5 17.5h3.5"/></svg><span>随机小测</span></button>
        </div>
        <div class="vocab-search">
          <input type="search" id="vocab-q" placeholder="搜单词、释义…共 ${VOCAB_ALL.length} 词" value="${esc(query)}" autocomplete="off">
          <span class="vocab-count">找到 ${list.length} 个词</span>
        </div>
        ${markedIntro}
        <div class="grid grid--2">${cards}</div>
        ${moreBtn}
      `;
      // 重建后恢复输入框焦点与光标位置（仅搜索需保留）
      if (keepFocus) {
        const input = $('#vocab-q', root);
        if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
      }
    };

    /* 事件委托 + 搜索防抖：
       原实现每次 render 都给几十张卡片重新绑定上百个监听器，逐字搜索时
       反复「重建 DOM + 解绑 + 绑定」，造成明显卡帧。改为在容器上只绑定一次，
       搜索输入再以 120ms 防抖合并连续按键，连续输入不再逐帧全量渲染。 */
    if (root.__vbClick) root.removeEventListener('click', root.__vbClick);
    if (root.__vbInput) root.removeEventListener('input', root.__vbInput);
    let searchTimer = null;
    root.__vbClick = function (e) {
      const t = e.target;
      if (!t || !t.closest) return;
      /* 小测记录页复用 #view-vocab，它的筛选 chip 带 data-vq-filter，交给 vocab-quiz.js 处理 */
      const chip = t.closest('.filter-chip');
      if (chip && !chip.dataset.vqFilter) { clearTimeout(searchTimer); filter = chip.dataset.fav; query = ''; shown = PAGE; render(); return; }
      if (t.closest('#vocab-shuffle')) { clearTimeout(searchTimer); pool = shuffleWords(VOCAB_ALL); shown = PAGE; render(); toast('已换一批新单词'); return; }
      if (t.closest('#vocab-more')) { clearTimeout(searchTimer); shown = Math.min(shown + PAGE, MAX_SHOWN); render(); return; }
      const sp = t.closest('[data-speak]');
      if (sp) { speak(sp.dataset.speak); return; }
      const pron = t.closest('.pron-btn');
      if (pron) { speakWord(pron.dataset.word, pron.dataset.accent); return; }
      const mk = t.closest('[data-mark]');
      if (mk) {
        const w = mk.dataset.mark;
        S.vocabMarked[w] = markedTimes(w) + 1;
        // 同步按日累计，供进度模块「近七天单词记忆数」折线图使用
        if (!S.vocabDaily || typeof S.vocabDaily !== 'object' || Array.isArray(S.vocabDaily)) S.vocabDaily = {};
        const dk = new Date().toISOString().slice(0, 10);
        S.vocabDaily[dk] = (S.vocabDaily[dk] || 0) + 1;
        if (!S.vocabLast || typeof S.vocabLast !== 'object') S.vocabLast = {};
        S.vocabLast[w] = Date.now();
        save(); toast(`「${w}」已记背 ${S.vocabMarked[w]} 次`);
        // 不抢搜索框焦点，即时恢复当前浏览位置（避免 smooth 滚动造成页面滑动）
        const y = window.scrollY; render(); window.scrollTo({ top: y, behavior: 'instant' }); return;
      }
      const sv = t.closest('[data-save]');
      if (sv) {
        const w = sv.dataset.save;
        if (S.vocabSaved.includes(w)) { S.vocabSaved = S.vocabSaved.filter(x => x !== w); toast('已从生词本移除'); }
        else { S.vocabSaved.push(w); toast('已加入生词本'); }
        save();
        const y = window.scrollY; render(); window.scrollTo({ top: y, behavior: 'instant' });
      }
    };
    root.__vbInput = function (e) {
      if (!e.target || e.target.id !== 'vocab-q') return;
      query = e.target.value; shown = PAGE;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => render(true), 120);
    };
    root.addEventListener('click', root.__vbClick);
    root.addEventListener('input', root.__vbInput);
    render();
  };
  function highlightWord(sentence, word) {
    const base = word.replace(/[aeiou]$/i, '');
    const re = new RegExp('(' + base + '\\w*)', 'gi');
    return esc(sentence).replace(re, '<span class="hl">$1</span>');
  }

  /* ---------- 听说训练（多角色配音 + 精准播放器） ---------- */
  let listenRate = 0.95;
  // 四六级归属：日常/校园/生活服务 → 四级；学术讲座/科研/科技/职场高阶/辩论/心理社会议题 → 六级
  const LISTEN_BAND = {
    l1:4,l2:4,l3:4,l4:4,l5:4,l6:4,l7:4,l8:4,l9:4,l10:4,l11:4,l12:4,l13:4,l14:4,
    l16:4,l17:4,l18:4,l19:4,l20:4,l21:4,l22:4,l25:4,l26:4,l27:4,l30:4,l31:4,l32:4,
    l35:4,l38:4,l41:4,l42:4,l44:4,l47:4,l48:4,l51:4,l52:4,l53:4,l54:4,l59:4,
    l15:6,l23:6,l24:6,l28:6,l29:6,l33:6,l34:6,l36:6,l37:6,l39:6,l40:6,l43:6,
    l45:6,l46:6,l49:6,l50:6,l55:6,l56:6,l57:6,l58:6,l60:6
  };
  const getBand = (l) => LISTEN_BAND[l.id] || 4;
  const bandLabel = (l) => getBand(l) === 6 ? '六级' : '四级';
  const BAND_CLS = { 4:'tag--pine', 6:'tag--accent' };

  // 本地配音资源（Edge TTS 预生成，含逐句时间轴）；角色音色准确、微信/电脑均可播
  const LISTEN_AUDIO = () => window.YANBIAN_LISTEN_AUDIO || {};
  const PLAY_SVG = '<svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24"><path d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z"/></svg>';
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // 全局唯一的音频实例：不随视图重绘销毁，保证播放不被打断
  let laAudio = null, laCurId = null, laRaf = 0;
  function ensureListenAudio() {
    if (laAudio && laAudio.isConnected) return laAudio;
    laAudio = document.createElement('audio');
    laAudio.id = 'yb-listen-audio';
    laAudio.preload = 'auto';
    laAudio.setAttribute('playsinline', '');
    laAudio.style.display = 'none';
    document.body.appendChild(laAudio);
    return laAudio;
  }
  function stopListenAudio() {
    if (laAudio) { try { laAudio.pause(); laAudio.currentTime = 0; } catch (e) {} }
    if (laRaf) { cancelAnimationFrame(laRaf); laRaf = 0; }
    laCurId = null;
  }

  R.listening = function () {
    const root = $('#view-listening');
    const S = getS();
    // 单一分区：全部 / 四级 / 六级 / 收藏
    let listenFilter = '全部';
    const isDone = (l) => (l.blanks || []).every((b, i) => {
      const r = S.practice.listening[`${l.id}-b${i}`];
      return r && r.chosen !== undefined && String(r.chosen).trim() !== '';
    });
    const visibleList = () => DATA.listening.filter(l => {
      if (listenFilter === '四级' && bandLabel(l) !== '四级') return false;
      if (listenFilter === '六级' && bandLabel(l) !== '六级') return false;
      if (listenFilter === '收藏' && !(S.favListening || []).includes(l.id)) return false;
      return true;
    });
    let cur = DATA.listening[0];
    let revealed = false;
    let seeking = false;

    const render = () => {
      const list = visibleList();
      const filterBar = `
        <div class="filter-bar listen-filters">
          <span class="flt-label">分区</span>
          ${['全部','四级','六级','收藏'].map(d => `<button class="filter-chip ${d === listenFilter ? 'is-active' : ''}" data-lfilter="${d}">${d}</button>`).join('')}
          <span class="tag tag--pine lcount">共 ${list.length} 篇</span>
        </div>`;
      const selectBar = (opts) => `
        <div class="filter-bar">
          <label class="flt-label" for="listeningSelect">选一篇材料：</label>
          <select id="listeningSelect">${opts}</select>
        </div>`;
      const bindFilters = () => {
        const reselect = () => {
          const nl = visibleList();
          if (nl.length && !nl.includes(cur)) { stopListenAudio(); cur = nl[0]; }
          revealed = false; render();
        };
        $$('[data-lfilter]', root).forEach(b => b.addEventListener('click', () => { listenFilter = b.dataset.lfilter; reselect(); }));
        const sel = $('#listeningSelect');
        if (sel) sel.addEventListener('change', () => {
          const next = DATA.listening.find(l => l.id === sel.value);
          if (next && next.id !== cur.id) { stopListenAudio(); cur = next; }
          revealed = false; render();
        });
      };
      if (!list.length) {
        root.innerHTML = filterBar + selectBar('<option value="">该筛选下暂无材料</option>') +
          `<div class="empty"><span class="empty__mark">∅</span><p>该筛选下暂无材料，换个条件看看。</p></div>`;
        bindFilters();
        return;
      }
      if (!list.includes(cur)) { stopListenAudio(); cur = list[0]; }
      const meta = LISTEN_AUDIO()[cur.id];
      const tl = (meta && meta.lines) || [];
      const blanksHtml = cur.blanks.map((b, i) => {
        const key = `${cur.id}-b${i}`;
        const val = S.practice.listening[key]?.chosen || '';
        const ans = b.answer;
        const done = S.practice.listening[key];
        return `<div class="question">
          <div class="question__q">${i + 1}. ${esc(b.sent)}</div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <input class="blank-input" data-key="${key}" data-answer="${esc(ans)}" value="${esc(val)}" placeholder="听后填空"
              style="font-family:var(--font-serif);padding:8px 12px;border:1px solid var(--rule-strong);border-radius:var(--radius);background:var(--paper);width:min(280px,100%)">
            ${done ? `<span style="font-family:var(--font-serif);font-size:.85rem;white-space:nowrap;color:${done.correct ? 'var(--success)' : 'var(--danger)'}">${done.correct ? '✓ 正确' : '✗ 正确答案：' + esc(ans)}</span>` : ''}
          </div>
        </div>`;
      }).join('');
      // 逐行渲染台词：角色名单独标签显示（配音里不读角色名）
      const lineHtml = cur.text.split('\n').filter(x => x.trim()).map((L, i) => {
        const m = L.match(/^([^:：]{1,20})[:：]\s*(.*)$/);
        const role = m ? m[1].trim() : (tl[i] && tl[i].role && tl[i].role !== '旁白' ? tl[i].role : '');
        const body = m ? m[2] : L;
        return `<p class="tl-line" data-line="${i}">${role ? `<span class="tl-role">${esc(role)}</span>` : ''}${esc(body)}</p>`;
      }).join('');
      const opts = list.map(l => `<option value="${l.id}" ${l.id === cur.id ? 'selected' : ''}>${isDone(l) ? '✓ ' : ''}${esc(l.title)} · ${bandLabel(l)}</option>`).join('');
      root.innerHTML = `
        ${filterBar}
        ${selectBar(opts)}
        <div class="listen-panel">
          <div class="listen-panel__top">
            <div class="listen-toprow">
              <button class="listen-play" id="playBtn" aria-label="播放">${PLAY_SVG}</button>
              <div class="listen-toprow__info">
                <div class="listen-panel__hint"><span class="tag ${BAND_CLS[getBand(cur)]}" style="padding:1px 7px;font-size:.72rem;margin-right:6px">${bandLabel(cur)}</span>${esc(cur.level)}<span class="listen-role" id="nowRole"></span></div>
                <div class="listen-progress">
                  <input class="listen-seek" id="seekBar" type="range" min="0" max="1000" value="0" aria-label="播放进度">
                  <span class="listen-time"><span id="tCur">0:00</span> / <span id="tDur">0:00</span></span>
                </div>
              </div>
            </div>
            <div class="speed-row">${[0.8, 0.95, 1.1].map(r => `<button class="${r === listenRate ? 'is-active' : ''}" data-rate="${r}">${r}×</button>`).join('')}</div>
          </div>
          <div class="transcript">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--sp-3);gap:var(--sp-3);flex-wrap:wrap">
              <strong style="font-family:var(--font-serif)">${esc(cur.title)}</strong>
              <div style="display:flex;align-items:center;gap:var(--sp-2)">
                <button class="listen-fav ${(S.favListening || []).includes(cur.id) ? 'is-fav' : ''}" data-lfav="${cur.id}" title="收藏材料" aria-label="收藏材料">${(S.favListening || []).includes(cur.id) ? '★' : '☆'}</button>
                <button class="btn btn--sm" id="toggleTranscript">${revealed ? '隐藏原文' : '显示原文'}</button>
              </div>
            </div>
            <div id="transcriptText" style="${revealed ? '' : 'filter:blur(5px);user-select:none;cursor:pointer'}" title="${revealed ? '' : '点击显示原文'}">
              ${lineHtml}
            </div>
            <div style="font-family:var(--font-serif);font-size:.82rem;color:var(--ink-faint);margin-top:var(--sp-3);padding:var(--sp-3);background:var(--pine-wash);border-radius:var(--radius)">📌 ${esc(cur.notes)}</div>
          </div>
        </div>
        <div class="sec-head"><span class="sec-head__no">§</span><h2>听写填空</h2><span class="sec-head__note">先听后写，核对答案</span></div>
        <div class="card">${blanksHtml}<div style="margin-top:var(--sp-4)"><button class="btn btn--primary" id="checkBlanks">核对答案</button></div></div>
      `;

      // 依据音频真实状态同步按钮/进度/时间/台词高亮
      const syncUI = () => {
        const a = laAudio;
        const playing = !!(a && !a.paused && !a.ended && laCurId === cur.id);
        const btn = $('#playBtn');
        if (btn) { btn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG; btn.setAttribute('aria-label', playing ? '暂停' : '播放'); }
        const dur = (a && isFinite(a.duration)) ? a.duration : 0;
        const now = (a && laCurId === cur.id) ? a.currentTime : 0;
        const bar = $('#seekBar');
        if (bar) {
          if (!seeking) bar.value = dur ? Math.round(now / dur * 1000) : 0;
          bar.style.setProperty('--fill', (dur ? (now / dur * 100) : 0) + '%');
        }
        const tc = $('#tCur'), td = $('#tDur');
        if (tc) tc.textContent = fmtTime(now);
        if (td) td.textContent = fmtTime(dur);
        // 当前说话角色 + 台词高亮
        let idx = -1;
        if (tl.length && a && laCurId === cur.id) {
          for (let i = 0; i < tl.length; i++) { if (now >= tl[i].start - 0.06 && now <= tl[i].end + 0.06) { idx = i; break; } }
        }
        $$('.tl-line', root).forEach((el, i) => el.classList.toggle('is-speaking', i === idx));
        const nr = $('#nowRole');
        if (nr) nr.textContent = idx >= 0 ? '· ' + (tl[idx].role || '旁白') : '';
      };
      const tick = () => {
        if (window.__YANBIAN__.currentView && window.__YANBIAN__.currentView() !== 'listening') { stopListenAudio(); return; }
        syncUI();
        if (laAudio && !laAudio.paused && !laAudio.ended) laRaf = requestAnimationFrame(tick);
        else laRaf = 0;
      };

      bindFilters();
      $('#playBtn').addEventListener('click', () => {
        const a = ensureListenAudio();
        if (laCurId !== cur.id) {
          const m = LISTEN_AUDIO()[cur.id];
          if (m && m.file) { a.src = m.file; a.load(); laCurId = cur.id; }
          else { // 资源缺失时回退在线朗读（不读角色名）
            speak(tl.length ? tl.map(x => x.text).join(' ') : cur.text.replace(/\n/g, ' '), listenRate);
            return;
          }
        }
        a.playbackRate = listenRate;
        if (a.paused) {
          const p = a.play();
          if (p && typeof p.catch === 'function') p.catch(() => toast('点播放键即可开始'));
        } else a.pause();
        if (laRaf) cancelAnimationFrame(laRaf);
        if (!a.paused) laRaf = requestAnimationFrame(tick);
        else syncUI();
      });
      const bar = $('#seekBar');
      bar.addEventListener('input', () => {
        seeking = true;
        if (laAudio && laCurId === cur.id && isFinite(laAudio.duration)) laAudio.currentTime = (+bar.value / 1000) * laAudio.duration;
        syncUI();
      });
      const endSeek = () => { seeking = false; syncUI(); };
      bar.addEventListener('change', endSeek);
      bar.addEventListener('pointerup', endSeek);
      bar.addEventListener('touchend', endSeek);
      $$('[data-rate]', root).forEach(b => b.addEventListener('click', () => {
        listenRate = +b.dataset.rate;
        if (laAudio) laAudio.playbackRate = listenRate;
        render();
      }));
      $('#toggleTranscript').addEventListener('click', () => { revealed = !revealed; render(); });
      $('[data-lfav]', root)?.addEventListener('click', () => {
        const id = $('[data-lfav]', root).dataset.lfav;
        S.favListening = S.favListening || [];
        if (S.favListening.includes(id)) { S.favListening = S.favListening.filter(x => x !== id); toast('已取消收藏'); }
        else { S.favListening.push(id); toast('已收藏材料'); }
        if (listenFilter === '收藏' && !S.favListening.includes(id)) listenFilter = '全部';
        save(); render();
      });
      const tt = $('#transcriptText');
      if (!revealed) tt.addEventListener('click', () => { revealed = true; render(); });
      $('#checkBlanks').addEventListener('click', () => {
        let ok = 0;
        $$('.blank-input', root).forEach(inp => {
          const val = inp.value.trim().toLowerCase();
          const ans = inp.dataset.answer.toLowerCase();
          const correct = val === ans;
          if (correct) ok++;
          S.practice.listening[inp.dataset.key] = { chosen: inp.value, correct, ts: Date.now() };
        });
        save(); toast(`答对 ${ok} / ${cur.blanks.length}`); render();
      });
      syncUI();
    };
    render();
  };

  /* ---------- 错题本 ---------- */
  // 将锚点扩展为完整句子并用 <mark> 高亮；找不到锚点则原样返回，绝不臆造定位
  function markKeySentence(text, anchor) {
    if (!anchor || !text) return esc(text);
    const i = text.indexOf(anchor);
    if (i < 0) return esc(text);
    // 锚点本身已是完整句子时，直接高亮该句，避免跨到上一句
    if (/[.!?][”"'’]?$/.test(anchor)) {
      return esc(text.slice(0, i)) + '<mark class="key-sent">' + esc(anchor) + '</mark>' + esc(text.slice(i + anchor.length));
    }
    // 向左扩展到句首（句末标点后或段落开头）
    let s = i;
    while (s > 0) {
      const prev = text[s - 1];
      if (/[.!?]\s$/.test(text.slice(Math.max(0, s - 2), s)) || prev === '\n') break;
      s--;
    }
    // 向右扩展到句末标点
    let e = i + anchor.length;
    while (e < text.length && !/[.!?]/.test(text[e - 1])) e++;
    if (e < text.length && /["”]/.test(text[e])) e++;
    const before = esc(text.slice(0, s));
    const key = esc(text.slice(s, e));
    const after = esc(text.slice(e));
    return before + '<mark class="key-sent">' + key + '</mark>' + after;
  }

  let mistakeTab = '全部';
  window.__YANBIAN__.setMistakeTab = t => { mistakeTab = t; };

  // 听说听写填空的错题原本只存在练习记录里，这里折算成错题卡，不改判分与记录结构
  function derivedListeningMistakes(S) {
    const out = [];
    const records = (S && S.practice && S.practice.listening) || {};
    Object.keys(records).forEach(key => {
      const rec = records[key];
      if (!rec || rec.correct !== false) return;
      const m = key.match(/^(.+)-b(\d+)$/);
      if (!m) return;
      const art = DATA.listening.find(l => l.id === m[1]);
      const blank = art && art.blanks && art.blanks[+m[2]];
      if (!art || !blank) return;
      out.push({
        id: 'listen:' + key,
        src: '听说 · ' + art.title,
        q: blank.sent,
        opts: [blank.answer],
        answer: 0,
        chosen: -1,
        chosenText: rec.chosen,
        answerText: blank.answer,
        why: '听写填空：请重新听原文，核对答案拼写。',
        _kind: 'listening',
        _listenKey: key
      });
    });
    return out;
  }

  function mistakeKind(m) {
    if (m._kind) return m._kind;
    if (m.type === 'listening') return 'listening';
    if (m.type === 'reading') return 'reading';
    const s = (m.src || '') + ' ' + (m.q || '');
    if (/听说|听力|listening|【听力题】/i.test(s)) return 'listening';
    return 'reading';
  }

  R.mistakes = function () {
    const root = $('#view-mistakes');
    const S = getS();
    // 只有在「全部」页签展示每日情报；分类页签直接让错题列表顶上来，评委一眼看到解析
    const intel = (mistakeTab === '全部' && window.YANBIAN_INTEL) ? window.YANBIAN_INTEL.render(S) : '';
    const hydrateIntel = () => {
      if (intel && window.YANBIAN_INTEL && window.YANBIAN_INTEL.hydrate) window.YANBIAN_INTEL.hydrate(root, S);
    };
    const all = [...derivedListeningMistakes(S), ...(S.mistakes || [])];
    // 真题模考错题单独成一类（来源以「真题模考」开头），避免和练习错题混算
    const isMock = m => /^真题模考/.test(m.src || '');
    const mockCount = all.filter(isMock).length;
    const listenCount = all.filter(m => mistakeKind(m) === 'listening' && !isMock(m)).length;
    const readCount = all.filter(m => mistakeKind(m) === 'reading' && !isMock(m)).length;
    const tabs = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:var(--sp-4)">
        ${[['全部', all.length], ['听说错题', listenCount], ['阅读错题', readCount], ['真题错题', mockCount], ['词汇错题', (S.vocabWrong || []).length]].map(([k, n]) =>
          `<button class="filter-chip ${mistakeTab === k ? 'is-active' : ''}" data-mistaketab="${k}">${k} <span style="opacity:.7">${n}</span></button>`
        ).join('')}
      </div>`;
    const bindTabs = () => $$('[data-mistaketab]', root).forEach(b =>
      b.addEventListener('click', () => { mistakeTab = b.dataset.mistaketab; R.mistakes(); }));

    if (mistakeTab === '词汇错题') {
      const Q = window.YANBIAN_VOCAB_QUIZ;
      if (Q && Q.renderMistakeTab) { Q.renderMistakeTab(root, tabs, bindTabs); return; }
      root.innerHTML = tabs + intel + `<div class="empty"><span class="empty__mark">✎</span><p>词汇错题功能即将开放，敬请期待。</p></div>`;
      bindTabs();
      hydrateIntel();
      return;
    }

    if (!all.length) {
      root.innerHTML = tabs + intel + `<div class="empty"><span class="empty__mark">✎</span><p>错题本还是空的。去做几道题，答错的会自动收进来。</p><div style="margin-top:var(--sp-4)"><button class="btn btn--primary" data-go="reading">去阅读练习</button></div></div>`;
      bindTabs();
      hydrateIntel();
      $('[data-go]', root)?.addEventListener('click', () => navigate('reading'));
      return;
    }

    const shown = mistakeTab === '听说错题'
      ? all.filter(m => mistakeKind(m) === 'listening' && !isMock(m))
      : mistakeTab === '阅读错题'
        ? all.filter(m => mistakeKind(m) === 'reading' && !isMock(m))
        : mistakeTab === '真题错题'
          ? all.filter(isMock)
          : all;
    const label = mistakeTab === '全部' ? '共' : mistakeTab + '共';
    root.innerHTML = tabs + intel + `
      <div style="font-family:var(--font-serif);color:var(--ink-soft);margin-bottom:var(--sp-4)">${label} <b>${shown.length}</b> 道。点开看解析，考点都是提分线索。重练答对后可移除。</div>
      ${shown.map((m, i) => {
        // 阅读练习旧错题没有 passage：按来源标题反查文章正文补齐；模考错题自带 passage
        let passageText = m.passage || '';
        if (!passageText && (m.src || '').indexOf('阅读 · ') === 0) {
          const title = m.src.replace(/^阅读\s*·\s*/, '');
          const art = ((window.__YANBIAN__ && window.__YANBIAN__.DATA)?.reading || []).find(a => a.title === title || a.title === m.src);
          if (art && art.body) passageText = art.body.join('\n\n');
        }
        // 旧数据的 why 里可能已含【原题材料】，剥离避免与原文区重复
        let why = m.why || '';
        if (passageText && why.indexOf('【原题材料】') === 0) {
          const cut = why.indexOf('【解析】');
          if (cut >= 0) why = why.slice(cut);
        }
        // 关键句与逻辑解析（按题目 id 精确匹配，不改题干/答案/判分）
        const kp = (window.YANBIAN_KEYPOINTS || {})[m.id];
        const logicHtml = kp && kp.logic
          ? `<div class="mistake-logic"><div class="mistake-logic__t">关键句逻辑解析</div><div class="mistake-logic__b">${esc(kp.logic)}</div></div>`
          : '';
        const passageHtml = passageText
          ? `<details class="mock-passage mistake-passage" open><summary>阅读原文 · 高亮处为关键句</summary><div>${markKeySentence(passageText, kp && kp.anchor)}</div></details>`
          : '';
        const kind = mistakeKind(m);
        // 长篇阅读匹配的选项是段落字母，错题里同样只显示字母，避免重复贴出整段原文
        const optLetter = i => Number.isInteger(i) && i >= 0 ? String.fromCharCode(65 + i) : '—';
        const chosenText = m.type === 'matching' ? optLetter(m.chosen) : (m.chosenText ?? m.opts?.[m.chosen] ?? '—');
        const answerText = m.type === 'matching' ? optLetter(m.answer) : (m.answerText ?? m.opts?.[m.answer] ?? '—');
        return `<div class="card mistake-item" style="margin-bottom:var(--sp-3)">
          <div>
            <div class="mistake-item__src">${isMock(m) ? '<span class="tag tag--accent" style="margin-right:8px">真题</span>' : ''}<span class="tag ${kind === 'listening' ? 'tag--pine' : ''}" style="margin-right:8px">${kind === 'listening' ? '听说' : '阅读'}</span>${esc(isMock(m) ? String(m.src || '').replace(/^真题模考\s*·\s*/, '') : m.src)}</div>
            <div class="mistake-item__q">${i + 1}. ${esc(m.q)}</div>
            <div class="mistake-item__ans">你选：<i>${esc(chosenText)}</i> · 正确：<b>${esc(answerText)}</b></div>
            ${passageHtml}
            ${logicHtml}
            <div class="mistake-why">${esc(why)}</div>
          </div>
          <button class="btn btn--sm remove-mistake" data-id="${esc(m.id)}">移除</button>
        </div>`;
      }).join('')}
      <div style="text-align:center;margin-top:var(--sp-4)"><button class="btn" id="clearMistakes">清空错题本</button></div>
    `;
    bindTabs();
    hydrateIntel();
    $$('details.mistake-passage', root).forEach(d => {
      let seen = d.open ? 1 : 0;
      d.addEventListener('toggle', () => {
        if (d.open && !seen) reviewAct('open');
        seen = d.open ? 1 : 0;
      });
    });
    $$('.remove-mistake', root).forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.id;
      if (id.startsWith('listen:')) {
        const key = id.slice(7);
        if (S.practice && S.practice.listening) delete S.practice.listening[key];
      } else {
        S.mistakes = S.mistakes.filter(x => x.id !== id);
      }
      reviewAct('remove');
      save(); R.mistakes(); toast('已移除');
    }));
    $('#clearMistakes').addEventListener('click', () => {
      if (!confirm('确定清空全部错题？')) return;
      S.mistakes = [];
      if (S.practice && S.practice.listening) {
        Object.keys(S.practice.listening).forEach(k => {
          if (S.practice.listening[k] && S.practice.listening[k].correct === false) delete S.practice.listening[k];
        });
      }
      reviewAct('remove');
      save(); R.mistakes(); toast('错题本已清空');
    });
  };

  /* ---------- 模考计时 ---------- */
  let timer = { running: false, remain: 0, total: 0, tick: null, sectionIdx: 0, answers: {} };
  R.mock = function () {
    const root = $('#view-mistakes'); // placeholder to satisfy linter; real render below
    const view = $('#view-mock');
    const sec = DATA.mock.sections[timer.sectionIdx];
    const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const totalSeconds = DATA.mock.sections.reduce((a, s) => a + s.minutes * 60, 0);
    const remain = timer.total ? timer.remain : totalSeconds;
    const progress = timer.total ? (1 - timer.remain / timer.total) * 100 : 0;

    if (timer.sectionIdx >= DATA.mock.sections.length || timer.finished) {
      view.innerHTML = `<div class="empty"><span class="empty__mark">✦</span><p>本次模考已完成。想再来一次？</p><div style="margin-top:var(--sp-4)"><button class="btn btn--primary" id="restartMock">重新开始</button></div></div>`;
      $('#restartMock').addEventListener('click', () => { resetTimer(); R.mock(); });
      return;
    }

    view.innerHTML = `
      <div class="card" style="text-align:center">
        <div class="card__label">${esc(DATA.mock.title)}</div>
        <div class="timer-dial" id="dial" style="--progress:${progress}%">
          <div class="timer-dial__inner">
            <div class="timer-dial__time" id="timerTime">${mmss(remain)}</div>
            <div class="timer-dial__state">${timer.running ? '计时中…' : (timer.total ? '已暂停' : '准备开始')}</div>
          </div>
        </div>
        <div class="timer-controls">
          <button class="btn btn--primary" id="startTimer">${timer.running ? '暂停' : (timer.total ? '继续' : '开始计时')}</button>
          <button class="btn" id="resetTimer">重置</button>
          <button class="btn btn--pine" id="nextSection">交卷 / 下一部分</button>
        </div>
        <div class="mock-meta">
          <span>当前：<b>${esc(sec.name)}</b></span>
          <span>本部分 <b>${sec.minutes} 分钟</b></span>
          <span>共 <b>${DATA.mock.sections.length} 部分</b></span>
        </div>
      </div>
      <div class="sec-head"><span class="sec-head__no">§</span><h2>${esc(sec.name)}</h2><span class="sec-head__note">计时期间也可作答</span></div>
      <div class="card" id="mockQs">
        ${sec.questions.map((q, qi) => {
          const chosen = timer.answers[`${timer.sectionIdx}-${qi}`];
          return `<div class="question" data-q="${qi}">
            <div class="question__q">${qi + 1}. ${esc(q.q)}</div>
            <div class="question__opts">${q.opts.map((o, oi) => `<button class="opt ${chosen === oi ? 'is-selected' : ''}" data-qi="${qi}" data-oi="${oi}"><span class="opt__key">${'ABCD'[oi]}</span><span>${esc(o.replace(/^[A-D]\.\s*/, ''))}</span></button>`).join('')}</div>
          </div>`;
        }).join('')}
      </div>
    `;
    $$('#mockQs .opt').forEach(b => b.addEventListener('click', () => {
      const qi = +b.dataset.qi, oi = +b.dataset.oi;
      timer.answers[`${timer.sectionIdx}-${qi}`] = oi;
      $$(`#mockQs .question[data-q="${qi}"] .opt`).forEach(x => x.classList.remove('is-selected'));
      b.classList.add('is-selected');
    }));
    $('#startTimer').addEventListener('click', toggleTimer);
    $('#resetTimer').addEventListener('click', () => { resetTimer(); R.mock(); toast('计时已重置'); });
    $('#nextSection').addEventListener('click', gradeAndAdvance);
  };

  function toggleTimer() {
    if (timer.running) {
      clearInterval(timer.tick); timer.running = false;
    } else {
      if (!timer.total) {
        timer.total = DATA.mock.sections.reduce((a, s) => a + s.minutes * 60, 0);
        timer.remain = timer.total;
      }
      timer.running = true;
      timer.tick = setInterval(() => {
        timer.remain--;
        const t = $('#timerTime'), d = $('#dial');
        if (t) t.textContent = `${String(Math.floor(timer.remain / 60)).padStart(2, '0')}:${String(timer.remain % 60).padStart(2, '0')}`;
        if (d) d.style.setProperty('--progress', (1 - timer.remain / timer.total) * 100 + '%');
        if (timer.remain <= 0) { clearInterval(timer.tick); timer.running = false; toast('时间到！请交卷'); }
      }, 1000);
    }
    R.mock();
  }
  function resetTimer() {
    clearInterval(timer.tick);
    timer = { running: false, remain: 0, total: 0, tick: null, sectionIdx: 0, answers: {} };
  }
  function gradeAndAdvance() {
    const sec = DATA.mock.sections[timer.sectionIdx];
    let correct = 0;
    sec.questions.forEach((q, qi) => {
      const chosen = timer.answers[`${timer.sectionIdx}-${qi}`];
      const ok = chosen === q.answer;
      if (ok) correct++;
      else addMistake({ id: `mock-${timer.sectionIdx}-${qi}`, src: '模考 · ' + sec.name, q: q.q, opts: q.opts, answer: q.answer, chosen: chosen ?? -1, why: q.why, type: sec.key === 'listening' ? 'listening' : 'reading' });
    });
    const S = getS();
    S.mockRuns.push({ ts: Date.now(), score: correct, total: sec.questions.length, seconds: timer.total - timer.remain });
    save();
    if (timer.sectionIdx < DATA.mock.sections.length - 1) {
      timer.sectionIdx++;
      clearInterval(timer.tick); timer.running = false;
      toast(`本部分答对 ${correct}/${sec.questions.length}，进入下一部分`);
      R.mock();
    } else {
      clearInterval(timer.tick); timer.running = false; timer.finished = true;
      const totalCorrect = S.mockRuns.slice(-DATA.mock.sections.length).reduce((a, r) => a + r.score, 0);
      const totalQ = S.mockRuns.slice(-DATA.mock.sections.length).reduce((a, r) => a + r.total, 0);
      toast(`模考完成！共答对 ${totalCorrect}/${totalQ}`);
      R.mock();
    }
  }

  /* ---------- 进度统计 ---------- */
  R.stats = function () {
    const root = $('#view-stats');
    const S = getS();
    if (!S.vocabDaily || typeof S.vocabDaily !== 'object' || Array.isArray(S.vocabDaily)) S.vocabDaily = {};

    // 近 7 天答题分布（用打卡与答题时间戳近似）
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      let n = S.checkins.includes(key) ? 1 : 0;
      Object.values(S.practice).forEach(sec => Object.values(sec || {}).forEach(r => { if (r.ts && new Date(r.ts).toISOString().slice(0, 10) === key) n++; }));
      days.push({ key, n, label: ['日','一','二','三','四','五','六'][d.getDay()] });
    }
    const maxN = Math.max(1, ...days.map(d => d.n));
    const bars = days.map((d, i) => `<div class="bar ${i === 6 ? 'is-today' : ''}" style="height:${Math.max(3, d.n / maxN * 100)}%" title="${d.key} · ${d.n} 次"><span>${d.label}</span></div>`).join('');

    // 近 7 天单词记忆数（按每日点「已记背」次数统计）
    const vdays = days.map(d => ({ ...d, n: S.vocabDaily[d.key] || 0 }));
    const vMax = Math.max(1, ...vdays.map(d => d.n));
    const vw = 560, vh = 170, padL = 26, padR = 16, padT = 16, padB = 10;
    const px = i => padL + i * (vw - padL - padR) / 6;
    const py = n => padT + (1 - n / vMax) * (vh - padT - padB);
    const polyPts = vdays.map((d, i) => `${px(i)},${py(d.n)}`).join(' ');
    const vDots = vdays.map((d, i) => `<circle cx="${px(i)}" cy="${py(d.n)}" r="${i === 6 ? 5 : 3.5}" class="vdot ${i === 6 ? 'is-today' : ''}"><title>${d.key} · ${d.n} 词次</title></circle>`).join('');
    const vAreaPts = `${px(0)},${py(0)} ${polyPts} ${px(6)},${py(0)}`;
    // X 轴星期字放在 SVG 外的 HTML 行：不随 viewBox 拉伸、不继承 svg 描边，字号字色与上方柱状图一致
    const vLabels = vdays.map((d, i) => `<span style="left:${(px(i) / vw * 100).toFixed(2)}%">${d.label}</span>`).join('');
    const vGrid = [0, .5, 1].map(f => `<line x1="${padL}" x2="${vw - padR}" y1="${py(vMax * f)}" y2="${py(vMax * f)}" class="vgrid"/>`).join('');
    const lineChart = `
      <svg class="vocab-line" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" role="img" aria-label="近七天单词记忆数折线图">
        <defs>
          <linearGradient id="vAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style="stop-color:var(--accent);stop-opacity:.20"/>
            <stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/>
          </linearGradient>
        </defs>
        ${vGrid}
        <polygon points="${vAreaPts}" class="varea"/>
        <polyline points="${polyPts}" class="vline"/>
        ${vDots}
      </svg>
      <div class="vocab-x" aria-hidden="true">${vLabels}</div>
      <div class="chart-legend"><span><i class="legend-dot" style="background:var(--accent)"></i>每日「已记背」点击次数</span><span>最高 ${vMax} 次</span></div>`;

    const rate = (() => {
      let t = 0, o = 0;
      Object.values(S.practice).forEach(sec => Object.values(sec || {}).forEach(r => { t++; if (r.correct) o++; }));
      S.mockRuns.forEach(r => { t += r.total; o += r.score; });
      return t ? Math.round(o / t * 100) : 0;
    })();
    const avgSec = S.mockRuns.length ? Math.round(S.mockRuns.reduce((a, r) => a + r.seconds, 0) / S.mockRuns.length) : 0;
    const fmtHM = (s) => {
      if (!s) return '—';
      const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
      return (h ? h + 'h ' : '') + (m || (h ? 0 : 1)) + 'min';
    };

    root.innerHTML = `
      <div class="stat-strip" style="margin-bottom:var(--sp-5)">
        <div class="stat-cell"><div class="stat-cell__num">${S.checkins.length}</div><div class="stat-cell__label">累计打卡</div></div>
        <div class="stat-cell"><div class="stat-cell__num">${rate}%</div><div class="stat-cell__label">总正确率</div></div>
        <div class="stat-cell"><div class="stat-cell__num">${S.mockRuns.length}</div><div class="stat-cell__label">模考次数</div></div>
        <div class="stat-cell"><div class="stat-cell__num stat-cell__num--hm">${fmtHM(avgSec)}</div><div class="stat-cell__label">平均用时</div></div>
      </div>
      <div class="sec-head"><span class="sec-head__no">§</span><h2>近七日活跃</h2><span class="sec-head__note">每天的学习足迹</span></div>
      <div class="chart-wrap"><div class="bars">${bars}</div><div class="chart-legend"><span><i class="legend-dot" style="background:var(--pine)"></i>学习活跃度</span><span><i class="legend-dot" style="background:var(--accent)"></i>今天</span></div></div>
      <div class="sec-head"><span class="sec-head__no">§</span><h2>近七天单词记忆数</h2><span class="sec-head__note">当日点「已记背」的次数</span></div>
      <div class="chart-wrap chart-wrap--vocab">${lineChart}</div>
      <div class="sec-head"><span class="sec-head__no">§</span><h2>打卡日历</h2><span class="sec-head__note">按月查看 · 近四年</span></div>
      <div class="chart-wrap">
        <div class="cal" id="checkinCal"></div>
        <div class="chart-legend"><span><i class="legend-dot" style="background:var(--accent)"></i>当日已打卡</span><span>范围：${new Date().getFullYear() - 4}年11月 至今</span></div>
      </div>
      <div style="text-align:center;margin-top:var(--sp-5)"><button class="btn" id="goMock">去做一次模考 →</button></div>
    `;
    $('#goMock').addEventListener('click', () => navigate('mock'));

    // 月历：每次进入进度视图都初始化为当天所在月份
    const now = new Date();
    const minYM = (now.getFullYear() - 4) * 12 + 10;  // 今年-4 年的 11 月（0-based 月=10）
    const maxYM = now.getFullYear() * 12 + now.getMonth();
    let curYM = maxYM; // 重置为当月，避免停留在上次翻看的月份
    const checked = new Set(S.checkins);
    const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
    const calBox = $('#checkinCal');
    const renderCal = () => {
      const y = Math.floor(curYM / 12), m = curYM % 12;
      const firstDow = new Date(y, m, 1).getDay();
      const dim = new Date(y, m + 1, 0).getDate();
      const todayKey = now.toISOString().slice(0, 10);
      let cells = WEEK.map(w => `<span class="cal-wd">${w}</span>`).join('');
      for (let i = 0; i < firstDow; i++) cells += '<span class="cal-cell is-blank"></span>';
      let monthCount = 0;
      for (let d = 1; d <= dim; d++) {
        const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const on = checked.has(key);
        if (on) monthCount++;
        const isToday = key === todayKey;
        cells += `<span class="cal-cell ${on ? 'is-on' : ''} ${isToday ? 'is-today' : ''}" title="${key}${on ? ' · 已打卡' : ''}">${d}</span>`;
      }
      calBox.innerHTML = `
        <div class="cal-head">
          <button class="cal-nav" id="calPrev" ${curYM <= minYM ? 'disabled' : ''} aria-label="上个月">‹</button>
          <strong class="cal-title">${y} 年 ${m + 1} 月</strong>
          <button class="cal-nav" id="calNext" ${curYM >= maxYM ? 'disabled' : ''} aria-label="下个月">›</button>
          <span class="cal-month-count">本月打卡 ${monthCount} 天</span>
        </div>
        <div class="cal-grid">${cells}</div>`;
      $('#calPrev').addEventListener('click', () => { if (curYM > minYM) { curYM--; renderCal(); } });
      $('#calNext').addEventListener('click', () => { if (curYM < maxYM) { curYM++; renderCal(); } });
    };
    renderCal();
  };

  /* ---------- 资源导航 ---------- */
  R.resources = function () {
    const root = $('#view-resources');
    const groups = DATA.resources.map(g => `
      <div class="resource-group">
        <div class="sec-head"><span class="sec-head__no">§</span><h2>${esc(g.group)}</h2></div>
        <div class="grid" style="gap:var(--sp-3)">
          ${g.items.map(it => `<a class="resource-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">
            <span class="resource-link__icon">${esc(it.icon)}</span>
            <span class="resource-link__body"><span class="resource-link__title">${esc(it.title)}</span><span class="resource-link__desc">${esc(it.desc)}</span></span>
            <span class="resource-link__arrow">↗</span>
          </a>`).join('')}
        </div>
      </div>`).join('');
    root.innerHTML = `
      <div class="card" style="margin-bottom:var(--sp-5);border-left:3px solid var(--pine)">
        <div class="card__label">How This Works</div>
        <p style="font-family:var(--font-serif);margin:0;color:var(--ink-soft)">本站内置的内容是精挑细选的<b>离线样例</b>，确保随时可打开、可练习；这里是<b>实时更新的外部资源</b>，链接到 B 站刘晓燕、官方考试网站、权威词典等。两者配合：用本站打基础，用这些资源跟进最新课程与信息。</p>
      </div>
      ${groups}
    `;
  };

  window.__registerLateRenderers = registerLateRenderers;
  // app.js 现在先于大体积数据脚本执行首屏渲染；本脚本落到时自行注册并刷新当前视图
  if (window.__YANBIAN__ && !window.__YANBIAN_LATE_READY__) {
    window.__YANBIAN_LATE_READY__ = true;
    registerLateRenderers();
    if (window.__YANBIAN__.refresh) window.__YANBIAN__.refresh();
  }
})();
