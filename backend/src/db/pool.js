import pg from 'pg';
import { config } from '../config/env.js';

// A single shared connection pool for the whole process.
// pg handles checkout/return per query; we never open raw clients
// unless we need a transaction.
export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
});

pool.on('error', (err) => {
  // A pooled client that errors while idle (e.g. DB restarted).
  console.error('[db] idle client error:', err.message);
});

// Thin helper so routes don't import `pool` directly everywhere.
export function query(text, params) {
  return pool.query(text, params);
}
