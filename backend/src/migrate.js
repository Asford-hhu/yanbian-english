import { loadConfig } from './config.js';
import { openDb } from './db.js';

const config = loadConfig();
const db = openDb(config.dbPath);
console.log(`[migrate] schema ready: ${config.dbPath}`);
db.close();
