const express = require('express');
const { authenticate, schoolBoundary } = require('../middleware/auth');
const { getSchoolVersion } = require('../services/school-change-version');

const router = express.Router();

router.get('/:schoolId/version', authenticate, schoolBoundary, async (req, res) => {
  res.json({ version: await getSchoolVersion(req.params.schoolId) });
});

module.exports = router;
