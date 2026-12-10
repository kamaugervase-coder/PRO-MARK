'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const db=require('../backend/db');
const router=require('../backend/routes/people');
const handler=(path,method)=>{
 const route=router.stack.find(layer=>layer.route?.path===path&&layer.route.methods[method]);
 assert.ok(route,'Expected teacher account route');
 return route.route.stack.at(-1).handle;
};
const response=()=>({statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}});
function mockDatabase(){
 const original=db.pool.connect;
 const state={teacher:{id:'teacher-1',user_id:null,first_name:'Jane',last_name:'Doe',is_active:true},user:{id:'user-1',email:'jane@school.ac.ke',is_active:true},link:null,statements:[]};
 db.pool.connect=async()=>({release(){},async query(sql,args=[]){
  state.statements.push(sql);
  if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {rows:[]};
  if(sql.includes('SELECT id,user_id')&&sql.includes('FROM teachers'))return {rows:[{...state.teacher}]};
  if(sql.includes('SELECT id FROM users WHERE LOWER'))return {rows:[]};
  if(sql.includes('INSERT INTO users'))return {rows:[{...state.user,email:args[0]}]};
  if(sql.includes('UPDATE teachers SET email')){state.teacher.user_id=args[2];return {rows:[]};}
  if(sql.includes('INSERT INTO user_school_roles'))return {rows:[]};
  if(sql.includes('SELECT u.id,u.is_active'))return {rows:[state.user]};
  if(sql.includes('SELECT id FROM teachers')||sql.includes('SELECT 1 FROM teachers'))return {rows:state.teacher.user_id?[state.teacher]:[]};
  if(sql.includes("SET status='EXPIRED'"))return {rows:[]};
  if(sql.includes('INSERT INTO teacher_account_link_requests')){
   state.link={id:'request-1',school_id:args[0],teacher_id:args[1],target_user_id:args[2],requested_by:args[3],status:'PENDING',expires_at:new Date(Date.now()+86400000).toISOString()};
   return {rows:[state.link]};
  }
  if(sql.includes('SELECT * FROM teacher_account_link_requests'))return {rows:state.link&&state.link.target_user_id===args[2]?[state.link]:[]};
  if(sql.includes('SELECT id,email,is_active FROM users'))return {rows:[state.user]};
  if(sql.includes('SELECT 1 FROM user_school_roles'))return {rows:[{exists:1}]};
  if(sql.includes('UPDATE teachers SET user_id')){state.teacher.user_id=args[2];state.teacher.email=args[3];return {rows:[]};}
  if(sql.includes("SET status='CONFIRMED'")){state.link.status='CONFIRMED';return {rows:[]};}
  throw Error('Unexpected query: '+sql);
 }});
 return {state,restore(){db.pool.connect=original;}};
}
test('admin can create and link a teacher login with a valid school email',async()=>{
 const mock=mockDatabase();
 try{
  const res=response();
  await handler('/:schoolId/teacher-accounts','post')({params:{schoolId:'school-1'},body:{teacher_id:'teacher-1',email:' Jane@school.ac.ke ',password:'sample-password-123',role:'TEACHER'}},res);
  assert.equal(res.statusCode,201);
  assert.equal(res.data.email,'jane@school.ac.ke');
  assert.equal(mock.state.teacher.user_id,'user-1');
  assert.equal(mock.state.statements.at(-1),'COMMIT');
 }finally{mock.restore();}
});
test('invalid email is rejected before creating or linking any account',async()=>{
 const mock=mockDatabase();
 try{
  for(const email of ['invalid','jane@school','jane doe@school.ac.ke']){
   const res=response();
   await handler('/:schoolId/teacher-accounts','post')({params:{schoolId:'school-1'},body:{teacher_id:'teacher-1',email,password:'sample-password-123'}},res);
   assert.equal(res.statusCode,400);
  }
  assert.equal(mock.state.statements.length,0);
  assert.equal(mock.state.teacher.user_id,null);
 }finally{mock.restore();}
});
test('admin links an existing login only after that account holder confirms',async()=>{
 const mock=mockDatabase();
 try{
  const admin=response();
  await handler('/:schoolId/teacher-accounts/link-existing','post')({params:{schoolId:'school-1'},user:{user_id:'admin-1'},body:{teacher_id:'teacher-1',email:'Jane@school.ac.ke'}},admin);
  assert.equal(admin.statusCode,201);
  assert.equal(mock.state.teacher.user_id,null);
  const wrong=response();
  await handler('/:schoolId/teacher-accounts/link-requests/:requestId/confirm','post')({params:{schoolId:'school-1',requestId:admin.data.request_id},user:{user_id:'another-user'}},wrong);
  assert.equal(wrong.statusCode,404);
  assert.equal(mock.state.teacher.user_id,null);
  const teacher=response();
  await handler('/:schoolId/teacher-accounts/link-requests/:requestId/confirm','post')({params:{schoolId:'school-1',requestId:admin.data.request_id},user:{user_id:'user-1'}},teacher);
  assert.equal(teacher.statusCode,200);
  assert.equal(mock.state.teacher.user_id,'user-1');
  assert.equal(mock.state.teacher.email,'jane@school.ac.ke');
  assert.equal(mock.state.link.status,'CONFIRMED');
 }finally{mock.restore();}
});
