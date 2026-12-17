import fs from 'node:fs';
import { Router } from 'express';
import { rateLimit } from '../lib/rateLimit.js';

function count(n) {
  const v = Number(n || 0);
  return Number.isFinite(v) ? v : 0;
}

function parseState(raw) {
  try { return JSON.parse(raw || '{}') || {}; }
  catch { return {}; }
}

// 只返回学习摘要，绝不返回 state 原文、密码哈希、会话 token 或 API Key
function stateSummary(raw) {
  const s = parseState(raw);
  const practice = s.practice && typeof s.practice === 'object' ? s.practice : {};
  const practiceCount = ['reading', 'listening', 'mock'].reduce((sum, key) => {
    return sum + Object.keys(practice[key] && typeof practice[key] === 'object' ? practice[key] : {}).length;
  }, 0);
  return {
    checkins: Array.isArray(s.checkins) ? s.checkins.length : 0,
    mistakes: Array.isArray(s.mistakes) ? s.mistakes.length : 0,
    vocabSaved: Array.isArray(s.vocabSaved) ? s.vocabSaved.length : 0,
    vocabMarked: Object.keys(s.vocabMarked && typeof s.vocabMarked === 'object' ? s.vocabMarked : {}).length,
    practice: practiceCount,
    lastView: typeof s.lastView === 'string' ? s.lastView.slice(0, 40) : ''
  };
}

