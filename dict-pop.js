/* dict-pop.js v2 —— 阅读正文点词必有弹窗 + 手动加入生词本 */
(function () {
  const Y = window.__YANBIAN__;
  if (!Y || window.__DICT_POP__) return;
  window.__DICT_POP__ = true;

  const { getS, save, toast, speakWord } = Y;

  const CACHE_KEY = 'yansbian_dict_v1';
  const CACHE_MAX = 400;
  const TIMEOUT = 6000;

  /* 内置常用词：保证虚词也有中文，不依赖网络 */
  const COMMON = {
    a: '一个', an: '一个', the: '这个 / 那个',
    i: '我', you: '你', he: '他', she: '她', it: '它', we: '我们', they: '他们',
    me: '我（宾格）', him: '他（宾格）', her: '她 / 她的', us: '我们（宾格）', them: '他们（宾格）',
    my: '我的', your: '你的', his: '他的', its: '它的', our: '我们的', their: '他们的',
    this: '这个', that: '那个 / 引导从句', these: '这些', those: '那些',
    is: '是', am: '是', are: '是', was: '是（过去）', were: '是（过去）', be: '是', been: '是（过去分词）', being: '正在',
    do: '做 / 助动词', does: '做（三单）', did: '做（过去）', done: '做完的', have: '有 / 助动词', has: '有（三单）', had: '有（过去）',
    will: '将会', would: '会（虚拟）', can: '能', could: '能（过去）', may: '可以', might: '也许', must: '必须', shall: '将', should: '应该',
    and: '和', or: '或者', but: '但是', if: '如果', so: '所以 / 如此', than: '比', then: '然后', because: '因为',
    of: '……的', to: '到 / 不定式', in: '在……里', on: '在……上', at: '在', for: '为了', with: '和 / 带有',
    from: '从', by: '被 / 通过', as: '作为 / 如同', about: '关于', into: '进入', over: '在……之上', under: '在……之下',
    after: '在……之后', before: '在……之前', between: '在……之间', during: '在……期间', without: '没有', within: '在……之内',
    not: '不', no: '不 / 没有', nor: '也不', very: '非常', more: '更多', most: '最多', some: '一些', any: '任何',
    all: '全部', both: '两者都', each: '每个', other: '其他', such: '这样的', only: '仅仅', also: '也', just: '只是 / 刚刚',
    now: '现在', there: '那里 / 存在句', here: '这里', when: '当……时', where: '哪里', why: '为什么', how: '如何',
    what: '什么', which: '哪一个', who: '谁', whom: '谁（宾格）', whose: '谁的', while: '当……时 / 然而',
    up: '向上', down: '向下', out: '出去', off: '离开 / 关闭', again: '再次', still: '仍然', even: '甚至', too: '也 / 太'
  };

  /* ---------- 缓存 ---------- */
  function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeCache(word, val) {
    const c = readCache();
    c[word] = val;
    const keys = Object.keys(c);
    if (keys.length > CACHE_MAX) keys.slice(0, keys.length - CACHE_MAX).forEach(k => delete c[k]);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) {}
  }

  /* ---------- 词形还原 ---------- */
  function stems(w) {
    const out = [w];
    const add = x => { if (x && x.length > 2 && out.indexOf(x) < 0) out.push(x); };
    if (/ies$/.test(w)) add(w.slice(0, -3) + 'y');
    if (/(es|s)$/.test(w)) add(w.replace(/(es|s)$/, ''));
    if (/ed$/.test(w)) { add(w.slice(0, -2)); add(w.slice(0, -1)); }
    if (/ing$/.test(w)) { add(w.slice(0, -3)); add(w.slice(0, -3) + 'e'); }
    if (/ly$/.test(w)) add(w.slice(0, -2));
    return out;
  }

  /* ---------- 三层查询 ---------- */
  async function fetchEn(word) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT);
    try {
      const r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word), { signal: ac.signal });
      if (!r.ok) return null;
      const data = await r.json();
      const e = Array.isArray(data) ? data[0] : null;
      if (!e) return null;
      const defs = [];
      (e.meanings || []).forEach(m => {
        (m.definitions || []).slice(0, 2).forEach(d => {
          if (d && d.definition) defs.push({ pos: m.partOfSpeech || '', text: d.definition, eg: d.example || '' });
        });
      });
      const ph = e.phonetic || ((e.phonetics || []).map(p => p.text).filter(Boolean)[0] || '');
      return { phonetic: ph, defs: defs.slice(0, 3) };
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchZh(word) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT);
    try {
      const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(word) + '&langpair=en|zh-CN';
      const r = await fetch(url, { signal: ac.signal });
      if (!r.ok) return '';
      const data = await r.json();
      const t = (data && data.responseData && data.responseData.translatedText) || '';
      if (!t || t.toLowerCase() === word) return '';
      return t.slice(0, 40);
    } catch (e) {
      return '';
    } finally {
      clearTimeout(timer);
    }
  }

  /* 同步本地层：常用词 + 站内 6194 词库（0 网络延迟） */
  function localFirst(w) {
    if (COMMON[w]) return { word: w, phonetic: '', zh: COMMON[w], defs: [], src: 'common' };
    const all = Y.VOCAB_ALL || [];
    for (const cand of stems(w)) {
      const hit = all.find(v => String(v.word).toLowerCase() === cand);
      if (hit) {
        return { word: hit.word, phonetic: hit.phonetic || '', zh: hit.meaning || '', defs: [], src: 'local' };
      }
    }
    return null;
  }

  async function enrich(w, base) {
    /* 英文层在国内常常超时：最多等 3s，中文层先到先显示 */
    const [zh, en] = await Promise.all([
      fetchZh(w),
      Promise.race([fetchEn(w), new Promise(r => setTimeout(() => r(null), 3000))])
    ]);
    return {
      word: (base && base.word) || w,
      phonetic: (en && en.phonetic) || (base && base.phonetic) || '',
      zh: (base && base.zh) || zh || '',
      defs: (en && en.defs) || [],
      src: (base && base.src) || (en ? 'net' : 'none')
    };
  }

  /* ---------- 浮层 ---------- */
  let pop = null;
  let curWord = '';
  let reqSeq = 0;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'dict-pop';
    pop.hidden = true;
    pop.innerHTML = [
      '<div class="dict-pop__head">',
      '  <b class="dict-pop__w"></b>',
      '  <span class="dict-pop__ph"></span>',
      '  <button class="dict-pop__x" type="button" aria-label="关闭">×</button>',
      '</div>',
      '<div class="dict-pop__zh"></div>',
      '<ul class="dict-pop__defs"></ul>',
      '<div class="dict-pop__foot">',
      '  <button class="dict-pop__say" type="button">🔊 发音</button>',
      '  <button class="dict-pop__add" type="button">＋ 生词本</button>',
      '</div>'
    ].join('');
    document.body.appendChild(pop);

    pop.querySelector('.dict-pop__x').addEventListener('click', hide);
    pop.querySelector('.dict-pop__say').addEventListener('click', ev => {
      ev.stopPropagation();
      ev.preventDefault();
      if (curWord && speakWord) speakWord(curWord);
    });
    pop.querySelector('.dict-pop__add').addEventListener('click', ev => {
      ev.stopPropagation();
      if (curWord) toggleSaved(curWord);
    });
    /* 浮层内点击不该冒泡到 document 的关闭逻辑 */
    pop.addEventListener('click', ev => ev.stopPropagation());
    return pop;
  }

  function position(rect) {
    const el = ensurePop();
    const gap = 10;
    const w = el.offsetWidth || 300;
    const h = el.offsetHeight || 180;
    let left = rect.left + rect.width / 2 - w / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
    let top = rect.top - h - gap;
    if (top < 12) top = Math.min(rect.bottom + gap, window.innerHeight - h - 12);
    el.style.left = left + 'px';
    el.style.top = Math.max(12, top) + 'px';
  }

  function inSaved(w) {
    const S = getS();
    return (S.vocabSaved || []).indexOf(w) >= 0;
  }

  function syncAddBtn() {
    const btn = ensurePop().querySelector('.dict-pop__add');
    const has = inSaved(curWord);
    btn.textContent = has ? '✓ 已在生词本' : '＋ 生词本';
    btn.classList.toggle('is-on', has);
  }

  function toggleSaved(w) {
    const S = getS();
    S.vocabSaved = S.vocabSaved || [];
    if (S.vocabSaved.indexOf(w) >= 0) {
      S.vocabSaved = S.vocabSaved.filter(x => x !== w);
      save();
      toast('已从生词本移除');
    } else {
      S.vocabSaved.push(w);
      save();
      toast('已加入生词本');
    }
    syncAddBtn();
  }

  function paint(r, pending) {
    const el = ensurePop();
    el.querySelector('.dict-pop__w').textContent = r.word;
    el.querySelector('.dict-pop__ph').textContent = r.phonetic || '';

    const zh = el.querySelector('.dict-pop__zh');
    if (r.zh) {
      zh.textContent = r.zh;
      zh.hidden = false;
      zh.classList.remove('is-miss');
    } else if (pending) {
      zh.textContent = '查词中…';
      zh.hidden = false;
      zh.classList.remove('is-miss');
    } else {
      zh.textContent = '未收录 · 可听发音或先加入生词本';
      zh.hidden = false;
      zh.classList.add('is-miss');
    }

    const ul = el.querySelector('.dict-pop__defs');
    ul.innerHTML = (r.defs || []).map(d =>
      '<li>' + (d.pos ? '<i>' + esc(d.pos) + '</i>' : '') + esc(d.text) + (d.eg ? '<em>' + esc(d.eg) + '</em>' : '') + '</li>'
    ).join('');
    ul.hidden = !(r.defs && r.defs.length);

    el.classList.toggle('is-loading', !!pending);
    syncAddBtn();
    return el;
  }

  function hide() {
    if (pop) pop.hidden = true;
    curWord = '';
    reqSeq++;
  }

  /* show() 必须同步打开浮层，绝不能等网络 */
  function show(word, rect) {
    const w = String(word).toLowerCase().trim();
    if (!w) return;
    const el = ensurePop();
    curWord = w;
    el.hidden = false;

    const cached = readCache()[w];
    const local = cached || localFirst(w);
    paint(local || { word: w, phonetic: '', zh: '', defs: [], src: 'none' }, !local);
    position(rect);

    const seq = ++reqSeq;
    enrich(w, local).then(r => {
      if (seq !== reqSeq || el.hidden) return;
      paint(r, false);
      keepInView(rect);
      if (r.defs.length || r.zh) writeCache(w, r);
    }).catch(() => {
      if (seq !== reqSeq || el.hidden) return;
      paint(local || { word: w, phonetic: '', zh: '', defs: [], src: 'none' }, false);
    });
  }

  function keepInView(rect) {
    const el = ensurePop();
    if (!el || el.hidden) return;
    const r = el.getBoundingClientRect();
    if (r.top < 8 || r.bottom > window.innerHeight - 8) position(rect);
  }

  /* ---------- 分词：所有英文词都包 ---------- */
  function wrapNode(node) {
    const text = node.nodeValue;
    if (!/[A-Za-z]/.test(text)) return;
    const frag = document.createDocumentFragment();
    const re = /[A-Za-z][A-Za-z'’-]*/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      const raw = m[0];
      const start = m.index;
      if (start > last) frag.appendChild(document.createTextNode(text.slice(last, start)));
      last = start + raw.length;
      const core = raw.replace(/['’-]+$/, '');
      const lower = core.toLowerCase();
      if (!core) {
        frag.appendChild(document.createTextNode(raw));
        continue;
      }
      const b = document.createElement('b');
      b.className = 'wd';
      b.dataset.w = lower;
      b.textContent = core;
      frag.appendChild(b);
      const tail = raw.slice(core.length);
      if (tail) frag.appendChild(document.createTextNode(tail));
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }

  function wrapPassage(passage) {
    if (!passage || passage.dataset.dictWrapped) return;
    const walker = document.createTreeWalker(passage, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentNode;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('.read-tag')) return NodeFilter.FILTER_REJECT;
        if (p.closest('b.wd')) return NodeFilter.FILTER_REJECT;
        return /[A-Za-z]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(wrapNode);
    passage.dataset.dictWrapped = '1';
  }

  function scan() {
    document.querySelectorAll('#readingContent .passage').forEach(wrapPassage);
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', e => {
    const t = e.target;
    /* 浮层内的点击（发音、加入生词本、关闭）不能被当成“点空白关闭” */
    if (t && t.closest && t.closest('.dict-pop')) return;
    const b = t && t.closest ? t.closest('b.wd') : null;
    if (b) {
      show(b.dataset.w || b.textContent, b.getBoundingClientRect());
      return;
    }
    if (pop && !pop.hidden) hide();
  }, true);

  /* 触屏兜底：某些移动端浏览器在正文里 click 会被选中逻辑吞掉 */
  document.addEventListener('pointerup', e => {
    if (e.pointerType === 'mouse') return;
    const t = e.target;
    if (t && t.closest && t.closest('.dict-pop')) return;
    const b = t && t.closest ? t.closest('b.wd') : null;
    if (b) show(b.dataset.w || b.textContent, b.getBoundingClientRect());
  }, { capture: true, passive: true });

  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  /* 站内会合成 resize 事件（例如面板/排版自检），不能据此关闭浮层，只重新定位 */
  function reposition() {
    if (!pop || pop.hidden) return;
    const b = curWord && document.querySelector('b.wd[data-w="' + curWord.replace(/"/g, '') + '"]');
    const r = b && b.getBoundingClientRect();
    if (!r || (!r.width && !r.height)) { hide(); return; }
    position(r);
  }
  window.addEventListener('resize', reposition);
  window.addEventListener('scroll', reposition, { passive: true });

  /* ---------- 启动 ---------- */
  function boot() {
    scan();
    /* #readingContent 会被阅读模块整块替换，观察更外层的 #view-reading */
    const host = document.getElementById('view-reading') || document.body;
    let t = 0;
    const kick = () => { clearTimeout(t); t = setTimeout(scan, 60); };
    new MutationObserver(kick).observe(host, { childList: true, subtree: true });
    setInterval(scan, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
