import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

// 与前端 app.js 的 DEFAULT_STATE 保持同构，未登录/首次读取时返回这份默认值
export const DEFAULT_STATE = Object.freeze({
  theme: 'dark',
  checkins: [],
  practice: { reading: {}, listening: {}, mock: {} },
  vocabSaved: [],
  vocabMarked: {},
  vocabDaily: {},
  vocabLast: {},
  reviewDaily: {},
  reviewActs: {},
  favExpr: [],
  favReading: [],
  favListening: [],
  readingDone: {},
  mistakes: [],
  mockRuns: [],
  lastView: 'dashboard'
});

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_state (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL DEFAULT 0,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS state_revisions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, version)
);

CREATE TABLE IF NOT EXISTS ai_reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  source     TEXT NOT NULL,
  model      TEXT,
  facts_json TEXT NOT NULL,
  report_json TEXT,
  reason     TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_reports_user ON ai_reports(user_id, created_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  actor      TEXT,
  action     TEXT NOT NULL,
  detail     TEXT,
  ip         TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  scope        TEXT NOT NULL,
  bucket_key   TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  hit_count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, bucket_key, window_start)
);
`;

export function migrate(db) {
  db.exec(SCHEMA);
}

export function openDb(dbPath, { logger = () => {} } = {}) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  logger({ level: 'info', msg: 'database ready', dbPath });
  return db;
}

export function defaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}
