#!/bin/sh
set -e

# 迁移先于服务启动；server.js 内的 migrate 是幂等兜底，不会重复建表。
: "${DB_PATH:=/data/yanbian.db}"
echo "[entrypoint] retention maintenance: $DB_PATH"
node scripts/prune-revisions.mjs
echo "[entrypoint] migrate: $DB_PATH"
node src/migrate.js

exec "$@"
