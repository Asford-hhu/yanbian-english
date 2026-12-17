import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 零依赖 .env 加载：进程环境变量优先，不覆盖已显式传入的值
function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}
loadDotEnv();

const DEFAULT_ORIGINS = [
  'https://yanbian-english-notebook-cvatk389l03.qoder.website',
  'https://asford-hhu.github.io',
  'http://localhost:5173',
  'http://localhost:8791',
  'http://localhost:8792',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8791',
  'http://127.0.0.1:8792',
  'http://localhost:3001',
  'http://127.0.0.1:3001'
];

function intEnv(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${name} 必须是数字`);
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function originsEnv() {
  const fromEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  // 设置了白名单时：默认值 + 自定义，避免误把默认站点锁在外面
  return Array.from(new Set([...DEFAULT_ORIGINS, ...fromEnv]));
}

export function loadConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  const dbPath = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(ROOT, 'data', 'yanbian.db');
  return {
    root: ROOT,
    isProd,
    host: process.env.HOST || '127.0.0.1',
    port: intEnv('PORT', 3001, { min: 1, max: 65535 }),
    trustProxy: process.env.TRUST_PROXY === 'true' ? true : (process.env.TRUST_PROXY === 'false' || !process.env.TRUST_PROXY ? false : (Number.isInteger(Number(process.env.TRUST_PROXY)) ? Number(process.env.TRUST_PROXY) : false)),
    dbPath,
    allowedOrigins: originsEnv(),
    cookieName: process.env.COOKIE_NAME || 'ybsid',
    cookieSecure: process.env.COOKIE_SECURE === 'true' || (isProd && process.env.COOKIE_SECURE !== 'false'),
    cookieSameSite: (() => {
      const v = String(process.env.COOKIE_SAMESITE || 'Lax').trim().toLowerCase();
      return v === 'none' ? 'None' : v === 'strict' ? 'Strict' : 'Lax';
    })(),
    allowMissingOrigin: process.env.ALLOW_MISSING_ORIGIN === 'true',
    adminToken: process.env.ADMIN_TOKEN || '',
    sessionTtlMs: intEnv('SESSION_TTL_HOURS', 30 * 24, { min: 1, max: 24 * 90 }) * 3600_000,
    stateMaxBytes: 2 * 1024 * 1024,
    revisionKeep: intEnv('REVISION_KEEP', 5, { min: 1, max: 100 }),
    jsonBodyBytes: 2 * 1024 * 1024 + 16 * 1024,
    rateLimits: {
      register: { max: intEnv('RATE_REGISTER_MAX', 5), windowMs: intEnv('RATE_REGISTER_WINDOW_SEC', 3600) * 1000 },
      login: { max: intEnv('RATE_LOGIN_MAX', 10), windowMs: intEnv('RATE_LOGIN_WINDOW_SEC', 600) * 1000 },
      ai: { max: intEnv('RATE_AI_MAX', 20), windowMs: intEnv('RATE_AI_WINDOW_SEC', 3600) * 1000 },
      admin: { max: intEnv('RATE_ADMIN_MAX', 120), windowMs: intEnv('RATE_ADMIN_WINDOW_SEC', 3600) * 1000 }
    },
    ai: {
      apiKey: process.env.DASHSCOPE_API_KEY || '',
      baseUrl: (process.env.DASHSCOPE_BASE_URL || 'https://ws-m6sujyrldqbyf7uv.cn-beijing.maas.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, ''),
      model: process.env.DASHSCOPE_MODEL || 'qwen-plus',
      timeoutMs: intEnv('DASHSCOPE_TIMEOUT_MS', 20000, { min: 1000, max: 120000 })
    },
    logLevel: process.env.LOG_LEVEL || (isProd ? 'warn' : 'info')
  };
}
