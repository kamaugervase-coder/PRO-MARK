'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const db = require('../backend/db');
const router = require('../backend/routes/communications');

const handler = (path, method) => router.stack.find(layer =>
  layer.route?.path === path && layer.route.methods[method]
).route.stack.at(-1).handle;
const createHandler = handler('/:schoolId/parents', 'post');
const linkHandler = handler('/:schoolId/link', 'post');
const unlinkHandler = handler('/:schoolId/learner/:learnerId/parents/:parentId', 'delete');
const rosterHandler = handler('/:schoolId/guardian-roster', 'get');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; }
  };
}

test('guardian registration requires a matchable contact and does not create duplicates', async () => {
  const noContact = response();
  await createHandler({
    params: { schoolId: 'school-1' },
    body: { first_name: 'A', last_name: 'Guardian' }
  }, noContact);
  assert.equal(noContact.statusCode, 400);
  assert.match(noContact.payload.error, /phone, alternate phone or email/);

  const originalConnect = db.pool.connect;
  const calls = [];
  db.pool.connect = async () => ({
    async query(sql) {
      calls.push(sql.replace(/\s+/g, ' ').trim());
      if (sql.includes('SELECT * FROM parent_guardians')) {
        return { rows: [{ id: 'guardian-1', first_name: 'A', last_name: 'Guardian', duplicate: false }] };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {}
  });
  try {
    const res = response();
    await createHandler({
      params: { schoolId: 'school-1' },
      user: { user_id: 'admin-1' },
      body: { first_name: 'A', last_name: 'Guardian', phone: '0712345678' }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.duplicate, true);
    assert.equal(calls.some(sql => sql.startsWith('INSERT INTO parent_guardians')), false);
    assert.ok(calls.includes('COMMIT'));
  } finally {
    db.pool.connect = originalConnect;
  }
});

test('linking a primary guardian clears the learner’s previous primary and audits the link', async () => {
  const originalConnect = db.pool.connect;
  const calls = [];
  db.pool.connect = async () => ({
    async query(sql) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      calls.push(statement);
      if (statement.startsWith('SELECT id FROM learners')) return { rows: [{ id: 'learner-1' }] };
      if (statement.startsWith('SELECT id,COALESCE(is_active')) return { rows: [{ id: 'guardian-2', is_active: true }] };
      if (statement.includes('INSERT INTO learner_guardians')) return { rows: [{ learner_id: 'learner-1' }] };
      return { rows: [], rowCount: 1 };
    },
    release() {}
  });
  try {
    const res = response();
    await linkHandler({
      params: { schoolId: 'school-1' },
      user: { user_id: 'admin-1', role: 'SCHOOL_ADMIN' },
      body: { learner_id: 'learner-1', parent_guardian_id: 'guardian-2', is_primary: true }
    }, res);
    assert.equal(res.statusCode, 201);
    assert.ok(calls.some(sql => sql === 'UPDATE learner_guardians SET is_primary=false WHERE learner_id=$1'));
    assert.ok(calls.some(sql => sql.includes('ON CONFLICT(learner_id,parent_guardian_id)')));
    assert.ok(calls.some(sql => sql.includes('GUARDIAN_LINKED')));
  } finally {
    db.pool.connect = originalConnect;
  }
});

test('unlinking one learner relationship preserves the guardian record and other links', async () => {
  const originalConnect = db.pool.connect;
  const calls = [];
  db.pool.connect = async () => ({
    async query(sql, values) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      calls.push({ statement, values });
      if (statement.startsWith('SELECT id FROM learners')) return { rows: [{ id: 'learner-1' }] };
      if (statement.startsWith('DELETE FROM learner_guardians')) return { rows: [{ is_primary: true }] };
      if (statement.startsWith('SELECT lg.parent_guardian_id')) return { rows: [{ parent_guardian_id: 'guardian-2' }] };
      return { rows: [], rowCount: 1 };
    },
    release() {}
  });
  try {
    const res = response();
    await unlinkHandler({
      params: { schoolId: 'school-1', learnerId: 'learner-1', parentId: 'guardian-1' },
      user: { user_id: 'admin-1', role: 'SCHOOL_ADMIN' }
    }, res);
    assert.equal(res.statusCode, 200);
    const deletion = calls.find(call => call.statement.startsWith('DELETE FROM learner_guardians'));
    assert.deepEqual(deletion.values, ['learner-1', 'guardian-1', 'school-1']);
    assert.match(deletion.statement, /lg\.learner_id=\$1 AND lg\.parent_guardian_id=\$2/);
    assert.ok(calls.some(call => call.statement === 'UPDATE learner_guardians SET is_primary=true WHERE learner_id=$1 AND parent_guardian_id=$2'));
    assert.ok(calls.some(call => call.statement.includes('GUARDIAN_UNLINKED')));
  } finally {
    db.pool.connect = originalConnect;
  }
});

test('guardian roster requires a school-scoped year and class', async () => {
  const originalQuery = db.query;
  const calls = [];
  db.query = async (sql, values) => {
    calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), values });
    if (calls.length === 1) return { rows: [{ '?column?': 1 }] };
    return { rows: [{ learner_id: 'learner-1', guardians: [] }] };
  };
  try {
    const res = response();
    await rosterHandler({
      params: { schoolId: 'school-1' },
      query: { academic_year_id: 'year-1', class_id: 'class-1' },
      user: { role: 'SCHOOL_ADMIN', user_id: 'admin-1' }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls[0].values, ['year-1', 'class-1', 'school-1']);
    assert.deepEqual(calls[1].values, ['school-1', 'year-1', 'class-1']);
  } finally {
    db.query = originalQuery;
  }
});
