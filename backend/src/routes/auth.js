import { Router } from 'express';
import { hashPassword, verifyPassword, newToken, tokenHash, parseCookies, sessionCookie, clearCookie, newId } from '../lib/auth.js';
import { registerSchema, loginSchema, formatZodError } from '../lib/validate.js';
import { rateLimit } from '../lib/rateLimit.js';
import { requireAuth } from '../lib/security.js';

function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) return { error: formatZodError(result.error) };
  return { value: result.data };
}

export function authRouter({ db, config, logger, clientIp }) {
  const router = Router();
  const audit = (req, action, detail) => {
    db.prepare('INSERT INTO audit_log (created_at, actor, action, detail, ip) VALUES (?, ?, ?, ?, ?)')
      .run(Date.now(), req.user?.id || null, action, detail ?? null, clientIp(req));
  };

  router.post('/register', rateLimit(db, 'register', config.rateLimits.register, clientIp), async (req, res) => {
    const { error, value } = parse(registerSchema, req.body);
    if (error) return res.status(400).json({ error: { code: 'BAD_INPUT', message: error } });

    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(value.username);
    if (exists) return res.status(409).json({ error: { code: 'USER_EXISTS', message: '用户名已被占用' } });

    const id = newId();
    const passwordHash = await hashPassword(value.password);
    const now = Date.now();
    const token = newToken();
    try {
      db.transaction(() => {
        db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)')
          .run(id, value.username, passwordHash, now);
        db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
          .run(tokenHash(token), id, now, now + config.sessionTtlMs);
        db.prepare('INSERT INTO user_state (user_id, version, state_json, updated_at) VALUES (?, 0, ?, ?)')
          .run(id, '{}', now);
        db.prepare('INSERT INTO audit_log (created_at, actor, action, detail, ip) VALUES (?, ?, ?, ?, ?)')
          .run(now, id, 'register', null, clientIp(req));
      })();
    } catch (err) {
      logger.error('register failed', { msg: String(err && err.message) });
      return res.status(500).json({ error: { code: 'INTERNAL', message: '注册失败，请稍后重试' } });
    }
    res.setHeader('Set-Cookie', sessionCookie({ name: config.cookieName, token, maxAgeMs: config.sessionTtlMs, secure: config.cookieSecure, sameSite: config.cookieSameSite }));
    return res.status(201).json({ user: { id, username: value.username, createdAt: now } });
  });

  router.post('/login', rateLimit(db, 'login', config.rateLimits.login, clientIp), async (req, res) => {
    const { error, value } = parse(loginSchema, req.body);
    if (error) return res.status(400).json({ error: { code: 'BAD_INPUT', message: error } });

    const user = db.prepare('SELECT id, username, password_hash, created_at FROM users WHERE username = ?').get(value.username);
    // 用户不存在时也做一次 scrypt，避免时序侧信道枚举用户名
    const ok = await verifyPassword(value.password, user ? user.password_hash : await hashPassword('dummy-password-for-timing'));
    if (!user || !ok) {
      audit(req, 'login_failed', null);
      return res.status(401).json({ error: { code: 'BAD_CREDENTIALS', message: '用户名或密码错误' } });
    }
    const now = Date.now();
    const token = newToken();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(tokenHash(token), user.id, now, now + config.sessionTtlMs);
    audit(req, 'login', null);
    res.setHeader('Set-Cookie', sessionCookie({ name: config.cookieName, token, maxAgeMs: config.sessionTtlMs, secure: config.cookieSecure, sameSite: config.cookieSameSite }));
    return res.json({ user: { id: user.id, username: user.username, createdAt: user.created_at } });
  });

  router.post('/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie || '')[config.cookieName];
    if (token) {
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(Date.now(), tokenHash(token));
    }
    audit(req, 'logout', null);
    res.setHeader('Set-Cookie', clearCookie({ name: config.cookieName, secure: config.cookieSecure, sameSite: config.cookieSameSite }));
    return res.json({ ok: true });
  });

  router.get('/me', requireAuth(db, config), (req, res) => {
    if (!req.user) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: '请先登录' } });
    return res.json({ user: { id: req.user.id, username: req.user.username, createdAt: req.user.created_at } });
  });

  return router;
}
