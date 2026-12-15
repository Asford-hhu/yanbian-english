import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const ADMIN_TOKEN = 'admin-test-token-0123456789';

async function setup({ configPatch = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yanbian-admin-test-'));
  const base = loadConfig();
  const config = {
    ...base,
    dbPath: path.join(dir, 'test.db'),
    cookieSecure: false,
    logLevel: 'silent',
    adminToken: ADMIN_TOKEN,
    rateLimits: {
      register: { max: 1000, windowMs: 60000 },
      login: { max: 1000, windowMs: 60000 },
      ai: { max: 1000, windowMs: 60000 },
      admin: { max: 1000, windowMs: 60000 }
    },
    ai: { ...base.ai, apiKey: '' },
    ...configPatch
  };
  const ctx = createApp({ config });
  const server = ctx.app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    ...ctx, server, origin,
    req(route, { method = 'GET', body, cookie, token, headers = {} } = {}) {
      const h = { origin, ...headers };
      if (cookie) h.cookie = cookie;
      if (token) h.authorization = `Bearer ${token}`;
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
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

test('管理接口未配置口令返回 503，错误口令返回 401', async (t) => {
  const noToken = await setup({ configPatch: { adminToken: '' } });
  t.after(() => noToken.close());
  let res = await noToken.req('/api/admin/overview');
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, 'ADMIN_NOT_CONFIGURED');

  const ctx = await setup();
  t.after(() => ctx.close());
  res = await ctx.req('/api/admin/overview');
  assert.equal(res.status, 401);
  res = await ctx.req('/api/admin/overview', { token: 'wrong-token' });
  assert.equal(res.status, 401);
});

test('管理总览/用户/审计只返回摘要且不泄露敏感字段', async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());

  const reg = await ctx.req('/api/auth/register', {
    method: 'POST', body: { username: 'admin_test_user', password: 'correct-horse-battery' }
  });
  assert.equal(reg.status, 201);
  const cookie = cookieOf(reg);
  const put = await ctx.req('/api/state', {
    method: 'PUT', cookie,
    body: { baseVersion: 0, state: {
      theme: 'dark', checkins: ['2026-12-15'],
      practice: { reading: { q1: { correct: true } }, listening: {}, mock: {} },
      mistakes: [{ id: 'm1', q: 'test' }], vocabSaved: ['apple'],
      vocabMarked: { apple: 1 }, vocabDaily: { apple: 1 }, lastView: 'dashboard'
    } }
  });
  assert.equal(put.status, 200);

  const overview = await ctx.req('/api/admin/overview', { token: ADMIN_TOKEN });
  assert.equal(overview.status, 200);
  const o = await overview.json();
  assert.equal(o.users.total, 1);
  assert.equal(o.states.total, 1);
  assert.ok(o.states.totalBytes > 0);
  assert.equal(o.db.file, 'test.db');
  const raw = JSON.stringify(o);
  assert.doesNotMatch(raw, /password_hash|correct-horse|state_json|DASHSCOPE/i);

  const users = await ctx.req('/api/admin/users?limit=10', { token: ADMIN_TOKEN });
  assert.equal(users.status, 200);
  const u = await users.json();
  assert.equal(u.users.length, 1);
  assert.equal(u.users[0].username, 'admin_test_user');
  assert.equal(u.users[0].summary.checkins, 1);
  assert.equal(u.users[0].summary.mistakes, 1);
  assert.equal(u.users[0].summary.vocabSaved, 1);
  assert.equal(u.users[0].summary.practice, 1);
  assert.equal(Object.hasOwn(u.users[0], 'state_json'), false);

  const audit = await ctx.req('/api/admin/audit?limit=20', { token: ADMIN_TOKEN });
  assert.equal(audit.status, 200);
  const a = await audit.json();
  assert.ok(a.logs.some((x) => x.action === 'register'));
  assert.ok(a.logs.every((x) => !Object.hasOwn(x, 'password')));

  const ai = await ctx.req('/api/admin/ai', { token: ADMIN_TOKEN });
  assert.equal(ai.status, 200);
  assert.ok(Array.isArray((await ai.json()).reports));
});
