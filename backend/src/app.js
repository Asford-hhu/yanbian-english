import express from 'express';
import helmet from 'helmet';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createLogger } from './lib/logger.js';
import { corsMiddleware, csrfMiddleware, requireAuth, requireAdmin, notFoundHandler, errorHandler } from './lib/security.js';
import { authRouter } from './routes/auth.js';
import { stateRouter } from './routes/state.js';
import { aiRouter } from './routes/ai.js';
import { adminRouter } from './routes/admin.js';

function clientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 128);
}

export function createApp({
  config = loadConfig(),
  db = openDb(config.dbPath),
  logger = createLogger(config.logLevel),
  fetchImpl = globalThis.fetch
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
  app.use(corsMiddleware(config));
  app.use(express.json({ limit: config.jsonBodyBytes, strict: true }));
  app.use(csrfMiddleware(config));

  const health = (_req, res) => res.json({ ok: true, service: 'yanbian-backend', time: Date.now() });
  app.get('/healthz', health);
  app.get('/api/health', health); // 平台/探针常用别名，行为与 /healthz 完全一致

  const auth = authRouter({ db, config, logger, clientIp });
  app.use('/api/auth', auth);

  const state = stateRouter({ db, config, logger, clientIp });
  app.use('/api/state', requireAuth(db, config), state);

  const ai = aiRouter({ db, config, fetchImpl, clientIp });
  app.use('/api/ai', requireAuth(db, config), ai);

  const admin = adminRouter({ db, config, clientIp });
  app.use('/api/admin', requireAdmin(config), admin);

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return { app, db, config, logger };
}
