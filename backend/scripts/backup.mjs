import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

// 在线备份：better-sqlite3 的 backup() 会生成一致性快照，避免直接 copy .db 时丢 WAL。
// 默认在 docker compose --profile backup 中运行，源库只读，快照写到 /backups。
const dbPath = process.env.DB_PATH || '/data/yanbian.db';
const backupDir = process.env.BACKUP_DIR || '/backups';
const keepRaw = Number(process.env.BACKUP_KEEP || 14);
const keep = Number.isFinite(keepRaw) && keepRaw > 0 ? Math.trunc(keepRaw) : 14;

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.join(backupDir, `yanbian-${stamp}.db`);

const db = new Database(dbPath, { readonly: true, fileMustExist: true });
try {
  await db.backup(dest);
  console.log(`[backup] ${dest}`);

  const files = fs.readdirSync(backupDir)
    .filter((name) => /^yanbian-.*\.db$/.test(name))
    .sort()
    .reverse();
  for (const stale of files.slice(keep)) {
    fs.unlinkSync(path.join(backupDir, stale));
    console.log(`[backup] removed ${stale}`);
  }
  console.log(`[backup] kept ${Math.min(files.length, keep)} snapshot(s)`);
} finally {
  db.close();
}
