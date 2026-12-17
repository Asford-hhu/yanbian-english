// 启动前维护：裁剪无限累积的全量 state_revisions，并在卷空间紧张时压缩数据库。
// 当前学习数据（user_state）始终保留；操作对象只是历史快照副本。
// 用法：node scripts/prune-revisions.mjs（Docker entrypoint 在 migrate 之前执行）
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { pruneRevisions } from '../src/lib/revisions.js';

const config = loadConfig();
const dbPath = config.dbPath;
const backupPath = dbPath + '.precompact';
const tmpPrefix = path.basename(dbPath) + '.compact-';
const COMPACT_MIN_BYTES = Math.max(1, Number(process.env.RETENTION_COMPACT_MIN_MB || 32)) * 1024 * 1024;
// 卷快满时仍需能写到同目录临时库。裁剪后的库通常只有几百 KB~几 MB，
// 2 MB 周转即可开始 VACUUM INTO；写入失败会被安全跳过，不会动原库。
const COMPACT_FREE_MIN_BYTES = Math.max(1, Number(process.env.RETENTION_COMPACT_FREE_MIN_MB || 2)) * 1024 * 1024;
const CHECKPOINT_EVERY = 200;

function log(...args) { console.log('[retention]', ...args); }
function exists(p) { try { return fs.existsSync(p); } catch { return false; } }
function sizeOf(p) { try { return fs.statSync(p).size; } catch { return 0; } }
function removeQuiet(p) { try { fs.rmSync(p, { force: true }); } catch {} }
function sidecars(p) { return [p + '-wal', p + '-shm']; }

function recoverInterruptedSwap() {
  // 换库窗口内进程被杀：原库被改名为 .precompact，新库尚未改名回 dbPath。
  if (!exists(dbPath) && exists(backupPath)) {
    fs.renameSync(backupPath, dbPath);
    for (const s of sidecars(dbPath)) removeQuiet(s);
    log('recovered database from interrupted compaction');
  }
  // 清理未完成压缩留下的临时库（只在主库存在且可读时）
  if (exists(dbPath)) {
    const dir = path.dirname(dbPath);
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(tmpPrefix)) removeQuiet(path.join(dir, name));
    }
    // 换库完成后进程被杀：主库已是验证通过的新库，旧备份可以回收。
    if (exists(backupPath)) {
      try {
        verifyDatabase(dbPath);
        removeQuiet(backupPath);
        log('removed stale precompact backup');
      } catch (err) {
        log('kept precompact backup (current database not verified):', String(err && err.message));
      }
    }
  }
}

function snapshot(db) {
  const one = (sql) => db.prepare(sql).get();
  return {
    tables: {
      users: one('SELECT COUNT(*) AS n FROM users').n,
      sessions: one('SELECT COUNT(*) AS n FROM sessions').n,
      userState: one('SELECT COUNT(*) AS n, COALESCE(SUM(length(state_json)), 0) AS bytes, COALESCE(SUM(version), 0) AS versions FROM user_state'),
      revisions: one('SELECT COUNT(*) AS n FROM state_revisions').n,
      aiReports: one('SELECT COUNT(*) AS n FROM ai_reports').n,
      audit: one('SELECT COUNT(*) AS n FROM audit_log').n,
      rateLimits: one('SELECT COUNT(*) AS n FROM rate_limits').n
    }
  };
}

function verifyDatabase(file) {
  const db = new Database(file, { readonly: true });
  try {
    const check = db.pragma('integrity_check', { simple: true });
    if (check !== 'ok') throw new Error('integrity_check failed: ' + check);
    return snapshot(db);
  } finally {
    db.close();
  }
}

function compactDatabase(before) {
  const tmpPath = dbPath + '.compact-' + process.pid;
  removeQuiet(tmpPath);
  const src = new Database(dbPath);
  try {
    src.pragma('wal_checkpoint(TRUNCATE)');
    const escaped = tmpPath.replace(/'/g, "''");
    src.exec(`VACUUM INTO '${escaped}'`);
  } finally {
    src.close();
  }
  const after = verifyDatabase(tmpPath);
  if (JSON.stringify(after) !== JSON.stringify(before)) {
    removeQuiet(tmpPath);
    throw new Error('compacted snapshot mismatch');
  }
  if (fs.statSync(tmpPath).size >= fs.statSync(dbPath).size) {
    removeQuiet(tmpPath);
    log('no space reclaimed; keep original database');
    return false;
  }
  // 无并发连接（启动前）。先改名保留回滚路径，再删除旧 WAL/SHM，最后原子换入新库。
  removeQuiet(backupPath);
  fs.renameSync(dbPath, backupPath);
  let swapped = false;
  try {
    for (const s of sidecars(dbPath)) removeQuiet(s);
    fs.renameSync(tmpPath, dbPath);
    swapped = true;
    verifyDatabase(dbPath);
  } catch (err) {
    if (swapped) removeQuiet(dbPath);
    for (const s of sidecars(dbPath)) removeQuiet(s);
    if (exists(backupPath)) fs.renameSync(backupPath, dbPath);
    removeQuiet(tmpPath);
    throw err;
  }
  removeQuiet(backupPath);
  return true;
}

try {
  recoverInterruptedSwap();
  if (!exists(dbPath)) {
    log('database not created yet; skip');
  } else {
    const db = openDb(dbPath);
    let removed = 0;
    try {
      const result = pruneRevisions(db, config.revisionKeep, {
        batchSize: CHECKPOINT_EVERY,
        onBatch: () => { try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch {} }
      });
      removed = result.removed;
      try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch {}
    } finally {
      db.close();
    }
    const beforeBytes = sizeOf(dbPath);
    log('pruned revisions', { removed, keepPerUser: config.revisionKeep, dbBytes: beforeBytes });
    if (beforeBytes >= COMPACT_MIN_BYTES) {
      let free = 0;
      try { const st = fs.statfsSync(dbPath); free = st.bavail * st.bsize; } catch {}
      const files = {
        main: sizeOf(dbPath),
        wal: sizeOf(dbPath + '-wal'),
        shm: sizeOf(dbPath + '-shm'),
        backup: sizeOf(backupPath)
      };
      log('compaction check', { free, freeMin: COMPACT_FREE_MIN_BYTES, files });
      // 压缩后的库只含当前状态和保留快照，远小于原库；留出 2MB 周转即可。
      if (free > COMPACT_FREE_MIN_BYTES) {
        const before = verifyDatabase(dbPath);
        try {
          const compacted = compactDatabase(before);
          log('compaction', { compacted, beforeBytes, afterBytes: sizeOf(dbPath), freeAfter: (() => {
            try { const st = fs.statfsSync(dbPath); return st.bavail * st.bsize; } catch { return 0; }
          })() });
        } catch (err) {
          log('compaction skipped:', String(err && err.message));
        }
      } else {
        log('compaction skipped: low free disk space', { free, freeMin: COMPACT_FREE_MIN_BYTES });
      }
    }
  }
} catch (err) {
  // 维护失败不阻止服务启动；原始数据库未被删除。
  console.error('[retention] maintenance failed:', err && err.stack || err);
}
