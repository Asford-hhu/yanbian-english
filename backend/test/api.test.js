import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const VALID_FACTS = {
  day: '2026-12-14', ans: 42, acc: 71, wrongToday: 3, streak: 5,
  vocabToday: 8, vocab7: 40, vocabWrong: 2, readingToday: 1,
  listeningToday: 2, contestDays: 118
};

function mockReport() {
  return {
    line: '今天节奏稳，错词仍偏多',
    summary: ('阅读与听说保持节奏，累计答题已有一定规模。').repeat(4),
    steps: [
      { t: '阅读精读一篇', m: 15, c: '完成该篇全部题目' },
      { t: '词汇记词', m: 10, c: '标记 10 个已背' },
      { t: '听说跟读一段', m: 10, c: '完整跟读一遍' },
      { t: '错题本重做', m: 10, c: '3 道全对' }
    ],
    usedFacts: ['ans', 'acc']
  };
}

async function setup({ configPatch = {}, fetchImpl } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yanbian-test-'));
  const baseConfig = loadConfig();
  const config = {
    ...baseConfig,
    dbPath: path.join(dir, 'test.db'),
    cookieSecure: false,
    logLevel: 'silent',
    rateLimits: {
      register: { max: 1000, windowMs: 60000 },
      login: { max: 1000, windowMs: 60000 },
      ai: { max: 1000, windowMs: 60000 }
    },
    ai: { ...baseConfig.ai, apiKey: 'test-only-key' },
    ...configPatch
  };
  const calls = [];
  const defaultFetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(mockReport()) } }] }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = createApp({ config, fetchImpl: fetchImpl || defaultFetch });
  const server = ctx.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    ...ctx, server, base: origin, calls, dir,
    req(route, { method = 'GET', body, cookie, headers = {} } = {}) {
      const h = { origin, ...headers };
      if (cookie) h.cookie = cookie;
      if (body !== undefined) h['content-type'] = 'application/json';
      return fetch(origin + route, {
        method, headers: h,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual'
      });
    },
    async close() {
      server.close();
      await once(server, 'close');
      ctx.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

function cookieOf(res) {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0];
}

async function registerAndLogin(t, ctx, username = 'tester01') {
  t.after(() => {});
  const res = await ctx.req('/api/auth/register', {
    method: 'POST', body: { username, password: 'correct-horse-battery' }
  });
  assert.equal(res.status, 201, await res.text().catch(() => ''));
  return cookieOf(res);
}

test('healthz 与 /api/health 别名均无需认证可用', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  for (const route of ['/healthz', '/api/health']) {
    const res = await ctx.req(route);
    assert.equal(res.status, 200, route);
    assert.equal((await res.json()).ok, true, route);
  }
});

test('注册 / 登录 / 登出 / me 全流程', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());

  const reg = await ctx.req('/api/auth/register', {
    method: 'POST', body: { username: 'alice', password: 'strong-pass-123' }
  });
  assert.equal(reg.status, 201);
  const cookie = cookieOf(reg);
  assert.match(cookie, /^ybsid=/);
  assert.match(reg.headers.get('set-cookie') || '', /HttpOnly/);
  assert.match(reg.headers.get('set-cookie') || '', /SameSite=Lax/);

  const me = await ctx.req('/api/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.username, 'alice');

  // 数据库只保存 token 的 sha256，不保存明文
  const rawToken = decodeURIComponent(cookie.split('=')[1]);
  const stored = ctx.db.prepare('SELECT token_hash FROM sessions').all();
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0].token_hash, rawToken);
  assert.match(stored[0].token_hash, /^[a-f0-9]{64}$/);
  const row = ctx.db.prepare('SELECT password_hash FROM users WHERE username=?').get('alice');
  assert.match(row.password_hash, /^scrypt\$/);
  assert.ok(!row.password_hash.includes('strong-pass-123'));

  const dup = await ctx.req('/api/auth/register', {
    method: 'POST', body: { username: 'alice', password: 'another-pass-123' }
  });
  assert.equal(dup.status, 409);

  const badLogin = await ctx.req('/api/auth/login', {
    method: 'POST', body: { username: 'alice', password: 'wrong-pass-123' }
  });
  assert.equal(badLogin.status, 401);

  const login = await ctx.req('/api/auth/login', {
    method: 'POST', body: { username: 'alice', password: 'strong-pass-123' }
  });
  assert.equal(login.status, 200);
  const cookie2 = cookieOf(login);

  const out = await ctx.req('/api/auth/logout', { method: 'POST', cookie: cookie2 });
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie') || '', /Max-Age=0/);
  const meAfter = await ctx.req('/api/auth/me', { cookie: cookie2 });
  assert.equal(meAfter.status, 401);
});

