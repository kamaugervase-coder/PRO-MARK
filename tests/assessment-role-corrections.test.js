const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const merit=require('../backend/routes/merit');

test('merit converts combined marks to a percentage of combined maximum marks',()=>{
 assert.equal(merit.calculateMeritPercentage([
  {mark:45,max_mark:50},
  {mark:50,max_mark:100},
  {mark:45,max_mark:50}
 ]),70);
});

test('merit ignores invalid maximum marks and returns null when none are usable',()=>{
 assert.equal(merit.calculateMeritPercentage([
  {mark:10,max_mark:0},
  {mark:20,max_mark:NaN}
 ]),null);
});

test('teacher mark-entry choices exclude assessments disabled by administrators',()=>{
 const dashboard=fs.readFileSync(path.join(__dirname,'../public/js/dashboard/02-dashboard.js'),'utf8');
 assert.match(dashboard,/const active=String\(x\.status\|\|'OPEN'\)\.toUpperCase\(\)==='OPEN'/);
});

test('assessment metadata is scoped to mark-entry permissions and assigned subjects',()=>{
 const route=fs.readFileSync(path.join(__dirname,'../backend/routes/assessments.js'),'utf8');
 assert.match(route,/await requireMarkEntryAccess\(req,sid\)/);
 assert.match(route,/AND EXISTS\(\s*SELECT 1 FROM teacher_subject_assignments tsa/);
 assert.match(route,/a\.subject_id IS NULL OR a\.subject_id=tsa\.subject_id/);
});

test('merit PDF filename includes the selected assessment and class',()=>{
 const route=fs.readFileSync(path.join(__dirname,'../backend/routes/merit.js'),'utf8');
 assert.match(route,/merit-\$\{filePart\(assessmentLabel\)/);
 assert.match(route,/filePart\(`\$\{meta\.class_name/);
});
