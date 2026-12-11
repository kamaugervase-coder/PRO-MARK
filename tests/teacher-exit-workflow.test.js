'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const db=require('../backend/db');
const router=require('../backend/routes/people');

const handler=()=>{
 const route=router.stack.find(layer=>layer.route?.path==='/:schoolId/staff-management/teacher/:teacherId/exit'&&layer.route.methods.post);
 assert.ok(route);
 return route.route.stack.at(-1).handle;
};
const response=()=>({statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}});
const today=()=>new Date().toISOString().slice(0,10);

test('teacher transfer requires destination, effective date, reason and administrator confirmation',async()=>{
 const previous=db.pool.connect;
 db.pool.connect=async()=>({release(){},async query(){throw Error('No transaction should begin for invalid input.');}});
 try{
  const res=response();
  await handler()({params:{schoolId:'school-1',teacherId:'teacher-1'},body:{
   action:'TRANSFER_OUT',effective_date:today(),reason:'Transfer',confirmed:true
  },user:{role:'ADMIN',user_id:'admin-1'}},res);
  assert.equal(res.statusCode,400);
  assert.match(res.data.error,/destination school/i);
 }finally{db.pool.connect=previous;}
});

test('teacher exit removes only this school role, clears future timetable and preserves user history',async()=>{
 const previous=db.pool.connect,statements=[];
 db.pool.connect=async()=>({release(){},async query(sql,args=[]){
  statements.push({sql,args});
  if(sql.includes('SELECT id,user_id,first_name,last_name,is_active FROM teachers'))
   return {rows:[{id:'teacher-1',user_id:'user-1',first_name:'Tess',last_name:'Teacher',is_active:true}]};
  if(sql.startsWith('UPDATE teacher_subject_assignments'))return {rows:[],rowCount:2};
  if(sql.startsWith('UPDATE class_teacher_assignments'))return {rows:[],rowCount:1};
  if(sql.startsWith('UPDATE timetable_entries'))return {rows:[],rowCount:3};
  if(sql.startsWith('DELETE FROM user_school_roles'))return {rows:[],rowCount:1};
  return {rows:[],rowCount:1};
 }});
 try{
  const res=response();
  await handler()({params:{schoolId:'school-1',teacherId:'teacher-1'},body:{
   action:'TRANSFER_OUT',effective_date:today(),destination_note:'Another school',
   reason:'Teacher transfer approved',confirmed:true
  },user:{role:'ADMIN',user_id:'admin-1'}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.data.timetable_entries_cleared,3);
  assert.ok(statements.some(x=>x.sql.startsWith('UPDATE timetable_entries')&&x.sql.includes('teacher_id=NULL')));
  const roleRemoval=statements.find(x=>x.sql.startsWith('DELETE FROM user_school_roles'));
  assert.deepEqual(roleRemoval.args,['school-1','user-1']);
  assert.ok(!statements.some(x=>/UPDATE\s+users\s+SET\s+is_active/i.test(x.sql)));
  assert.ok(statements.some(x=>x.sql.includes("INSERT INTO audit_log")&&x.sql.includes('STAFF_EXIT')));
  assert.equal(statements.at(-1).sql,'COMMIT');
 }finally{db.pool.connect=previous;}
});

test('staff management exposes an authorized transfer/exit action and explicit status',()=>{
 const dashboard=fs.readFileSync(path.join(__dirname,'..','public','js','dashboard','02-dashboard.js'),'utf8');
 assert.match(dashboard,/zelimu-staff-exit-v2/);
 assert.match(dashboard,/x\.is_active\?'Active':'Inactive'/);
 assert.match(dashboard,/destination\.required=action\.value==='TRANSFER_OUT'/);
});