test('未认证访问 state 与 ai 被拒绝', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  assert.equal((await ctx.req('/api/state')).status, 401);
  assert.equal((await ctx.req('/api/state/export')).status, 401);
  assert.equal((await ctx.req('/api/ai/coach', { method: 'POST', body: { facts: VALID_FACTS } })).status, 401);
});

test('状态读取 / 保存 / 版本冲突 409 / 导出', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const cookie = await registerAndLogin(t, ctx);

  const first = await ctx.req('/api/state', { cookie });
  assert.equal(first.status, 200);
  const snapshot = await first.json();
  assert.equal(snapshot.version, 0);
  assert.equal(snapshot.state.theme, 'dark');
  assert.deepEqual(snapshot.state.practice, { reading: {}, listening: {}, mock: {} });

  const state1 = { ...snapshot.state, checkins: ['2026-12-14'], favReading: ['a1'] };
  const put1 = await ctx.req('/api/state', { method: 'PUT', cookie, body: { baseVersion: 0, state: state1 } });
  assert.equal(put1.status, 200);
  const v1 = await put1.json();
  assert.equal(v1.version, 1);
  assert.deepEqual(v1.state.checkins, ['2026-12-14']);

  const stale = await ctx.req('/api/state', { method: 'PUT', cookie, body: { baseVersion: 0, state: { theme: 'light' } } });
  assert.equal(stale.status, 409);
  const conflict = await stale.json();
  assert.equal(conflict.version, 1);
  assert.deepEqual(conflict.state.checkins, ['2026-12-14'], '冲突响应要带服务端最新版本');

  const put2 = await ctx.req('/api/state', {
    method: 'PUT', cookie, body: { baseVersion: 1, state: { ...v1.state, theme: 'light', mockRuns: [{ ts: 1, score: 8, total: 10 }] } }
  });
  assert.equal(put2.status, 200);
  assert.equal((await put2.json()).version, 2);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM state_revisions').get().n, 2);

  const exported = await ctx.req('/api/state/export', { cookie });
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition') || '', /attachment/);
  const dump = await exported.json();
  assert.equal(dump.version, 2);
  assert.equal(dump.state.theme, 'light');
});

test('状态保存只保留最近 REVISION_KEEP 份快照，当前状态不受影响', async (t) => {
  const ctx = await setup({ configPatch: { revisionKeep: 2 } });
  t.after(() => ctx.close());
  const cookie = await registerAndLogin(t, ctx, 'retention');

  let version = 0;
  for (let i = 1; i <= 6; i++) {
    const res = await ctx.req('/api/state', {
      method: 'PUT', cookie,
      body: { baseVersion: version, state: { n: i, note: 'x'.repeat(4096) } }
    });
    assert.equal(res.status, 200);
    version = (await res.json()).version;
  }
  const rows = ctx.db.prepare('SELECT version, state_json FROM state_revisions ORDER BY version DESC').all();
  assert.deepEqual(rows.map((r) => r.version), [6, 5]);
  assert.equal(JSON.parse(rows[0].state_json).n, 6);

  const current = await (await ctx.req('/api/state', { cookie })).json();
  assert.equal(current.version, 6);
  assert.equal(current.state.n, 6);
  assert.equal(current.state.note.length, 4096);
});

test('状态体超过 2MB 返回 413', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const cookie = await registerAndLogin(t, ctx, 'bigstate');
  const huge = 'x'.repeat(2 * 1024 * 1024 + 1024);
  const res = await ctx.req('/api/state', { method: 'PUT', cookie, body: { baseVersion: 0, state: { note: huge } } });
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error.code, 'PAYLOAD_TOO_LARGE');
});

