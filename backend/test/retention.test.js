import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { DEFAULT_REVISION_KEEP, MAX_REVISION_KEEP, normalizeKeep, pruneRevisions } from '../src/lib/revisions.js';

test('normalizeKeep 对非法值回退默认值并限制在 1..100', () => {
  assert.equal(normalizeKeep(undefined), DEFAULT_REVISION_KEEP);
  assert.equal(normalizeKeep('abc'), DEFAULT_REVISION_KEEP);
  assert.equal(normalizeKeep(0), 1);
  assert.equal(normalizeKeep(-3), 1);
  assert.equal(normalizeKeep(3.9), 3);
  assert.equal(normalizeKeep(1000), MAX_REVISION_KEEP);
});

test('pruneRevisions 按批次裁剪每个用户的旧快照并回调进度', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yanbian-retention-'));
  const db = openDb(path.join(dir, 'test.db'));
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const addUser = db.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)');
  const addRevision = db.prepare('INSERT INTO state_revisions (user_id, version, state_json, created_at) VALUES (?, ?, ?, ?)');
  for (const id of ['u1', 'u2']) {
    addUser.run(id, id, 'hash', 1);
    for (let version = 1; version <= 7; version++) {
      addRevision.run(id, version, JSON.stringify({ version }), version);
    }
  }

  const batches = [];
  const result = pruneRevisions(db, 2, { batchSize: 2, onBatch: (removed) => batches.push(removed) });
  assert.deepEqual(result, { removed: 10, users: 2 });
  assert.deepEqual(batches, [2, 4, 5, 7, 9, 10]);

  for (const id of ['u1', 'u2']) {
    const versions = db.prepare('SELECT version FROM state_revisions WHERE user_id = ? ORDER BY version DESC').all(id)
      .map((r) => r.version);
    assert.deepEqual(versions, [7, 6]);
  }
});
