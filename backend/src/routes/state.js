import { Router } from 'express';
import { stateUpdateSchema, formatZodError } from '../lib/validate.js';
import { normalizeKeep } from '../lib/revisions.js';
import { defaultState } from '../db.js';

function mergeState(stored) {
  let parsed = {};
  try { parsed = JSON.parse(stored || '{}'); } catch { parsed = {}; }
  const base = defaultState();
  return {
    ...base,
    ...parsed,
    practice: { ...base.practice, ...(parsed.practice && typeof parsed.practice === 'object' ? parsed.practice : {}) }
  };
}

export function stateRouter({ db, config, logger, clientIp }) {
  const router = Router();

  function read(userId) {
    const row = db.prepare('SELECT version, state_json, updated_at FROM user_state WHERE user_id = ?').get(userId);
    if (!row) return { version: 0, state: defaultState(), updatedAt: null };
    return { version: row.version, state: mergeState(row.state_json), updatedAt: row.updated_at };
  }

  router.get('/', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json(read(req.user.id));
  });

  router.put('/', (req, res) => {
    const parsed = stateUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: 'BAD_INPUT', message: formatZodError(parsed.error) } });
    }
    const { baseVersion, state } = parsed.data;
    const serialized = JSON.stringify(state);
    if (Buffer.byteLength(serialized, 'utf8') > config.stateMaxBytes) {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '学习状态超过 2MB 限制' } });
    }

    const current = read(req.user.id);
    if (baseVersion !== current.version) {
      return res.status(409).json({
        error: { code: 'VERSION_CONFLICT', message: '状态已被其他设备更新，请刷新后重试' },
        version: current.version,
        state: current.state,
        updatedAt: current.updatedAt
      });
    }

    const nextVersion = current.version + 1;
    const now = Date.now();
    try {
      db.transaction(() => {
        const result = db.prepare(`
          UPDATE user_state SET version = ?, state_json = ?, updated_at = ?
          WHERE user_id = ? AND version = ?
        `).run(nextVersion, serialized, now, req.user.id, baseVersion);
        if (result.changes !== 1) throw Object.assign(new Error('conflict'), { status: 409 });
        db.prepare('INSERT INTO state_revisions (user_id, version, state_json, created_at) VALUES (?, ?, ?, ?)')
          .run(req.user.id, nextVersion, serialized, now);
        // 每次保存都会生成一份全量快照；只保留最近几份，避免历史版本无限占满卷。
        // user_state 始终保存最新状态，裁剪 state_revisions 不影响当前学习数据。
        const keepRevisions = normalizeKeep(config.revisionKeep);
        db.prepare(`
          DELETE FROM state_revisions
          WHERE user_id = ? AND id NOT IN (
            SELECT id FROM state_revisions WHERE user_id = ? ORDER BY version DESC LIMIT ?
          )
        `).run(req.user.id, req.user.id, keepRevisions);
        db.prepare('INSERT INTO audit_log (created_at, actor, action, detail, ip) VALUES (?, ?, ?, ?, ?)')
          .run(now, req.user.id, 'state.save', `v${nextVersion}`, clientIp(req));
      })();
    } catch (err) {
      if (err.status === 409) {
        const fresh = read(req.user.id);
        return res.status(409).json({
          error: { code: 'VERSION_CONFLICT', message: '状态已被其他设备更新，请刷新后重试' },
          version: fresh.version, state: fresh.state, updatedAt: fresh.updatedAt
        });
      }
      logger.error('state save failed', { msg: String(err && err.message) });
      return res.status(500).json({ error: { code: 'INTERNAL', message: '保存失败' } });
    }
    return res.json({ version: nextVersion, state: mergeState(serialized), updatedAt: now });
  });

  router.get('/export', (req, res) => {
    const snapshot = read(req.user.id);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="yansbian_study_${req.user.username}_${new Date().toISOString().slice(0, 10)}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), version: snapshot.version, state: snapshot.state }, null, 2));
  });

  return router;
}
