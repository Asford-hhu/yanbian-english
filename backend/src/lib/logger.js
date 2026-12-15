const SENSITIVE_KEY = /(pass(word)?|token|secret|api[_-]?key|authorization|cookie|set-cookie)/i;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SK = /sk-[A-Za-z0-9_-]{8,}/g;

export function redact(value) {
  if (typeof value === 'string') {
    return value.replace(BEARER, 'Bearer ***').replace(SK, 'sk-***');
  }
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? '***' : redact(v);
    }
    return out;
  }
  return value;
}

export function createLogger(level = 'info') {
  const rank = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };
  const threshold = rank[level] ?? rank.info;
  const emit = (lvl, msg, meta) => {
    if ((rank[lvl] ?? 20) < threshold) return;
    const line = JSON.stringify({ t: new Date().toISOString(), level: lvl, msg, ...(meta ? { meta: redact(meta) } : {}) });
    (lvl === 'error' || lvl === 'warn' ? console.error : console.log)(line);
  };
  return {
    debug: (msg, meta) => emit('debug', msg, meta),
    info: (msg, meta) => emit('info', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    error: (msg, meta) => emit('error', msg, meta)
  };
}
