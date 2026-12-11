'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const db = require('../backend/db');
const router = require('../backend/routes/communications');

const routeHandler = (routePath, method) => {
  const layer = router.stack.find(item =>
    item.route?.path === routePath && item.route.methods[method]
  );
  return layer.route.stack.at(-1).handle;
};
const stageHandler = routeHandler('/:schoolId/result-publications', 'post');
const releaseHandler = routeHandler('/:schoolId/result-publications/:publicationId/release', 'post');
const notificationsHandler = routeHandler('/:schoolId/result-publications/:publicationId/notifications', 'post');
const directPublishHandler = routeHandler('/:schoolId/publish-class-results', 'post');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; }
  };
}

function schemaResult(sql) {
  if (sql.includes('uq_comm_published_results_once')) {
    return { rows: [{ context_columns: 2, duplicate_guard: true }] };
  }
  if (sql.includes('to_regclass(\'result_publications\')')) {
    return { rows: [{ publications: true, records: true, class_column: true, recipient_columns: 2 }] };
  }
  if (sql.includes("table_name='result_publications'") && sql.includes('override_reason')) {
    return { rows: [{ publication_columns: 3, attempt_columns: 4, attempts_table: true }] };
  }
  if (sql.includes('assessment_id')) {
    return { rows: [{ publications_column: true, records_column: true }] };
  }
  return null;
}

test('result staging requires explicit learner selection and does not create records implicitly', async () => {
  const originalQuery = db.query;
  const calls = [];
  db.query = async (sql, values) => {
    calls.push(sql.replace(/\s+/g, ' ').trim());
    const schema = schemaResult(sql);
    if (schema) return schema;
    if (sql.includes('JOIN terms t')) return { rows: [{ id: 'term-1' }], rowCount: 1 };
    if (sql.includes('SELECT id FROM classes WHERE school_id')) return { rows: [{ id: 'class-1' }], rowCount: 1 };
    throw new Error('Unexpected database query: ' + sql);
  };
  try {
    const res = response();
    await stageHandler({
      params: { schoolId: 'school-1' },
      user: { user_id: 'admin-1' },
      body: { academic_year_id: 'year-1', term_id: 'term-1', class_ids: ['class-1'] }
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.payload.error, /Select between 1 and 500 learners/);
    assert.equal(calls.some(sql => sql.startsWith('INSERT INTO result_publications')), false);
  } finally {
    db.query = originalQuery;
  }
});

test('a staged publication can be explicitly released and the release is audited', async () => {
  const originalQuery = db.query;
  const originalConnect = db.pool.connect;
  db.query = async sql => {
    const schema = schemaResult(sql);
    if (schema) return schema;
    throw new Error('Unexpected database query: ' + sql);
  };
  const statements = [];
  db.pool.connect = async () => ({
    async query(sql) {
      statements.push(sql.replace(/\s+/g, ' ').trim());
      if (sql.startsWith('SELECT id,status FROM result_publications')) {
        return { rows: [{ id: 'publication-1', status: 'STAGED' }] };
      }
      if (sql.startsWith('UPDATE result_publications')) {
        return { rows: [{ id: 'publication-1', status: 'PUBLISHED', released_by: 'admin-1' }] };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {}
  });
  try {
    const res = response();
    await releaseHandler({
      params: { schoolId: 'school-1', publicationId: 'publication-1' },
      user: { user_id: 'admin-1' }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.publication.status, 'PUBLISHED');
    assert.match(res.payload.message, /No SMS was sent/);
    assert.ok(statements.includes('BEGIN'));
    assert.ok(statements.some(sql => sql.includes('RESULT_PUBLICATION_RELEASED')));
    assert.ok(statements.includes('COMMIT'));
  } finally {
    db.query = originalQuery;
    db.pool.connect = originalConnect;
  }
});

test('notifications cannot be sent before explicit release', async () => {
  const originalQuery = db.query;
  const calls = [];
  db.query = async sql => {
    calls.push(sql.replace(/\s+/g, ' ').trim());
    const schema = schemaResult(sql);
    if (schema) return schema;
    if (sql.includes('SELECT * FROM result_publications')) {
      return { rows: [{ id: 'publication-1', status: 'STAGED' }] };
    }
    throw new Error('Unexpected database query: ' + sql);
  };
  try {
    const res = response();
    await notificationsHandler({
      params: { schoolId: 'school-1', publicationId: 'publication-1' },
      user: { user_id: 'admin-1' },
      body: { recipient_selections: [{ record_id: 'record-1', parent_guardian_id: 'guardian-1' }] }
    }, res);
    assert.equal(res.statusCode, 409);
    assert.match(res.payload.error, /Release this staged publication/);
    assert.equal(calls.some(sql => sql.includes('INSERT INTO communication_message_attempts')), false);
  } finally {
    db.query = originalQuery;
  }
});

test('legacy direct result-publish routes stop at the controlled-release guard', async () => {
  const res = response();
  await directPublishHandler({ params: { schoolId: 'school-1' } }, res);
  assert.equal(res.statusCode, 409);
  assert.match(res.payload.error, /stage results.*release them explicitly/i);
});

test('controlled release migration preserves existing published rows and records notification attempts', () => {
  const migration = fs.readFileSync(path.join(__dirname, '../database/tracked/005_controlled_result_release.sql'), 'utf8');
  assert.match(migration, /CHECK \(status IN \('STAGED','PUBLISHED','WITHDRAWN'\)\)/);
  assert.match(migration, /UPDATE result_publications[\s\S]*WHERE status='PUBLISHED'/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS communication_message_attempts/);
  assert.match(migration, /resend_reason text/);
});
