import crypto from 'node:crypto';
import { parseCookies, tokenHash } from './auth.js';

function hostOf(value) {
  try { return new URL(value).host.toLowerCase(); }
  catch { return ''; }
}

// 白名单站点之外，同源请求（Origin/Referer 的 host 与 Host 头一致）同样放行。
// 这样反向代理 / 自定义端口部署不需要改代码。
function isSameOrigin(req, value) {
  const host = String(req.headers.host || '').toLowerCase();
  return !!host && hostOf(value) === host;
}

export function corsMiddleware(config) {
  const allowed = new Set(config.allowedOrigins.map((o) => o.toLowerCase().replace(/\/+$/, '')));
  return (req, res, next) => {
    const origin = req.headers.origin;
    const normalized = origin ? origin.toLowerCase().replace(/\/+$/, '') : '';
    if (normalized && allowed.has(normalized)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-requested-with, authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  };
}

// SameSite=Lax 是第一道防线；这里再做 Origin/Referer 同源校验挡 CSRF。
// 无 Origin 且无 Referer 视为非浏览器客户端（curl/服务端），放行。
export function csrfMiddleware(config) {
  const allowedHosts = new Set(config.allowedOrigins.map(hostOf).filter(Boolean));
  const allowedOrigins = new Set(config.allowedOrigins.map((o) => o.toLowerCase().replace(/\/+$/, '')));
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    // Sec-Fetch-Site 是浏览器提供的最可靠信号
    const fetchSite = req.headers['sec-fetch-site'];
    const origin = req.headers.origin ? String(req.headers.origin).toLowerCase().replace(/\/+$/, '') : '';
    const referer = req.headers.referer ? String(req.headers.referer) : '';
    const cookieHeader = req.headers.cookie || '';
    const hasSessionCookie = Object.keys(parseCookies(cookieHeader)).includes(config.cookieName);

    // 跨域但 Origin 在白名单内也允许：前端与 API 分域部署时必须靠白名单 +
    // SameSite=None(Secure) 或同站反代配合，不能仅凭 Sec-Fetch-Site 一刀切。
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none' && fetchSite !== 'same-site' && !origin) {
      return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: '跨站请求被拒绝' } });
    }
    if (origin) {
      if (!allowedOrigins.has(origin) && !isSameOrigin(req, origin)) {
        return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: '请求来源不在白名单' } });
      }
      return next();
    }
    if (referer) {
      if (!allowedHosts.has(hostOf(referer)) && !isSameOrigin(req, referer)) {
        return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: '请求来源不在白名单' } });
      }
      return next();
    }
    // 浏览器带会话 cookie 却不带任何来源信息，按跨站处理
    if (hasSessionCookie && !config.allowMissingOrigin) {
      return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: '缺少请求来源信息' } });
    }
    return next();
  };
}

export function requireAuth(db, config) {
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie || '')[config.cookieName];
    if (!token) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: '请先登录' } });
    const now = Date.now();
    const session = db.prepare(`
      SELECT s.token_hash, s.expires_at, s.revoked_at, u.id, u.username, u.created_at
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash(token));
    if (!session || session.revoked_at || session.expires_at <= now) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: '会话无效或已过期' } });
    }
    req.user = { id: session.id, username: session.username, createdAt: session.created_at };
    req.sessionHash = session.token_hash;
    next();
  };
}

function sameSecret(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

// 管理面板专用：独立 ADMIN_TOKEN，Bearer 头传递，不使用普通用户会话
export function requireAdmin(config) {
  return (req, res, next) => {
    const expected = String(config.adminToken || '');
    if (!expected) {
      return res.status(503).json({ error: { code: 'ADMIN_NOT_CONFIGURED', message: '管理口令未配置，请设置 ADMIN_TOKEN' } });
    }
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';
    if (!token || !sameSecret(token, expected)) {
      return res.status(401).json({ error: { code: 'ADMIN_UNAUTHORIZED', message: '管理口令无效' } });
    }
    return next();
  };
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: '接口不存在' } });
}

// 统一错误出口：不回传堆栈、SQL、上游响应体
export function errorHandler(logger) {
  return (err, req, res, _next) => {
    if (res.headersSent) return;
    const status = err.status || (err.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ? 413 : 500);
    if (status === 413) {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体超过 2MB 限制' } });
    }
    if (status < 500) {
      return res.status(status).json({ error: { code: err.code || 'BAD_REQUEST', message: err.message || '请求无效' } });
    }
    logger.error('unhandled error', { msg: String(err && err.message), path: req.path, method: req.method });
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误' } });
  };
}
