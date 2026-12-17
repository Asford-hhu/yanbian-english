// state_revisions 只用于保留少量近期的状态快照；完整快照体量很大，不能无限累积。
// 当前状态始终保存在 user_state，裁剪历史快照不会影响用户正在使用的学习数据。
export const DEFAULT_REVISION_KEEP = 5;
export const MAX_REVISION_KEEP = 100;

export function normalizeKeep(keep) {
  const n = Number(keep);
  if (!Number.isFinite(n)) return DEFAULT_REVISION_KEEP;
  return Math.max(1, Math.min(MAX_REVISION_KEEP, Math.trunc(n)));
}

/**
 * 只保留每个用户最新的 keep 条快照。
 * @returns {{removed:number, users:number}}
 */
export function pruneRevisions(db, keep = DEFAULT_REVISION_KEEP, { userId = null, batchSize = 100, onBatch = null } = {}) {
  const limit = normalizeKeep(keep);
  const size = Math.max(1, Math.trunc(Number(batchSize) || 100));
  const users = userId
    ? [{ user_id: userId }]
    : db.prepare('SELECT DISTINCT user_id FROM state_revisions').all();
  const pick = db.prepare(`
    SELECT id FROM state_revisions
    WHERE user_id = ?
    ORDER BY version DESC
    LIMIT ? OFFSET ?
  `);
  const remove = db.prepare('DELETE FROM state_revisions WHERE id = ?');
  let removed = 0;
  for (const row of users) {
    for (;;) {
      const old = pick.all(row.user_id, size, limit);
      if (!old.length) break;
      const tx = db.transaction(() => {
        for (const r of old) removed += remove.run(r.id).changes;
      });
      tx();
      if (typeof onBatch === 'function') onBatch(removed);
    }
  }
  return { removed, users: users.length };
}
