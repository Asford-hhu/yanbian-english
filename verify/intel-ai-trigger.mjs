/* 可复现验证：页面加载超过 20 秒后才打开「错题本」，intel-ai 仍能触发一次且只触发一次
 * 自包含：拉起临时静态站、临时后端、无头 Chrome（独立端口/profile），跑完自动清理。
 * 运行：node verify/intel-ai-trigger.mjs
 * 断言：22 秒后打开错题本 → /api/ai/coach 恰好 1 次 → 401 显示「登录后启用 AI」；
 *       关闭/切换/重复打开/手动 run() 均不重复请求；本地兜底文案保留。
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_PORT = 8793, BE_PORT = 3011, CDP_PORT = 9224;
const STATIC = `http://127.0.0.1:${STATIC_PORT}`;
const BACKEND = `http://127.0.0.1:${BE_PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => new Promise((res, rej) => http.get(u, r => {
  let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
}).on('error', rej));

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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yb-intel-verify-'));
const dbPath = path.join(tmp, 'verify.db');
const profile = path.join(tmp, 'chrome-profile');
let backend = null, chrome = null;

async function waitFor(fn, tries = 60, gap = 200) {
  for (let i = 0; i < tries; i++) { if (await fn()) return true; await sleep(gap); }
  return false;
}

(async () => {
  await new Promise(r => staticServer.listen(STATIC_PORT, '127.0.0.1', r));
  backend = spawn(process.execPath, ['src/server.js'], {
    cwd: path.join(ROOT, 'backend'),
    // 临时后端放行验证用静态站 Origin（默认白名单只含 8791/8792/5173/3001）
    env: { ...process.env, PORT: String(BE_PORT), HOST: '127.0.0.1', DB_PATH: dbPath, LOG_LEVEL: 'silent', COOKIE_SECURE: 'false', COOKIE_SAMESITE: 'Lax', ALLOWED_ORIGINS: STATIC },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let belog = '';
  backend.stdout.on('data', d => { belog += d; });
  backend.stderr.on('data', d => { belog += d; });
  if (!await waitFor(async () => { try { return (await fetch(BACKEND + '/healthz')).ok; } catch (e) { return false; } })) throw new Error('后端未启动: ' + belog);

  chrome = spawn(chromePath(), [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--window-size=1440,900', 'about:blank'
  ], { stdio: 'ignore' });
  if (!await waitFor(async () => { try { await getJson(`http://127.0.0.1:${CDP_PORT}/json/version`); return true; } catch (e) { return false; } })) throw new Error('Chrome CDP 未就绪');

  const targets = await getJson(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const t = targets.find(x => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let n = 0; const p = new Map(); const ex = []; let coachCalls = 0;
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && p.has(m.id)) { const q = p.get(m.id); p.delete(m.id); m.error ? q.rej(m.error) : q.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') ex.push(m.params.exceptionDetails.text);
    // 只数真正的 POST：CORS 预检 OPTIONS 也会带同一个 URL
    else if (m.method === 'Network.requestWillBeSent' && m.params.request.method === 'POST' && String(m.params.request.url).includes('/api/ai/coach')) coachCalls++;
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
  await send('Page.navigate', { url: `${STATIC}/index.html?v=${Date.now()}&r=20261215d` });
  if (!await waitFor(async () => await js("!!(window.YANBIAN_INTEL_AI && window.__YANBIAN__ && document.querySelector('.vd-hero'))"), 100, 200)) throw new Error('页面未就绪');
  check('页面加载且新脚本就位', true);
  check('脚本版本号为 20261215d', await js("document.querySelector('script[src*=\"intel-ai.js\"]').src.includes('v=20261215d')"));

  // 造一条本地练习记录，避免 isEmpty(facts) 直接跳过（未登录 → 后端返回 401）
  await js("var s=window.__YANBIAN__.getS(); s.practice=s.practice||{}; s.practice.reading=s.practice.reading||{}; s.practice.reading['trigger_check']={ts:Date.now(),correct:true}; localStorage.setItem('yansbian_study_v1',JSON.stringify(s));");

  // 关键边界：等待 22 秒（超过旧 boot 的 20 次 × 400ms 轮询窗口）后才打开错题本
  await sleep(22000);
  check('20 秒窗口内未打开错题本时零 AI 请求', coachCalls === 0, coachCalls);

  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(2600);
  check('22 秒后打开错题本触发 1 次 AI 请求', coachCalls === 1, coachCalls);
  check('401 显示「登录后启用 AI」提示条', await js("!!document.querySelector('#view-mistakes .il__auth-hint') && document.querySelector('#view-mistakes .il__auth-hint').textContent === '登录后启用 AI'"));
  check('401 角标同步提示', await js("(document.querySelector('#view-mistakes .il__src')||{}).textContent === '登录后启用 AI'"));
  check('本地兜底文案保留', await js("(document.querySelector('#view-mistakes .il__summary')||{}).textContent.length > 20"));

  // 关闭 / 重复打开 / 切换面板 / 手动 run() 都不重复请求
  await js("document.querySelector('[data-vd-close]').click()");
  await sleep(500);
  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(900);
  await js("document.querySelector('[data-vd-open=\"reading\"]').click()");
  await sleep(700);
  await js("document.querySelector('[data-vd-open=\"mistakes\"]').click()");
  await sleep(900);
  await js("window.YANBIAN_INTEL_AI.run()");
  await sleep(700);
  check('重复打开/切换面板/手动 run 不重复请求', coachCalls === 1, coachCalls);
  check('重复打开后 401 提示仍在', await js("!!document.querySelector('#view-mistakes .il__auth-hint')"));

  // 数据变化（key 变化）允许下一轮，验证缓存口径未被写死
  await js("var s2=window.__YANBIAN__.getS(); s2.mistakes=s2.mistakes||[]; s2.mistakes.push({ts:Date.now()}); localStorage.setItem('yansbian_study_v1',JSON.stringify(s2)); window.YANBIAN_INTEL_AI.run();");
  await sleep(1600);
  check('数据变化后允许新一轮请求且不重复堆积', coachCalls === 2, coachCalls);

  const failed = checks.filter(c => !c[1]);
  console.log(JSON.stringify({ exceptions: ex, coachCalls, checks }, null, 2));
  console.log('\nRESULT ' + (checks.length - failed.length) + '/' + checks.length + (failed.length ? '; FAILED: ' + failed.map(f => f[0]).join(' | ') : ''));
  ws.close();
  process.exitCode = failed.length || ex.length ? 1 : 0;
})().catch(e => { console.error('VERIFY ERROR', e); process.exitCode = 2; }).finally(() => {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { if (backend) backend.kill(); } catch (e) {}
  try { staticServer.close(); } catch (e) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
});
