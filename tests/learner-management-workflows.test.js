'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const db=require('../backend/db');
const router=require('../backend/routes/people');

const routeHandler=(routePath,method)=>{
 const route=router.stack.find(layer=>layer.route?.path===routePath&&layer.route.methods[method]);
 assert.ok(route,`Expected ${method.toUpperCase()} ${routePath}`);
 return route.route.stack.at(-1).handle;
};
const response=()=>({statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}});

test('removing a learner requires a reason and academic year before beginning a transaction',async()=>{
 const previous=db.pool.connect;
 let statements=[];
 db.pool.connect=async()=>({release(){},async query(sql){statements.push(sql);return {rows:[]};}});
 try{
  const res=response();
  await routeHandler('/:schoolId/learners/:learnerId/remove-from-class','post')({
   params:{schoolId:'school-1',learnerId:'learner-1'},body:{academic_year_id:'year-1'},user:{role:'ADMIN',user_id:'admin-1'}
  },res);
  assert.equal(res.statusCode,400);
  assert.match(res.data.error,/reason is required/i);
  assert.deepEqual(statements,[]);
 }finally{db.pool.connect=previous;}
});

test('learner removal ends enrollment, records movement and audit, and preserves learner data',async()=>{
 const previousPool=db.pool.connect,previousQuery=db.query,statements=[];
 db.query=async(sql,args=[])=>({rows:[{id:args[0]}]});
 db.pool.connect=async()=>({release(){},async query(sql,args=[]){
  statements.push({sql,args});
  if(sql.includes('SELECT id,class_id FROM learners'))return {rows:[{id:'learner-1',class_id:'class-1'}]};
  if(sql.includes('SELECT * FROM learner_enrollments'))return {rows:[{id:'enrollment-1',class_id:'class-1',status:'ACTIVE'}]};
  return {rows:[],rowCount:1};
 }});
 try{
  const res=response();
  await routeHandler('/:schoolId/learners/:learnerId/remove-from-class','post')({
   params:{schoolId:'school-1',learnerId:'learner-1'},
   body:{academic_year_id:'year-1',reason:'Family transfer'},
   user:{role:'ADMIN',user_id:'admin-1'}
  },res);
  assert.equal(res.statusCode,200);
  assert.equal(res.data.status,'TRANSFERRED_OUT');
  assert.ok(statements.some(x=>x.sql.includes("SET status='TRANSFERRED_OUT'")));
  assert.ok(statements.some(x=>x.sql.includes('INSERT INTO learner_movement_events')&&x.args.includes('Family transfer')));
  assert.ok(statements.some(x=>x.sql.includes('LEARNER_REMOVED_FROM_CLASS')));
  assert.ok(!statements.some(x=>/DELETE\s+FROM\s+learners/i.test(x.sql)));
  assert.equal(statements.at(-1).sql,'COMMIT');
 }finally{db.pool.connect=previousPool;db.query=previousQuery;}
});

test('partial learner edits update only submitted fields and do not rewrite enrollment',async()=>{
 const previous=db.pool.connect,statements=[];
 db.pool.connect=async()=>({release(){},async query(sql,args=[]){
  statements.push({sql,args});
  if(sql.includes('SELECT l.* FROM learners'))return {rows:[{id:'learner-1',school_id:'school-1',first_name:'Ari',middle_name:'M',last_name:'K',admission_no:'A1',class_id:'class-1'}]};
  if(sql.startsWith('UPDATE learners SET first_name='))return {rows:[{id:'learner-1',first_name:'Aria',last_name:'K'}]};
  return {rows:[],rowCount:1};
 }});
 try{
  const res=response();
  await routeHandler('/:schoolId/learners/:learnerId','patch')({
   params:{schoolId:'school-1',learnerId:'learner-1'},body:{first_name:'Aria'},user:{role:'ADMIN',user_id:'admin-1'}
  },res);
  assert.equal(res.statusCode,200);
  const update=statements.find(x=>x.sql.startsWith('UPDATE learners SET'));
  assert.ok(update);
  assert.match(update.sql,/first_name=\$3/);
  assert.doesNotMatch(update.sql,/admission_no|class_id|last_name/);
  assert.ok(!statements.some(x=>x.sql.includes('learner_enrollments')));
  assert.ok(statements.some(x=>x.sql.includes('LEARNER_PROFILE_UPDATED')));
 }finally{db.pool.connect=previous;}
});

test('learner directory renders separate non-nested actions and keeps unassigned learners discoverable',()=>{
 const dashboard=fs.readFileSync(path.join(__dirname,'..','public','js','dashboard','02-dashboard.js'),'utf8');
 assert.match(dashboard,/value="__unassigned__">Unassigned \/ removed from class/);
 assert.match(dashboard,/data-action="view"/);
 assert.match(dashboard,/data-action="edit"/);
 assert.match(dashboard,/data-action="remove"/);
 assert.match(dashboard,/addEventListener\('click',event=>\{[\s\S]{0,400}\.learner-action/);
});

test('Class Lists add action opens learner enrollment and keeps the selected class',()=>{
 const dashboard=fs.readFileSync(path.join(__dirname,'..','public','js','dashboard','02-dashboard.js'),'utf8');
 assert.match(dashboard,/zelimuOpenPeopleMode\('learner-entry',true\)/);
 assert.match(dashboard,/lForm\.style\.display=admission\|\|learnerEntry\?'':'none'/);
 assert.match(dashboard,/\$\('learnerClass'\)\)\$\('learnerClass'\)\.value=c\.id/);
 assert.match(dashboard,/classTeacherAddBox[\s\S]{0,160}box\.style\.display='block'/);
});

test('Admissions navigation restores the shared learner form and successful enrollment keeps Admissions open',()=>{
 const dashboard=fs.readFileSync(path.join(__dirname,'..','public','js','dashboard','02-dashboard.js'),'utf8');
 assert.match(dashboard,/target!=='zelimuAdmissionsWorkspaceV2'\)restoreLearnerFormToPeople\(\)/);
 assert.match(dashboard,/marker\.parentNode\.insertBefore\(form,marker\.nextSibling\)/);
 assert.match(dashboard,/if\(admissionWorkspace\)\{[\s\S]{0,240}showSection\('zelimuAdmissionsWorkspaceV2',true\)/);
});