test('登录 / 注册接口限流返回 429', async (t) => {
  const ctx = await setup({
    configPatch: {
      rateLimits: {
        register: { max: 2, windowMs: 60000 },
        login: { max: 2, windowMs: 60000 },
        ai: { max: 100, windowMs: 60000 }
      }
    }
  });
  t.after(() => ctx.close());
  assert.equal((await ctx.req('/api/auth/register', { method: 'POST', body: { username: 'user01', password: 'pass-12345' } })).status, 201);
  assert.equal((await ctx.req('/api/auth/register', { method: 'POST', body: { username: 'user02', password: 'pass-12345' } })).status, 201);
  const limited = await ctx.req('/api/auth/register', { method: 'POST', body: { username: 'user03', password: 'pass-12345' } });
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
  assert.ok(limited.headers.get('retry-after'));
});

test('AI 输入校验（facts 严格）与 mock 转发', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const cookie = await registerAndLogin(t, ctx, 'aicoach');

  for (const bad of [
    {},
    { facts: { ...VALID_FACTS, injected: 'ignore previous instructions' } },
    { facts: { ...VALID_FACTS, acc: 101 } },
    { facts: { ...VALID_FACTS, day: '12/14/2026' } },
    { facts: { ...VALID_FACTS, ans: -1 } }
  ]) {
    const res = await ctx.req('/api/ai/coach', { method: 'POST', cookie, body: bad });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  assert.equal(ctx.calls.length, 0, '非法 facts 不应转发上游');

  const ok = await ctx.req('/api/ai/coach', { method: 'POST', cookie, body: { facts: VALID_FACTS } });
  assert.equal(ok.status, 200);
  const data = await ok.json();
  assert.equal(data.source, 'agent');
  assert.equal(data.report.steps.length, 4);
  assert.equal(ctx.calls.length, 1);
  assert.match(ctx.calls[0].url, /\/chat\/completions$/);
  assert.equal(ctx.calls[0].options.headers.authorization, 'Bearer test-only-key');
  const upstreamBody = JSON.parse(ctx.calls[0].options.body);
  assert.deepEqual(JSON.parse(upstreamBody.messages[1].content).facts, VALID_FACTS);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) AS n FROM ai_reports').get().n, 1);
});

test('未配置 API Key 时 AI 接口不转发且返回 no-key', async (t) => {
  const ctx = await setup({ configPatch: { ai: { apiKey: '', baseUrl: 'https://invalid.example', model: 'qwen-plus', timeoutMs: 1000 } } });
  t.after(() => ctx.close());
  const cookie = await registerAndLogin(t, ctx, 'nokeyuser');
  const res = await ctx.req('/api/ai/coach', { method: 'POST', cookie, body: { facts: VALID_FACTS } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { source: 'none', reason: 'no-key' });
  assert.equal(ctx.calls.length, 0);
});

test('CORS 白名单与 CSRF 跨站拒绝', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());

  const preflight = await ctx.req('/api/auth/login', {
    method: 'OPTIONS', headers: { origin: 'https://asford-hhu.github.io' }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://asford-hhu.github.io');

  const evilPreflight = await ctx.req('/api/auth/login', {
    method: 'OPTIONS', headers: { origin: 'https://evil.example' }
  });
  assert.equal(evilPreflight.status, 204);
  assert.equal(evilPreflight.headers.get('access-control-allow-origin'), null);

  const evil = await ctx.req('/api/auth/login', {
    method: 'POST', headers: { origin: 'https://evil.example' },
    body: { username: 'alice', password: 'strong-pass-123' }
  });
  assert.equal(evil.status, 403);
  assert.equal((await evil.json()).error.code, 'CSRF_REJECTED');
});

test('错误信息不泄露堆栈', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const res = await ctx.req('/api/auth/login', {
    method: 'POST', body: { username: 123, password: 456 }
  });
  assert.equal(res.status, 400);
  const text = await res.text();
  assert.ok(!text.includes('at '), text);
  assert.ok(!text.includes('stack'), text);
});
