import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { cleanupRateLimits } from './lib/rateLimit.js';

const config = loadConfig();
const { app, db, logger } = createApp({ config });

const server = app.listen(config.port, config.host, () => {
  logger.info('server listening', { host: config.host, port: config.port, dbPath: config.dbPath });
});

const cleanup = setInterval(() => {
  try { cleanupRateLimits(db); } catch (err) { logger.warn('rate cleanup failed', { msg: String(err && err.message) }); }
}, 3600_000);
cleanup.unref();

function shutdown() {
  clearInterval(cleanup);
  server.close(() => {
    db.close();
    logger.info('server stopped');
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