function maskIp(ip) {
  const v = String(ip || '');
  if (!v) return '';
  if (v.includes(':')) return v.split(':').slice(0, 3).join(':') + '…';
  const parts = v.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.*` : v.slice(0, 24);
}

export function adminRouter({ db, config, clientIp }) {
  const router = Router();
  const limiter = rateLimit(db, 'admin', config.rateLimits?.admin || { max: 120, windowMs: 3600_000 }, clientIp);
  router.use(limiter);

  router.get('/overview', (_req, res) => {
    const now = Date.now();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStart = today.getTime();
    const weekAgo = now - 7 * 86400_000;
    const dayAgo = now - 86400_000;

    const userStats = db.prepare('SELECT COUNT(*) AS total FROM users').get();
    const newToday = db.prepare('SELECT COUNT(*) AS c FROM users WHERE created_at >= ?').get(todayStart).c;
    const active7 = db.prepare(`
      SELECT COUNT(*) AS c FROM (
        SELECT user_id FROM sessions WHERE created_at >= ? AND revoked_at IS NULL
        UNION
        SELECT user_id FROM user_state WHERE updated_at >= ?
      )
    `).get(weekAgo, weekAgo).c;
    const stateStats = db.prepare(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(length(state_json)), 0) AS totalBytes,
             COALESCE(AVG(length(state_json)), 0) AS avgBytes,
             COALESCE(MAX(version), 0) AS maxVersion,
             COALESCE(MAX(updated_at), 0) AS lastUpdatedAt
      FROM user_state
    `).get();
    const aiStats = db.prepare(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN source = 'agent' THEN 1 ELSE 0 END), 0) AS agent,
             COALESCE(SUM(CASE WHEN source = 'none' THEN 1 ELSE 0 END), 0) AS none,
             COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS last24h,
             COALESCE(MAX(created_at), 0) AS lastAt
      FROM ai_reports
    `).get(dayAgo);
    const auditStats = db.prepare(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS last24h
      FROM audit_log
    `).get(dayAgo);
    const sessionStats = db.prepare(`
      SELECT COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN revoked_at IS NULL AND expires_at > ? THEN 1 ELSE 0 END), 0) AS active
      FROM sessions
    `).get(now);
    const recentAudit = db.prepare(`
      SELECT a.id, a.created_at, a.actor, u.username, a.action, a.detail, a.ip
      FROM audit_log a LEFT JOIN users u ON u.id = a.actor
      ORDER BY a.id DESC LIMIT 12
    `).all().map((r) => ({
      id: r.id, at: r.created_at, actor: r.username || r.actor || 'system', action: r.action,
      detail: r.detail || '', ip: maskIp(r.ip)
    }));
    const recentAi = db.prepare(`
      SELECT r.id, r.created_at, r.source, r.model, r.reason, u.username
      FROM ai_reports r LEFT JOIN users u ON u.id = r.user_id
      ORDER BY r.id DESC LIMIT 10
    `).all().map((r) => ({
      id: r.id, at: r.created_at, source: r.source, model: r.model || '', reason: r.reason || '', user: r.username || ''
    }));
    let dbBytes = 0;
    let walBytes = 0;
    try { dbBytes = fs.statSync(config.dbPath).size; } catch {}
    try { walBytes = fs.statSync(`${config.dbPath}-wal`).size; } catch {}
    let volumeTotalBytes = 0;
    let volumeFreeBytes = 0;
    try {
      // 取数据库所在卷的真实配额与剩余空间，避免把“主库/WAL 构成比例”误读成容量占用
      const st = fs.statfsSync(config.dbPath);
      volumeTotalBytes = st.blocks * st.bsize;
      volumeFreeBytes = st.bavail * st.bsize;
    } catch {}

    return res.json({
      generatedAt: now,
      service: { name: 'yanbian-backend', env: config.isProd ? 'production' : 'development', uptimeSec: Math.round(process.uptime()) },
      volume: {
        totalBytes: volumeTotalBytes,
        freeBytes: volumeFreeBytes,
        usedBytes: Math.max(0, volumeTotalBytes - volumeFreeBytes)
      },
      users: { total: count(userStats.total), newToday: count(newToday), active7d: count(active7) },
      states: {
        total: count(stateStats.total), totalBytes: count(stateStats.totalBytes), avgBytes: Math.round(count(stateStats.avgBytes)),
        maxVersion: count(stateStats.maxVersion), lastUpdatedAt: count(stateStats.lastUpdatedAt)
      },
      ai: {
        total: count(aiStats.total), agent: count(aiStats.agent), none: count(aiStats.none),
        last24h: count(aiStats.last24h), lastAt: count(aiStats.lastAt)
      },
      audit: { total: count(auditStats.total), last24h: count(auditStats.last24h) },
      sessions: { total: count(sessionStats.total), active: count(sessionStats.active) },
      db: { file: config.dbPath.split(/[\\/]/).pop(), sizeBytes: dbBytes, walBytes },
      recentAudit, recentAi
    });
  });

  router.get('/users', (req, res) => {
    const raw = Number(req.query.limit || 50);
    const limit = Math.max(1, Math.min(100, Number.isFinite(raw) ? Math.trunc(raw) : 50));
    const now = Date.now();
    const rows = db.prepare(`
      SELECT u.id, u.username, u.created_at,
             s.version, s.updated_at, length(s.state_json) AS bytes, s.state_json,
             (SELECT COUNT(*) FROM sessions WHERE user_id = u.id AND revoked_at IS NULL AND expires_at > ?) AS active_sessions,
             (SELECT COUNT(*) FROM ai_reports WHERE user_id = u.id) AS ai_calls,
             (SELECT MAX(created_at) FROM sessions WHERE user_id = u.id) AS last_session_at
      FROM users u LEFT JOIN user_state s ON s.user_id = u.id
      ORDER BY u.created_at DESC LIMIT ?
    `).all(now, limit);
    return res.json({
      users: rows.map((r) => ({
        id: r.id, username: r.username, createdAt: r.created_at,
        version: count(r.version), updatedAt: r.updated_at || 0, bytes: count(r.bytes),
        activeSessions: count(r.active_sessions), aiCalls: count(r.ai_calls),
        lastSessionAt: r.last_session_at || 0, summary: stateSummary(r.state_json)
      }))
    });
  });

  router.get('/audit', (req, res) => {
    const raw = Number(req.query.limit || 100);
    const limit = Math.max(1, Math.min(200, Number.isFinite(raw) ? Math.trunc(raw) : 100));
    const rows = db.prepare(`
      SELECT a.id, a.created_at, a.actor, u.username, a.action, a.detail, a.ip
      FROM audit_log a LEFT JOIN users u ON u.id = a.actor
      ORDER BY a.id DESC LIMIT ?
    `).all(limit);
    return res.json({
      logs: rows.map((r) => ({
        id: r.id, at: r.created_at, actor: r.username || r.actor || 'system',
        action: r.action, detail: (r.detail || '').slice(0, 200), ip: maskIp(r.ip)
      }))
    });
  });

  router.get('/ai', (req, res) => {
    const raw = Number(req.query.limit || 50);
    const limit = Math.max(1, Math.min(100, Number.isFinite(raw) ? Math.trunc(raw) : 50));
    const rows = db.prepare(`
      SELECT r.id, r.created_at, r.source, r.model, r.reason, u.username
      FROM ai_reports r LEFT JOIN users u ON u.id = r.user_id
      ORDER BY r.id DESC LIMIT ?
    `).all(limit);
    return res.json({
      reports: rows.map((r) => ({
        id: r.id, at: r.created_at, source: r.source, model: r.model || '',
        reason: r.reason || '', user: r.username || ''
      }))
    });
  });

  return router;
}
