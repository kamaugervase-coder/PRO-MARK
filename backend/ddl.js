'use strict';

/**
 * Dedicated connection for schema bootstrap / DDL.
 *
 * The application pool (see ./db.js) deliberately caps every statement at
 * 10 seconds so that a stuck request cannot hold a connection forever. That cap
 * is correct for request traffic but wrong for schema work: a single
 * `CREATE INDEX` or a bulk data repair on a production database can take far
 * longer than 10 seconds, and when it is cancelled the whole compatibility
 * chain aborts and the service stays permanently "not ready".
 *
 * This module keeps one serialized connection for schema statements with no
 * client-side query timeout, and it exposes a PostgreSQL advisory lock so that
 * two instances (for example the old and the new instance during a zero
 * downtime deploy) never run the same DDL at the same time.
 */

const { Client } = require('pg');

const rawDatabaseUrl = process.env.DATABASE_URL;
const connectionString = rawDatabaseUrl
  ? rawDatabaseUrl.replace(/([?&])sslmode=[^&]*&?/i, '$1').replace(/[?&]$/, '')
  : rawDatabaseUrl;
const ssl = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;

// Default 0 means "let PostgreSQL finish the statement". Schema work is bounded
// by the advisory-lock wait and by the deployment timeout instead.
const STATEMENT_TIMEOUT_MS = Math.max(0, Number(process.env.DB_STARTUP_STATEMENT_TIMEOUT_MS || 0));
const LOCK_KEY = process.env.DB_STARTUP_LOCK_KEY || 'zelimu_schema_compat';
const LOCK_WAIT_SECONDS = Math.max(0, Number(process.env.DB_STARTUP_LOCK_WAIT_SECONDS || 120));

let client = null;
let connecting = null;
let queue = Promise.resolve();
let lockHeld = false;

function describe(sql) {
  // Never log parameters: schema-compat passes none today, but a future caller
  // might, and startup logs are shipped to third-party log services.
  const text = String(sql).replace(/\s+/g, ' ').trim();
  return text.length > 200 ? `${text.slice(0, 200)}...` : text;
}

function isFatalConnectionError(error) {
  const code = String(error?.code || '');
  return ['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ETIMEDOUT', '08000', '08003', '08006', '57P01', '57P02', '57P03'].includes(code);
}

async function ensureClient() {
  if (client) return client;
  if (!connecting) {
    connecting = (async () => {
      const next = new Client({
        connectionString,
        ssl,
        connectionTimeoutMillis: 15000,
        query_timeout: 0,
        statement_timeout: STATEMENT_TIMEOUT_MS,
      });
      next.on('error', error => {
        console.error('[ZELIMU schema] bootstrap connection dropped:', error.message);
        if (client === next) client = null;
      });
      await next.connect();
      client = next;
      return next;
    })();
    // Prevent an unhandled rejection if several callers race on connect.
    connecting.catch(() => {}).finally(() => { connecting = null; });
  }
  return connecting;
}

async function dropClient() {
  const stale = client;
  client = null;
  lockHeld = false;
  if (!stale) return;
  try {
    await stale.end();
  } catch {}
}

/**
 * Run one schema statement on the serialized bootstrap connection.
 * Statements are chained, so the compatibility chain keeps its exact
 * sequential execution order even under concurrent calls.
 */
function query(text, params) {
  const run = async () => {
    const current = await ensureClient();
    try {
      return await current.query(text, params);
    } catch (error) {
      console.error(`[ZELIMU schema] statement failed (${error.code || error.message}): ${describe(text)}`);
      if (isFatalConnectionError(error)) await dropClient();
      throw error;
    }
  };
  const result = queue.then(run, run);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

/**
 * Serialize schema work across instances. Re-entrant: a nested call inside an
 * already locked section runs immediately.
 */
async function withStartupLock(task) {
  if (lockHeld) return task();
  await acquireLock();
  try {
    return await task();
  } finally {
    await releaseLock();
  }
}

async function acquireLock() {
  const deadline = Date.now() + LOCK_WAIT_SECONDS * 1000;
  for (;;) {
    const result = await query('SELECT pg_try_advisory_lock(hashtext($1)) AS acquired', [LOCK_KEY]);
    if (result.rows[0]?.acquired) {
      lockHeld = true;
      return true;
    }
    if (Date.now() >= deadline) {
      const error = new Error('Another instance is still applying schema steps.');
      error.code = '55P03';
      console.warn('[ZELIMU schema] advisory lock wait timed out.');
      throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

async function releaseLock() {
  if (!lockHeld) return;
  lockHeld = false;
  try {
    await query('SELECT pg_advisory_unlock(hashtext($1))', [LOCK_KEY]);
  } catch {}
}

async function close() {
  await dropClient();
}

module.exports = { query, withStartupLock, close, describe };
