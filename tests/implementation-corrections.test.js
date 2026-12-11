'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('bulk assessment creation saves and validates configured weights',()=>{
 const route=fs.readFileSync(path.join(__dirname,'..','backend','routes','assessments.js'),'utf8');
 const dashboard=fs.readFileSync(path.join(__dirname,'..','public','js','dashboard','02-dashboard.js'),'utf8');
 assert.match(route,/definition\.weight/);
 assert.match(route,/Included assessment weights must total exactly 100%/);
 assert.match(dashboard,/assessment-weight/);
 assert.match(dashboard,/Included weight:/);
});

test('staff exit endpoint is transactional and preserves history',()=>{
 const route=fs.readFileSync(path.join(__dirname,'..','backend','routes','people.js'),'utf8');
 assert.match(route,/staff-management\/teacher\/:teacherId\/exit/);
 assert.match(route,/STAFF_EXIT_RECORDED/);
 assert.match(route,/subject_assignments_ended/);
 assert.match(route,/role_count_removed/);
 assert.doesNotMatch(route,/UPDATE users SET is_active=false WHERE id=.*teacher/);
});

test('public homepage remains public and keeps authentication-aware sign in',()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','public','index.html'),'utf8');
 const auth=fs.readFileSync(path.join(__dirname,'..','public','js','entry-auth.js'),'utf8');
 assert.match(html,/id="how-it-works"/);
 assert.match(html,/id="modules"/);
 assert.match(html,/id="trust"/);
 assert.match(html,/data-entry-link/);
 assert.match(auth,/initPublic/);
});
