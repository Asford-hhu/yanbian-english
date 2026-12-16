/* 可复现验证：演示数据归零 + 手机端进入模块弹一次登录/注册弹窗
 * 自包含：临时静态站 8795、可控假后端 3013、无头 Chrome 9227，跑完自动清理。
 * 运行：node verify/mobile-auth-and-demo.mjs
 * 覆盖：演示数据（qoder 同步带过来的）被清空且真实数据保留；手机首屏不弹、进模块 400ms 弹一次、
 *       关闭/切模块不重复、登录成功后状态同步且不覆盖本地数据、登出后再进模块可再弹；桌面端回归。
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_PORT = 8795, BE_PORT = 3013, CDP_PORT = 9227;
const STATIC = `http://127.0.0.1:${STATIC_PORT}`;
const BACKEND = `http://127.0.0.1:${BE_PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJson = u => new Promise((res, rej) => http.get(u, r => {
  let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
}).on('error', rej));
const putJson = u => new Promise((res, rej) => {
  const q = http.request(u, { method: 'PUT' }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); });
  q.on('error', rej); q.end();
});

function chromePath() {
  const c = [process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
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

let loggedIn = false, meCalls = 0, authPosts = 0;
const apiServer = http.createServer((req, res) => {
  const cors = {
    'access-control-allow-origin': req.headers.origin || STATIC,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    'access-control-allow-headers': 'content-type',
    vary: 'Origin', 'content-type': 'application/json; charset=utf-8'
  };
  const send = (code, obj) => { res.writeHead(code, cors); res.end(JSON.stringify(obj)); };
  const u = (req.url || '/').split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (u === '/test/login') { loggedIn = true; return send(200, { ok: true }); }
  if (u === '/test/logout') { loggedIn = false; return send(200, { ok: true }); }
  if (u === '/api/auth/me') { meCalls++; return loggedIn ? send(200, { user: { username: 'mobile-check' } }) : send(401, { error: { code: 'unauthorized' } }); }
  if (u === '/api/auth/login' || u === '/api/auth/register') {
    authPosts++; loggedIn = true;
    return send(200, { user: { username: 'mobile-check' } });
  }
  if (u === '/api/auth/logout') { loggedIn = false; return send(200, { ok: true }); }
  if (u === '/api/ai/coach') return send(200, { source: 'none', reason: 'no-key' });
  return send(200, { ok: true });
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yb-mobile-auth-'));
let chrome = null;
const checks = [];
const check = (name, cond, extra) => checks.push([name, !!cond, extra === undefined ? '' : extra]);

async function waitFor(fn, tries = 80, gap = 150) {
  for (let i = 0; i < tries; i++) { if (await fn()) return true; await sleep(gap); }
  return false;
}

async function openPage(width, height, mobile) {
  const t = await putJson(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  let n = 0; const p = new Map(); const ex = [];
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && p.has(m.id)) { const q = p.get(m.id); p.delete(m.id); m.error ? q.rej(m.error) : q.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') ex.push(m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++n; p.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!mobile });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.YANBIAN_API_BASE='${BACKEND}';` });
  await send('Page.navigate', { url: `${STATIC}/index.html?v=${Date.now()}&r=20261216a` });
  if (!await waitFor(async () => await js("!!(window.__YANBIAN__ && window.YANBIAN_CLOUD && window.YANBIAN_AUTH_MODAL)"), 100, 150)) throw new Error('页面未就绪');
  return { ws, send, js, ex };
}

(async () => {
  await new Promise(r => staticServer.listen(STATIC_PORT, '127.0.0.1', r));
  await new Promise(r => apiServer.listen(BE_PORT, '127.0.0.1', r));
  chrome = spawn(chromePath(), ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(tmp, 'profile')}`,
    '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  if (!await waitFor(async () => { try { await getJson(`http://127.0.0.1:${CDP_PORT}/json/version`); return true; } catch (e) { return false; } })) throw new Error('Chrome CDP 未就绪');

  /* ---------------- 手机端 ---------------- */
  const m = await openPage(375, 812, true);
  const mjs = m.js;
  check('手机端加载 auth-modal.js?v=20261216a', await mjs("!!(window.YANBIAN_AUTH_MODAL && document.querySelector('script[src*=\"auth-modal.js\"]') && document.querySelector('script[src*=\"auth-modal.js\"]').src.includes('v=20261216a'))"));
  check('手机端加载 demo-seed.js?v=20261216a', await mjs("document.querySelector('script[src*=\"demo-seed.js\"]').src.includes('v=20261216a')"));
  check('手机端不加载 hero-deck.js', await mjs("!document.querySelector('script[src*=\"hero-deck.js\"]')"));
  check('手机端首屏不弹登录弹窗', await mjs("document.getElementById('ybAuthModal').hidden === true"));
  check('手机端输入框字号 16px（iOS 不缩放）', await mjs("getComputedStyle(document.getElementById('ybamUser')).fontSize === '16px'"));

  // 预置一份「qoder 同步带过来的」演示数据，然后 reload 触发清理
  await mjs(`(function(){
    var days=[]; for(var i=4;i<=29;i++) days.push('2026-11-'+String(i).padStart(2,'0'));
    localStorage.setItem('yansbian_study_v1', JSON.stringify({theme:'dark',checkins:days,practice:{reading:{r0:{ts:1795914000000,correct:true}}}}));
    localStorage.setItem('yansbian_mock_exam_v1', JSON.stringify({fav:['CET4-2','CET4-1','CET6-1'],done:[{id:'CET4-2',ts:1795862087670,score:31,total:45}],active:null}));
    localStorage.setItem('yansbian_demo_on','1');
    localStorage.removeItem('yansbian_demo_off');
    sessionStorage.removeItem('yansbian_demo_purged');
    document.documentElement.setAttribute('data-demo','1');
    return true;
  })()`);
  await m.send('Page.reload', { ignoreCache: true });
  if (!await waitFor(async () => await mjs("!!(window.__YANBIAN__ && window.YANBIAN_AUTH_MODAL && localStorage.getItem('yansbian_demo_off') === '1')"), 100, 150)) throw new Error('清理后页面未就绪');
  await sleep(900);
  check('演示标记已永久关闭', await mjs("localStorage.getItem('yansbian_demo_off') === '1' && !localStorage.getItem('yansbian_demo_on')"));
  check('演示条与 data-demo 已移除', await mjs("!document.getElementById('demoBar') && !document.documentElement.getAttribute('data-demo')"));
  check('演示存档归零（打卡/错题/练习全空）', await mjs(`(function(){var s=window.__YANBIAN__.getS();return (s.checkins||[]).length===0 && (s.mistakes||[]).length===0 && Object.keys(s.practice&&s.practice.reading||{}).length===0;})()`));
  check('模考演示数据已清空', await mjs("!localStorage.getItem('yansbian_mock_exam_v1') || (JSON.parse(localStorage.getItem('yansbian_mock_exam_v1')).done||[]).length===0"));

  // 真实数据不能被误删
  await mjs(`(function(){var s=window.__YANBIAN__.getS();s.checkins=['2026-12-16'];s.vocabDaily={'2026-12-16':7};localStorage.setItem('yansbian_study_v1',JSON.stringify(s));sessionStorage.removeItem('yansbian_demo_purged');return true;})()`);
  await m.send('Page.reload', { ignoreCache: true });
  await sleep(1100);
  check('真实学习数据保留不被误删', await mjs(`(function(){var s=window.__YANBIAN__.getS();return (s.checkins||[]).indexOf('2026-12-16')!==-1 && (s.vocabDaily||{})['2026-12-16']===7;})()`));

  // 进入模块 → 400ms 后弹一次
  await mjs("document.querySelector('.nav-item[data-view=\"reading\"]').click()");
  await sleep(1400);
  check('手机端进入模块弹出登录/注册弹窗', await mjs("document.getElementById('ybAuthModal').hidden === false && document.getElementById('ybAuthModal').classList.contains('is-open')"));
  check('弹窗默认登录页签且焦点在用户名', await mjs("document.querySelector('.ybam__tab[data-ybam-mode=\"login\"]').classList.contains('is-on') && document.activeElement.id === 'ybamUser'"));
  check('弹窗含登录/注册两个页签', await mjs("document.querySelectorAll('[data-ybam-mode]').length === 2"));

  // 稍后再说 → 本会话不再弹，切模块也不弹
  await mjs("document.querySelector('.ybam__later').click()");
  await sleep(300);
  check('稍后再说关闭并写入跳过标记', await mjs("document.getElementById('ybAuthModal').hidden === true && sessionStorage.getItem('yansbian_auth_skip') === '1'"));
  await mjs("document.querySelector('.nav-item[data-view=\"vocab\"]').click()");
  await sleep(800);
  await mjs("document.querySelector('.nav-item[data-view=\"writing\"]').click()");
  await sleep(800);
  check('切模块不重复弹窗', await mjs("document.getElementById('ybAuthModal').hidden === true"));

  // 真实登录：弹窗提交 → applyUser → 关闭 → cloud 状态更新，本地数据不覆盖
  await mjs(`(function(){sessionStorage.removeItem('yansbian_auth_skip');window.YANBIAN_AUTH_MODAL.reset();window.YANBIAN_AUTH_MODAL.inspect();return true;})()`);
  await sleep(1200);
  check('重置后再次检查仍可弹', await mjs("document.getElementById('ybAuthModal').hidden === false"));
  await mjs(`(function(){document.getElementById('ybamUser').value='mobile-check';document.getElementById('ybamPass').value='mobile-pass-123';document.getElementById('ybamForm').requestSubmit();return true;})()`);
  await sleep(1600);
  check('登录成功后弹窗关闭', await mjs("document.getElementById('ybAuthModal').hidden === true"));
  check('cloud.js 登录状态同步', await mjs("(window.YANBIAN_CLOUD.getState().user||{}).username === 'mobile-check'"));
  check('登录后本地学习数据未被覆盖', await mjs(`(function(){var s=window.__YANBIAN__.getS();return (s.checkins||[]).indexOf('2026-12-16')!==-1 && (s.vocabDaily||{})['2026-12-16']===7;})()`));

  // 登出 → 下次进入模块可再弹（假后端会话也要一起登出）
  await fetch(BACKEND + '/test/logout', { method: 'POST' });
  await mjs("window.YANBIAN_CLOUD.applyUser(null)");
  await sleep(250);
  await mjs("document.querySelector('.nav-item[data-view=\"dashboard\"]').click()");
  await sleep(300);
  await mjs("document.querySelector('.nav-item[data-view=\"mistakes\"]').click()");
  await sleep(1300);
  check('登出后下一次进入模块可再弹', await mjs("document.getElementById('ybAuthModal').hidden === false"));
  check('手机端零 JS 异常', m.ex.length === 0, m.ex.join(' | '));

  /* ---------------- 桌面端回归 ---------------- */
  await fetch(BACKEND + '/test/logout', { method: 'POST' });
  await sleep(200);
  const d = await openPage(1440, 900, false);
  const djs = d.js;
  check('桌面端仍加载 hero-deck.js', await djs("!!document.querySelector('script[src*=\"hero-deck.js\"]')"));
  check('桌面端仍加载 auth-modal.js', await djs("!!window.YANBIAN_AUTH_MODAL"));
  check('桌面端首屏不弹', await djs("document.getElementById('ybAuthModal').hidden === true"));
  await djs("document.querySelector('[data-vd-open=\"reading\"]').click()");
  await sleep(1400);
  check('桌面端面板打开后弹一次', await djs("document.getElementById('ybAuthModal').hidden === false"));
  check('桌面端零 JS 异常', d.ex.length === 0, d.ex.join(' | '));

  const failed = checks.filter(c => !c[1]);
  console.log(JSON.stringify({ meCalls, authPosts, mobileExceptions: m.ex, desktopExceptions: d.ex, checks }, null, 2));
  console.log('\nRESULT ' + (checks.length - failed.length) + '/' + checks.length + (failed.length ? '; FAILED: ' + failed.map(f => f[0]).join(' | ') : ''));
  m.ws.close(); d.ws.close();
  process.exitCode = failed.length ? 1 : 0;
})().catch(e => { console.error('VERIFY ERROR', e); process.exitCode = 2; }).finally(() => {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { staticServer.close(); } catch (e) {}
  try { apiServer.close(); } catch (e) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
});
