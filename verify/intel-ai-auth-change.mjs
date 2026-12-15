/* 可复现验证：错题本 401 → 登录弹窗登录成功（yanbian:auth-change）→ intel-ai 重试并清掉提示
 * 自包含：拉起临时静态站、假后端（可控 401 / 有效 AI 报告）、无头 Chrome（独立端口/profile），跑完自动清理。
 * 运行：node verify/intel-ai-auth-change.mjs
 * 断言：401 只提示不重试；登录 auth-change 恰好触发 1 次新请求且移除 .il__auth-hint / data-kind=ai；
 *       登出清理状态但不主动请求；再次登录可重新触发（缓存仍在时读缓存不发请求，故清缓存后验证）。
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_PORT = 8794, BE_PORT = 3012, CDP_PORT = 9225;
const STATIC = `http://127.0.0.1:${STATIC_PORT}`;
const BACKEND = `http://127.0.0.1:${BE_PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => new Promise((res, rej) => http.get(u, r => {
  let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
}).on('error', rej));

const REPORT = {
  line: '今天节奏稳',
  summary: '今天把阅读和错题本都走了一遍，节奏没有断，先看清自己把时间花在了哪里。'
    + '\n\n问题主要出在错题回看不够及时，错过的点容易在下一次练习里再出现，词汇复盘也偏薄。'
    + '\n\n接下来先把错题本里最旧的几道重做一遍，再用阅读精读补上薄弱处，最后各留一点时间给词汇与听说。',
  steps: [
    { t: '阅读（精读某篇）', m: 20, c: '完成精读并做该篇的题' },
    { t: '词汇（随机小测 10 题）', m: 10, c: '正确率达到八成以上' },
    { t: '错题本（重做 N 道错题）', m: 15, c: '选中的错题重做全对' },
    { t: '听说（跟读五分钟）', m: 5, c: '完整跟读完一段音频' }
  ],
  usedFacts: ['ans', 'wrongToday']
};

function chromePath() {
  const c = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
  ].filter(Boolean);
  const hit = c.find(p => fs.existsSync(p));
  if (!hit) throw new Error('找不到 Chrome/Edge，可设置 CHROME_PATH');
  return hit;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json'
};
const staticServer = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  const p = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
});

let loggedIn = false, coachCalls = 0;
const apiServer = http.createServer((req, res) => {
  const origin = req.headers.origin || STATIC;
  const cors = {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    'access-control-allow-headers': 'content-type',
    vary: 'Origin',
    'content-type': 'application/json; charset=utf-8'
  };
  const send = (code, obj) => { res.writeHead(code, cors); res.end(JSON.stringify(obj)); };
  const u = (req.url || '/').split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  // 测试开关：控制 /api/ai/coach 是 401 还是返回有效报告
  if (u === '/test/login') { loggedIn = true; return send(200, { ok: true }); }
  if (u === '/test/logout') { loggedIn = false; return send(200, { ok: true }); }
  if (u === '/api/auth/me') return send(401, { error: { code: 'unauthorized', message: '未登录' } });
  if (u === '/api/ai/coach') {
    coachCalls++;
    if (!loggedIn) return send(401, { error: { code: 'unauthorized', message: '未登录' } });
    return send(200, { source: 'agent', report: REPORT });
  }
  return send(200, { ok: true });
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yb-intel-auth-'));
const profile = path.join(tmp, 'chrome-profile');
let chrome = null;

async function waitFor(fn, tries = 60, gap = 200) {
  for (let i = 0; i < tries; i++) { if (await fn()) return true; await sleep(gap); }
  return false;
}

(async () => {
  await new Promise(r => staticServer.listen(STATIC_PORT, '127.0.0.1', r));
  await new Promise(r => apiServer.listen(BE_PORT, '127.0.0.1', r));

  chrome = spawn(chromePath(), [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--window-size=1440,900', 'about:blank'
  ], { stdio: 'ignore' });
  if (!await waitFor(async () => { try { await getJson(`http://127.0.0.1:${CDP_PORT}/json/version`); return true; } catch (e) { return false; } })) throw new Error('Chrome CDP 未就绪');

  const targets = await getJson(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const t = targets.find(x => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let n = 0; const p = new Map(); const ex = []; let netCoach = 0;
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && p.has(m.id)) { const q = p.get(m.id); p.delete(m.id); m.error ? q.rej(m.error) : q.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') ex.push(m.params.exceptionDetails.text);
    else if (m.method === 'Network.requestWillBeSent' && m.params.request.method === 'POST' && String(m.params.request.url).includes('/api/ai/coach')) netCoach++;
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++n; p.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  const checks = [];
  const check = (name, cond, extra) => checks.push([name, !!cond, extra === undefined ? '' : extra]);

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.YANBIAN_API_BASE='${BACKEND}';` });
  await send('Page.navigate', { url: `${STATIC}/index.html?v=${Date.now()}&r=20261215e` });
  if (!await waitFor(async () => await js("!!(window.YANBIAN_INTEL_AI && window.YANBIAN_CLOUD && window.__YANBIAN__ && document.querySelector('.vd-hero'))"), 100, 200)) throw new Error('页面未就绪');
  check('页面加载且新脚本就位', true);
  check('脚本版本号为 20261215e', await js("document.querySelector('script[src*=\"intel-ai.js\"]').src.includes('v=20261215e')"));

  // 造一条本地练习记录，避免 isEmpty(facts) 直接跳过
  await js("var s=window.__YANBIAN__.getS(); s.practice=s.practice||{}; s.practice.reading=s.practice.reading||{}; s.practice.reading['auth_change_check']={ts:Date.now(),correct:true}; localStorage.setItem('yansbian_study_v1',JSON.stringify(s));");

  // ① 未登录打开错题本 → 401 提示
  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(2200);
  check('401 首次请求恰好 1 次', coachCalls === 1, coachCalls);
  check('401 显示「登录后启用 AI」提示条', await js("(document.querySelector('#view-mistakes .il__auth-hint')||{}).textContent === '登录后启用 AI'"));
  check('401 角标 data-kind=auth', await js("(document.querySelector('#view-mistakes .il__src')||{}).getAttribute('data-kind') === 'auth'"));
  check('本地兜底文案保留', await js("(document.querySelector('#view-mistakes .il__summary')||{}).textContent.length > 20"));

  // ② 401 只提示不重试：切面板 / 重复打开 / 手动 run
  await js("document.querySelector('[data-vd-close]').click()");
  await sleep(400);
  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(700);
  await js("document.querySelector('[data-vd-open=\"reading\"]').click()");
  await sleep(500);
  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(700);
  await js("window.YANBIAN_INTEL_AI.run()");
  await sleep(500);
  check('401 后重复打开/切面板/手动 run 不重试', coachCalls === 1, coachCalls);
  check('重绘后 401 提示补回', await js("!!document.querySelector('#view-mistakes .il__auth-hint')"));

  // ③ 模拟登录弹窗登录成功：后端放行 + cloud.js applyUser 派发 yanbian:auth-change
  await fetch(BACKEND + '/test/login', { method: 'POST' });
  await js("window.YANBIAN_CLOUD.applyUser({username:'verify-user'})");
  await sleep(2200);
  check('登录后 auth-change 恰好触发 1 次新请求', coachCalls === 2, coachCalls);
  check('成功后移除 .il__auth-hint', await js("!document.querySelector('#view-mistakes .il__auth-hint')"));
  check('成功后角标 data-kind=ai', await js("(document.querySelector('#view-mistakes .il__src')||{}).getAttribute('data-kind') === 'ai'"));
  check('成功后套用 AI 报告文案', await js("(document.querySelector('#view-mistakes .il__summary')||{}).textContent.indexOf('今天把阅读和错题本') === 0"));

  // ④ 成功后同一快照不重复请求
  await js("document.querySelector('[data-vd-open=\"reading\"]').click()");
  await sleep(400);
  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(700);
  await js("window.YANBIAN_INTEL_AI.run()");
  await sleep(500);
  check('成功后重复打开/手动 run 不重复请求', coachCalls === 2, coachCalls);

  // ⑤ 登出清理状态但不主动请求；再次登录可重新触发
  await fetch(BACKEND + '/test/logout', { method: 'POST' });
  await js("window.YANBIAN_CLOUD.applyUser(null)");
  await sleep(900);
  check('登出 auth-change 不主动发请求', coachCalls === 2, coachCalls);
  // 缓存命中时按设计不重发请求，清掉当天缓存以观察「重新触发」
  await js("Object.keys(localStorage).filter(function(k){return k.indexOf('yansbian_intel_ai_v2')===0}).forEach(function(k){localStorage.removeItem(k)});");
  await fetch(BACKEND + '/test/login', { method: 'POST' });
  await js("window.YANBIAN_CLOUD.applyUser({username:'verify-user'})");
  await sleep(1800);
  check('登出后再次登录可重新触发', coachCalls === 3, coachCalls);
  check('再次登录后无残留提示', await js("!document.querySelector('#view-mistakes .il__auth-hint')"));

  const failed = checks.filter(c => !c[1]);
  console.log(JSON.stringify({ exceptions: ex, coachCalls, netCoach, checks }, null, 2));
  console.log('\nRESULT ' + (checks.length - failed.length) + '/' + checks.length + (failed.length ? '; FAILED: ' + failed.map(f => f[0]).join(' | ') : ''));
  ws.close();
  process.exitCode = failed.length || ex.length || netCoach !== coachCalls ? 1 : 0;
})().catch(e => { console.error('VERIFY ERROR', e); process.exitCode = 2; }).finally(() => {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { staticServer.close(); } catch (e) {}
  try { apiServer.close(); } catch (e) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
});
