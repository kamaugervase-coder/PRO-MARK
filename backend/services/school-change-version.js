const db = require('../db');

async function bumpSchoolVersion(schoolId) {
  if (!schoolId) return;
  await db.query(
    `INSERT INTO school_change_versions(school_id,version,updated_at)
     VALUES($1,1,now())
     ON CONFLICT(school_id) DO UPDATE
     SET version=school_change_versions.version+1,updated_at=now()`,
    [schoolId]
  );
}

async function getSchoolVersion(schoolId) {
  if (!schoolId) return '0';
  const result = await db.query(
    'SELECT version::text AS version FROM school_change_versions WHERE school_id=$1',
    [schoolId]
  );
  return result.rows[0]?.version || '0';
}

module.exports = { bumpSchoolVersion, getSchoolVersion };
