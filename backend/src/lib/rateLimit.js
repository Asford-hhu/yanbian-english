// 固定窗口限流，计数落 SQLite，重启不丢失
export function rateLimit(db, scope, { max, windowMs }, keyFn = (req) => req.ip || req.socket?.remoteAddress || 'unknown') {
  return (req, res, next) => {
    const now = Date.now();
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const key = String(keyFn(req));
    const row = db.prepare('SELECT hit_count FROM rate_limits WHERE scope=? AND bucket_key=? AND window_start=?')
      .get(scope, key, windowStart);
    if (row && row.hit_count >= max) {
      const retryAfter = Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: { code: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' },
        retryAfter
      });
    }
    db.prepare(`
      INSERT INTO rate_limits (scope, bucket_key, window_start, hit_count)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(scope, bucket_key, window_start) DO UPDATE SET hit_count = hit_count + 1
    `).run(scope, key, windowStart);
    next();
  };
}

export function cleanupRateLimits(db, olderThanMs = 7 * 24 * 3600_000) {
  const cutoff = Date.now() - olderThanMs;
  return db.prepare('DELETE FROM rate_limits WHERE window_start < ?').run(cutoff).changes;
}
