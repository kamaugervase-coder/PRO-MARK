const test = require('node:test');
const assert = require('node:assert/strict');
const dbPath = require.resolve('../backend/db');
const originalDb = require.cache[dbPath];
const versions = new Map();
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    query: async (sql, params) => {
      const schoolId = params[0];
      if (sql.startsWith('INSERT INTO school_change_versions')) {
        versions.set(schoolId, (versions.get(schoolId) || 0) + 1);
        return { rows: [] };
      }
      return { rows: versions.has(schoolId) ? [{ version: String(versions.get(schoolId)) }] : [] };
    }
  }
};
delete require.cache[require.resolve('../backend/services/school-change-version')];
const { bumpSchoolVersion, getSchoolVersion } = require('../backend/services/school-change-version');

test('school change versions advance independently and ignore missing school ids', async t => {
  t.after(() => {
    if (originalDb) require.cache[dbPath] = originalDb;
    else delete require.cache[dbPath];
    delete require.cache[require.resolve('../backend/services/school-change-version')];
  });
  const schoolA = 'school-a';
  const schoolB = 'school-b';
  const initialA = await getSchoolVersion(schoolA);
  const initialB = await getSchoolVersion(schoolB);

  await bumpSchoolVersion();
  await bumpSchoolVersion(schoolA);
  await bumpSchoolVersion(schoolA);

  assert.equal(await getSchoolVersion(schoolA), '2');
  assert.notEqual(await getSchoolVersion(schoolA), initialA);
  assert.equal(await getSchoolVersion(schoolB), initialB);
});
