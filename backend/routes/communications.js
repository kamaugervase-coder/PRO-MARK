const express=require('express'),db=require('../db');
const ExcelJS=require('exceljs');
const {buildTermReport}=require('../services/report-engine');
const {authenticate,roles,schoolBoundary}=require('../middleware/auth');
const router=express.Router();
const analyticsResponseCache=new Map();
router.use(authenticate);
for(const [path,allowedRoles] of [
 ['/:schoolId/publish-class-results',['SCHOOL_ADMIN','ADMIN','CLASS_TEACHER']],
 ['/:schoolId/publish-school-results',['SCHOOL_ADMIN','ADMIN']],
 ['/:schoolId/publish-grade-results',['SCHOOL_ADMIN','ADMIN']],
 ['/:schoolId/results-ready',['SCHOOL_ADMIN','ADMIN']]
]){
 router.post(path,schoolBoundary,roles(...allowedRoles),(_req,res)=>res.status(409).json({
  error:'Direct result publishing is disabled. Stage results in the Results Publishing Centre, review them, then release them explicitly.'
 }));
}
function buildPublicationSummary(rows){
 return rows.reduce((summary,row)=>({
  publications:summary.publications+1,
  staged_publications:summary.staged_publications+(row.status==='STAGED'?1:0),
  released_publications:summary.released_publications+(row.status==='PUBLISHED'?1:0),
  learners:summary.learners+Number(row.published_learners||0),
  sms_sent:summary.sms_sent+Number(row.sms_sent||0),
  sms_queued:summary.sms_queued+Number(row.sms_queued||0),
  sms_sending:summary.sms_sending+Number(row.sms_sending||0),
  sms_failed:summary.sms_failed+Number(row.sms_failed||0),
  sms_skipped:summary.sms_skipped+Number(row.sms_skipped||0)
 }),{publications:0,staged_publications:0,released_publications:0,learners:0,sms_sent:0,sms_queued:0,sms_sending:0,sms_failed:0,sms_skipped:0});
}
async function classTeacherHasAssignment(schoolId,userId,classId,yearId){
 return (await db.query(`SELECT 1 FROM class_teacher_assignments cta
  JOIN teachers th ON th.id=cta.teacher_id AND th.school_id=cta.school_id
  WHERE cta.school_id=$1 AND cta.class_id=$2 AND cta.academic_year_id=$3
    AND th.user_id=$4 AND COALESCE(th.is_active,true)=true LIMIT 1`,
 [schoolId,classId,yearId,userId])).rowCount>0;
}
router.post('/:schoolId/analytics-export.xlsx',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER','TEACHER'),async(req,res)=>{
 try{
  const {title,headers,rows}=req.body||{};
  if(!Array.isArray(headers)||headers.length<1||headers.length>50||!Array.isArray(rows)||rows.length>10000||rows.some(row=>!Array.isArray(row)||row.length!==headers.length)){
   return res.status(400).json({error:'Export data must contain 1-50 columns and no more than 10,000 consistently sized rows.'});
  }
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet(String(title||'Academic analysis').replace(/[\\/*?:\[\]]/g,' ').slice(0,31)||'Academic analysis');
  sheet.columns=headers.map((header,index)=>({key:`column${index}`,header:String(header??'').slice(0,200),width:18}));
  sheet.getRow(1).font={bold:true};
  for(const row of rows)sheet.addRow(row.map(value=>{
   if(value==null)return '';
   if(typeof value==='number')return Number.isFinite(value)?value:'';
   if(typeof value==='boolean')return value;
   if(typeof value==='string')return value.length>32000?value.slice(0,32000):value;
   return String(value).slice(0,32000);
  }));
  sheet.views=[{state:'frozen',ySplit:1}];
  sheet.columns.forEach(column=>{column.width=Math.min(40,Math.max(12,...sheet.getColumn(column.number).values.slice(1,21).map(value=>String(value??'').length+2)));});
  const file=await workbook.xlsx.writeBuffer();
  res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition','attachment; filename="zelimu-academic-analysis.xlsx"');
  res.setHeader('Content-Length',String(file.length));
  res.end(file);
 }catch(e){console.error('Unable to generate academic analytics workbook:',e);res.status(500).json({error:'Unable to generate the Excel export.'});}
});
function normalizedPhone(phone){
 return String(phone||'').replace(/[\s()+-]/g,'');
}
function normalizePublicationRecipientPhone(phone){
 const input=String(phone||'').trim();
 let digits=normalizedPhone(input);
 if(/^0[17]\d{8}$/.test(digits))digits='254'+digits.slice(1);
 else if(/^[17]\d{8}$/.test(digits))digits='254'+digits;
 if(!/^[1-9]\d{7,14}$/.test(digits))return null;
 return '+'+digits;
}
function topmediaPhone(phone){
 const digits=normalizedPhone(phone);
 const international=digits.startsWith('0')?'254'+digits.slice(1):digits;
 return '+'+international;
}
function infobipTrialConfiguration(){
 const trialMode=String(process.env.SMS_INFOBIP_TRIAL_MODE||'').toLowerCase()==='true';
 const recipients=[...new Set(String(process.env.SMS_INFOBIP_TRIAL_RECIPIENTS||'')
  .split(',').map(normalizedPhone).filter(Boolean))];
 return {trialMode,recipients};
}
function smsDeliveryConfiguration(){
 const provider=String(process.env.SMS_PROVIDER||'').toUpperCase();
 const infobipBaseUrl=String(process.env.SMS_INFOBIP_BASE_URL||'').trim();
 const infobipApiKey=process.env.SMS_INFOBIP_API_KEY;
 if(provider==='INFOBIP'&&infobipBaseUrl&&infobipApiKey){
  const trial=infobipTrialConfiguration();
  try{
   if(new URL(infobipBaseUrl).protocol==='https:'&&(!trial.trialMode||trial.recipients.length))
    return {configured:true,provider:'INFOBIP',trial_mode:trial.trialMode,trial_recipient_count:trial.recipients.length};
  }catch{}
  return {configured:false,provider:'INFOBIP',trial_mode:trial.trialMode,trial_recipient_count:trial.recipients.length};
 }
 const topmediaApiKey=process.env.SMS_TOPMEDIA_API_KEY||process.env.TOPMEDIA_API_KEY;
 if(provider==='TOPMEDIA'&&topmediaApiKey)
  return {configured:true,provider:'TOPMEDIA'};
 const username=process.env.SMS_AFRICASTALKING_USERNAME||process.env.SMS_AFRICA_TALKING_USERNAME;
 const apiKey=process.env.SMS_AFRICA_TALKING_API_KEY||process.env.SMS_AFRICASTALKING_API_KEY;
 if(provider==='AFRICASTALKING'&&username&&apiKey)
  return {configured:true,provider:'AFRICASTALKING'};
 if(process.env.SMS_WEBHOOK_URL)return {configured:true,provider:'WEBHOOK'};
 return {configured:false,provider:null};
}
async function ensureAssessmentPublishSchema(){
 const result=await db.query(`
  SELECT
   EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=ANY(current_schemas(false)) AND table_name='result_publications' AND column_name='assessment_id') publications_column,
   EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=ANY(current_schemas(false)) AND table_name='result_publication_records' AND column_name='assessment_id') records_column
 `);
 if(!result.rows[0]?.publications_column||!result.rows[0]?.records_column)
  throw Object.assign(new Error('Apply database migration 036_publish_per_assessment.sql before publishing per assessment.'),{status:503});
}
async function assessmentResultSnapshot(sid,learnerId,yearId,termId,assessmentId,assessmentIds=[assessmentId]){
 const meta=(await db.query(`
  SELECT a.id assessment_id,a.name assessment_name,
    CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,l.admission_no,sc.name school_name
  FROM assessments a JOIN learners l ON l.id=$2 AND l.school_id=$1 JOIN schools sc ON sc.id=$1
  WHERE a.id=$5 AND a.school_id=$1 AND a.academic_year_id=$3 AND a.term_id=$4
 `,[sid,learnerId,yearId,termId,assessmentId])).rows[0];
 if(!meta)return null;
 const marks=(await db.query(`
  SELECT s.id subject_id,s.name subject_name,m.mark,a.max_mark
  FROM marks m JOIN subjects s ON s.id=m.subject_id JOIN assessments a ON a.id=m.assessment_id
  WHERE m.school_id=$1 AND m.learner_id=$2 AND m.academic_year_id=$3 AND m.term_id=$4 AND m.assessment_id=ANY($5::uuid[]) AND m.mark IS NOT NULL
  ORDER BY s.name
 `,[sid,learnerId,yearId,termId,assessmentIds])).rows;
 if(!marks.length)return null;
 const subjects=marks.map(x=>({subject_id:x.subject_id,subject_name:x.subject_name,mark:Number(x.mark),max_mark:Number(x.max_mark||100),percent:Number(x.max_mark)>0?Number((Number(x.mark)/Number(x.max_mark)*100).toFixed(2)):null}));
 const scored=subjects.filter(x=>x.percent!==null);
 return {assessment_id:meta.assessment_id,assessment_name:meta.assessment_name,school_name:meta.school_name,learner_name:meta.learner_name,admission_no:meta.admission_no,term_id:termId,subjects,overall_average:scored.length?Number((scored.reduce((sum,x)=>sum+x.percent,0)/scored.length).toFixed(2)):null,overall_grade:null};
}
async function deliverSms({phone,message,school_id,learner_id}){
  const provider=String(process.env.SMS_PROVIDER||'').toUpperCase();
  if(provider==='TOPMEDIA'){
   const apiKey=process.env.SMS_TOPMEDIA_API_KEY||process.env.TOPMEDIA_API_KEY;
   if(!apiKey)throw new Error('TopMediaSMS is not configured. Set SMS_TOPMEDIA_API_KEY on the server.');
   const base=String(process.env.SMS_TOPMEDIA_BASE_URL||'https://api.topmediasms.com/v1').trim().replace(/\/+$/, '');
   const payload={to:[topmediaPhone(phone)],message:String(message)};
   const sender=String(process.env.SMS_TOPMEDIA_SENDER_ID||'').trim();
   if(sender)payload.sender_id=sender;
   const response=await fetch(base+'/api-send-sms',{method:'POST',
     headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+apiKey},
     body:JSON.stringify(payload)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data?.success===false)throw new Error(data?.message||data?.error||('TopMediaSMS returned '+response.status));
   return {status:'SENT',provider:'TOPMEDIA',providerMessageId:data?.message_id||null,response:data};
  }
  if(provider==='INFOBIP'){
    const baseUrl=String(process.env.SMS_INFOBIP_BASE_URL||'').trim().replace(/\/+$/,'');
    const apiKey=process.env.SMS_INFOBIP_API_KEY;
    if(!baseUrl||!apiKey)throw new Error('Infobip is not configured. Set SMS_INFOBIP_BASE_URL and SMS_INFOBIP_API_KEY on the server.');
    const trial=infobipTrialConfiguration();
    if(trial.trialMode&&!trial.recipients.includes(normalizedPhone(phone)))
      throw new Error('Not sent: recipient is not in the configured Infobip trial verified-number list.');
    let endpoint;
    try{
      endpoint=new URL(`${baseUrl}/sms/3/messages`);
      if(endpoint.protocol!=='https:')throw new Error('The Infobip base URL must use HTTPS.');
    }catch(e){throw new Error(`Invalid Infobip base URL: ${e.message}`);}
    const smsMessage={
      destinations:[{to:normalizedPhone(phone)}],
      content:{text:String(message)}
    };
    const sender=String(process.env.SMS_INFOBIP_SENDER||'').trim();
    if(sender)smsMessage.sender=sender;
    const response=await fetch(endpoint,{method:'POST',
      headers:{Accept:'application/json','Content-Type':'application/json',Authorization:`App ${apiKey}`},
      body:JSON.stringify({messages:[smsMessage]})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
      const description=data?.description||data?.requestError?.serviceException?.text||`Infobip returned ${response.status}`;
      throw new Error(description);
    }
    const messageResult=data?.messages?.[0];
    if(!messageResult)throw new Error('Infobip accepted no message; check the account response in Infobip.');
    const statusName=String(messageResult.status?.name||'').toUpperCase();
    const groupName=String(messageResult.status?.groupName||'').toUpperCase();
    if(groupName==='REJECTED'||statusName.includes('REJECT'))
      throw new Error(messageResult.status?.description||messageResult.status?.name||'Infobip rejected the message.');
    return {
      status:groupName==='PENDING'?'QUEUED':'SENT',
      provider:'INFOBIP',
      providerMessageId:messageResult.messageId||null,
      response:data
    };
  }
  const username=process.env.SMS_AFRICASTALKING_USERNAME||process.env.SMS_AFRICA_TALKING_USERNAME;
  const apiKey=process.env.SMS_AFRICA_TALKING_API_KEY||process.env.SMS_AFRICASTALKING_API_KEY;
  const environment=process.env.SMS_AFRICASTALKING_ENV||process.env.SMS_AFRICA_TALKING_ENV||'live';
  const senderId=process.env.SMS_AFRICASTALKING_SENDER_ID||process.env.SMS_AFRICA_TALKING_SENDER_ID;
  if(provider==='AFRICASTALKING' && username && apiKey){
    const base=String(environment).toLowerCase()==='sandbox'?'https://api.sandbox.africastalking.com':'https://api.africastalking.com';
    const form=new URLSearchParams({username,to:String(phone),message:String(message)});
    if(senderId)form.set('from',senderId);
    const rr=await fetch(`${base}/version1/messaging`,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded',apiKey},body:form});
    const data=await rr.json().catch(()=>({}));
    if(!rr.ok)throw new Error(`Africa's Talking returned ${rr.status}`);
    const recipient=data?.SMSMessageData?.Recipients?.[0];
    if(recipient && recipient.status && !/success|sent|queued/i.test(String(recipient.status)))throw new Error(String(recipient.status));
    return {status:'SENT',provider:'AFRICASTALKING',response:data};
  }
  if(process.env.SMS_WEBHOOK_URL){
    const rr=await fetch(process.env.SMS_WEBHOOK_URL,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,message,school_id,learner_id})});
    if(!rr.ok)throw new Error(`SMS webhook returned ${rr.status}`);
    return {status:'SENT',provider:'WEBHOOK'};
  }
  return {status:'QUEUED',provider:provider||'UNCONFIGURED'};
}

router.get('/:schoolId/guardian-roster',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,yearId=String(req.query.academic_year_id||''),classId=String(req.query.class_id||'');
  if(!yearId||!classId)return res.status(400).json({error:'Academic year and class are required.'});
  const context=(await db.query(`SELECT 1 FROM academic_years ay
    JOIN classes c ON c.school_id=ay.school_id
    WHERE ay.id=$1 AND c.id=$2 AND ay.school_id=$3`,[yearId,classId,sid])).rows[0];
  if(!context)return res.status(404).json({error:'Academic year or class was not found in this school.'});
  if(req.user.role==='CLASS_TEACHER'){
   const assigned=(await db.query(`SELECT 1 FROM class_teacher_assignments a
    JOIN teachers t ON t.id=a.teacher_id AND t.school_id=a.school_id
    WHERE a.school_id=$1 AND a.class_id=$2 AND a.academic_year_id=$3 AND t.user_id=$4
      AND COALESCE(a.is_active,true)=true AND COALESCE(t.is_active,true)=true LIMIT 1`,
    [sid,classId,yearId,req.user.user_id])).rows[0];
   if(!assigned)return res.status(403).json({error:'You can only manage guardians for your assigned class.'});
  }
  const q=await db.query(`SELECT l.id learner_id,l.admission_no,l.first_name,l.middle_name,l.last_name,
    l.parent_phone,e.academic_year_id,e.class_id,c.name class_name,c.stream,
    COUNT(DISTINCT pg.id)::int guardian_count,
    COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
      'id',pg.id,'first_name',pg.first_name,'last_name',pg.last_name,'relationship',pg.relationship,
      'phone',pg.phone,'alt_phone',pg.alt_phone,'email',pg.email,
      'communication_consent',pg.communication_consent,'sms_enabled',pg.sms_enabled,
      'is_active',pg.is_active,'is_primary',lg.is_primary
    )) FILTER(WHERE pg.id IS NOT NULL),'[]'::jsonb) guardians
    FROM learner_enrollments e
    JOIN learners l ON l.id=e.learner_id AND l.school_id=e.school_id
    JOIN classes c ON c.id=e.class_id AND c.school_id=e.school_id
    LEFT JOIN learner_guardians lg ON lg.learner_id=l.id
    LEFT JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=e.school_id
    WHERE e.school_id=$1 AND e.academic_year_id=$2 AND e.class_id=$3
      AND COALESCE(e.status,'ACTIVE')='ACTIVE' AND COALESCE(l.is_active,true)=true
    GROUP BY l.id,e.academic_year_id,e.class_id,c.id
    ORDER BY l.last_name,l.first_name,l.id`,[sid,yearId,classId]);
  res.json(q.rows);
 }catch(e){
  console.error('Guardian class roster failed:',e);
  res.status(e.status||400).json({error:e.code==='42703'?'Apply the additive guardian contact migration before loading this roster.':e.message});
 }
});
router.get('/:schoolId/parents',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER'),async(req,res)=>{try{
 const classScope=req.user.role==='CLASS_TEACHER'?`AND EXISTS(
  SELECT 1 FROM learner_guardians lgs JOIN learner_enrollments le ON le.learner_id=lgs.learner_id AND le.school_id=pg.school_id
  JOIN class_teacher_assignments cta ON cta.school_id=le.school_id AND cta.class_id=le.class_id AND cta.academic_year_id=le.academic_year_id
  JOIN teachers th ON th.id=cta.teacher_id AND th.school_id=cta.school_id
  WHERE lgs.parent_guardian_id=pg.id AND th.user_id=$2 AND COALESCE(th.is_active,true)=true
 )`:'';
 const params=req.user.role==='CLASS_TEACHER'?[req.params.schoolId,req.user.user_id]:[req.params.schoolId];
 const q=await db.query(`SELECT pg.*,count(lg.learner_id)::int learner_count FROM parent_guardians pg LEFT JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id WHERE pg.school_id=$1 AND COALESCE(pg.is_active,true)=true ${classScope} GROUP BY pg.id ORDER BY pg.last_name,pg.first_name`,params);res.json(q.rows)
 }catch(e){res.status(500).json({error:'Unable to load parents'})}});
router.post('/:schoolId/parents',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'),async(req,res)=>{
 const b=req.body||{},sid=req.params.schoolId;
 const first=String(b.first_name||'').trim(),last=String(b.last_name||'').trim();
 const phone=String(b.phone||'').trim(),altPhone=String(b.alt_phone||'').trim();
 const email=String(b.email||'').trim();
 if(!first||!last)return res.status(400).json({error:'Parent/guardian first and last names are required.'});
 for(const [label,value] of [['phone',phone],['alternate phone',altPhone]]){
  if(value){const digits=value.replace(/\D/g,'');if(digits.length<7||digits.length>15)return res.status(400).json({error:`Enter a valid ${label} number.`});}
 }
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({error:'Enter a valid email address.'});
 if(!phone&&!altPhone&&!email)return res.status(400).json({error:'Provide a phone, alternate phone or email so this guardian can be matched without creating duplicates.'});
 for(const field of ['communication_consent','sms_enabled']){
  if(b[field]!==undefined&&![true,false,'true','false'].includes(b[field]))
   return res.status(400).json({error:`${field.replaceAll('_',' ')} must be true or false.`});
 }
 const c=await db.pool.connect();
 try{
  await c.query('BEGIN');
  const identifiers=[phone,altPhone].filter(Boolean).map(value=>`phone:${value.replace(/\D/g,'')}`);
  if(email)identifiers.push(`email:${email.toLowerCase()}`);
  for(const identifier of [...new Set(identifiers)].sort())
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`${sid}:guardian:${identifier}`]);
  const existing=(await c.query(`SELECT * FROM parent_guardians
   WHERE school_id=$1 AND (
    ($2<>'' AND (
     lower(regexp_replace(COALESCE(phone,''),'[^0-9]','','g'))=lower(regexp_replace($2,'[^0-9]','','g'))
     OR lower(regexp_replace(COALESCE(alt_phone,''),'[^0-9]','','g'))=lower(regexp_replace($2,'[^0-9]','','g'))
    ))
    OR ($3<>'' AND (
     lower(regexp_replace(COALESCE(phone,''),'[^0-9]','','g'))=lower(regexp_replace($3,'[^0-9]','','g'))
     OR lower(regexp_replace(COALESCE(alt_phone,''),'[^0-9]','','g'))=lower(regexp_replace($3,'[^0-9]','','g'))
    ))
    OR ($4<>'' AND lower(trim(COALESCE(email,'')))=lower(trim($4)))
   ) ORDER BY is_active DESC,created_at LIMIT 1 FOR UPDATE`,
   [sid,phone,altPhone,email])).rows[0];
  if(existing){
   await c.query('COMMIT');
   return res.json({...existing,duplicate:true,message:'An existing school guardian matches these contact details. No duplicate record was created.'});
  }
  const result=(await c.query(`INSERT INTO parent_guardians(
   school_id,first_name,last_name,relationship,phone,alt_phone,email,preferred_language,communication_consent,sms_enabled
  ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
   [sid,first,last,String(b.relationship||'').trim()||null,phone||null,altPhone||null,email||null,
    String(b.preferred_language||'').trim()||null,b.communication_consent===true||b.communication_consent==='true',
    b.sms_enabled===true||b.sms_enabled==='true'])).rows[0];
  await c.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'GUARDIAN_CREATED','PARENT_GUARDIAN',$3,$4::jsonb)`,
   [sid,req.user.user_id,result.id,JSON.stringify({communication_consent:result.communication_consent,sms_enabled:result.sms_enabled})]);
  await c.query('COMMIT');
  res.status(201).json(result);
 }catch(e){
  try{await c.query('ROLLBACK')}catch{}
  console.error('Create parent/guardian failed:',e);
  res.status(e.status||400).json({error:e.code==='42703'?'Apply the additive guardian contact migration before creating guardians.':e.message});
 }finally{c.release();}
});
router.patch('/:schoolId/parents/:parentId',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'),async(req,res)=>{
 const b=req.body||{},sid=req.params.schoolId,id=req.params.parentId,c=await db.pool.connect();
 const allowed=['first_name','last_name','relationship','phone','alt_phone','email','preferred_language','communication_consent','sms_enabled'];
 try{
  const fields=allowed.filter(field=>Object.hasOwn(b,field));
  if(!fields.length)return res.status(400).json({error:'Provide at least one guardian field to update.'});
  for(const field of ['first_name','last_name']){
   if(Object.hasOwn(b,field)&&!String(b[field]||'').trim())return res.status(400).json({error:`Guardian ${field.replace('_',' ')} cannot be blank.`});
  }
  for(const field of ['communication_consent','sms_enabled']){
   if(Object.hasOwn(b,field)&&![true,false,'true','false'].includes(b[field]))
    return res.status(400).json({error:`${field.replaceAll('_',' ')} must be true or false.`});
  }
  const values=fields.map(field=>{
   const value=b[field];
   if(field==='communication_consent'||field==='sms_enabled')return value===true||value==='true';
   if(['first_name','last_name'].includes(field))return String(value).trim();
   return String(value??'').trim()||null;
  });
  const set=fields.map((field,index)=>`${field}=$${index+3}`).join(',');
  await c.query('BEGIN');
  const q=await c.query(`UPDATE parent_guardians SET ${set},updated_at=now()
   WHERE id=$1 AND school_id=$2 RETURNING *`,[id,sid,...values]);
  if(!q.rows[0])throw Object.assign(new Error('Parent/guardian not found.'),{status:404});
  await c.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'GUARDIAN_UPDATED','PARENT_GUARDIAN',$3,$4::jsonb)`,
   [sid,req.user.user_id,id,JSON.stringify({fields,communication_consent:q.rows[0].communication_consent,sms_enabled:q.rows[0].sms_enabled})]);
  await c.query('COMMIT');
  res.json(q.rows[0]);
 }catch(e){
  try{await c.query('ROLLBACK')}catch{}
  console.error('Update parent/guardian failed:',e);
  res.status(e.status||400).json({error:e.code==='42703'?'Apply the additive guardian contact migration before updating alternate phone details.':e.message});
 }finally{c.release();}
});
// Removing a guardian unlinks them from every learner and deactivates the record
// instead of destroying message history needed for delivery auditing.
router.delete('/:schoolId/parents/:parentId',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 const sid=req.params.schoolId,id=req.params.parentId,c=await db.pool.connect();
 try{
  await c.query('BEGIN');
  const p=(await c.query('SELECT id FROM parent_guardians WHERE id=$1 AND school_id=$2 FOR UPDATE',[id,sid])).rows[0];
  if(!p)throw Object.assign(new Error('Parent/guardian not found.'),{status:404});
  await c.query('DELETE FROM learner_guardians WHERE parent_guardian_id=$1',[id]);
  await c.query('UPDATE parent_guardians SET is_active=false,sms_enabled=false,communication_consent=false WHERE id=$1 AND school_id=$2',[id,sid]);
  await c.query('COMMIT');
  res.json({ok:true,id,message:'Guardian unlinked from learners and deactivated. Message history is preserved.'});
 }catch(e){try{await c.query('ROLLBACK')}catch{}res.status(e.status||400).json({error:e.message});}
 finally{c.release();}
});
router.post('/:schoolId/publish-class-results',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','CLASS_TEACHER'),async(req,res)=>{try{
 const sid=req.params.schoolId,b=req.body||{};
 if(!b.academic_year_id||!b.term_id||!b.class_id)return res.status(400).json({error:'Academic year, term and class are required'});
 const period=(await db.query(`SELECT 1 FROM academic_years ay JOIN terms tm ON tm.academic_year_id=ay.id AND tm.school_id=ay.school_id WHERE ay.id=$1 AND ay.school_id=$2 AND tm.id=$3`,[b.academic_year_id,sid,b.term_id])).rowCount;
 if(!period)return res.status(400).json({error:'The selected term does not belong to this school and academic year.'});
 const classExists=(await db.query(`SELECT 1 FROM classes WHERE id=$1 AND school_id=$2`,[b.class_id,sid])).rowCount;
 if(!classExists)return res.status(400).json({error:'Class does not belong to this school.'});
 if(req.user.role==='CLASS_TEACHER'&&!await classTeacherHasAssignment(sid,req.user.user_id,b.class_id,b.academic_year_id))
  return res.status(403).json({error:'You can only publish results for a class assigned to you as Class Teacher.'});
 const learners=(await db.query(`SELECT l.id,l.first_name,l.middle_name,l.last_name FROM learner_enrollments e JOIN learners l ON l.id=e.learner_id WHERE e.school_id=$1 AND e.academic_year_id=$2 AND e.class_id=$3 AND COALESCE(e.status,'ACTIVE')='ACTIVE' AND COALESCE(l.is_active,true)=true ORDER BY l.last_name,l.first_name`,[sid,b.academic_year_id,b.class_id])).rows;
 let sent=0,queued=0,skipped=0,failed=0;const details=[];
 for(const l of learners){
  const learnerName=[l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ');let report=null;
  try{report=await buildTermReport(sid,l.id,b.academic_year_id,b.term_id);}catch(e){details.push({learner_id:l.id,learner:learnerName,status:'SKIPPED',reason:`Report error: ${e.message}`});skipped++;continue;}
  if(!report){details.push({learner_id:l.id,learner:learnerName,status:'SKIPPED',reason:'No report data was generated for this learner and term.'});skipped++;continue;}
  const guardianRows=(await db.query(`SELECT pg.id,pg.first_name,pg.last_name,pg.phone,COALESCE(pg.is_active,false) is_active,COALESCE(pg.sms_enabled,false) sms_enabled,COALESCE(pg.communication_consent,false) communication_consent FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id WHERE pg.school_id=$1 AND lg.learner_id=$2`,[sid,l.id])).rows;
  const eligible=guardianRows.filter(g=>g.is_active&&g.sms_enabled&&g.communication_consent&&String(g.phone||'').trim());
  if(!guardianRows.length){details.push({learner_id:l.id,learner:learnerName,status:'SKIPPED',reason:'No parent/guardian is linked to this learner.'});skipped++;continue;}
  if(!eligible.length){for(const g of guardianRows){const reasons=[];if(!g.is_active)reasons.push('parent inactive');if(!g.sms_enabled)reasons.push('SMS disabled');if(!g.communication_consent)reasons.push('communication consent not enabled');if(!String(g.phone||'').trim())reasons.push('no phone number');details.push({learner_id:l.id,learner:learnerName,parent_guardian_id:g.id,parent:`${g.first_name||''} ${g.last_name||''}`.trim(),phone:g.phone||'',status:'SKIPPED',reason:reasons.join('; ')||'Parent is not eligible for SMS.'});}skipped++;continue;}
  const body=String(b.message_template||`${report.school_name}: ${report.learner_name} ${report.term_name||'term'} results are published. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}, grade ${report.overall_grade||'—'}. Log in to ZELIMU CBC to view the full report.`).replaceAll('{learner}',report.learner_name).replaceAll('{average}',report.overall_average==null?'—':Number(report.overall_average).toFixed(2)).replaceAll('{grade}',report.overall_grade||'—');
  for(const g of eligible){
   const dup=await db.query(`SELECT id FROM communication_messages WHERE school_id=$1 AND learner_id=$2 AND parent_guardian_id=$3 AND academic_year_id=$4 AND term_id=$5 AND message_type='PUBLISHED_RESULTS' LIMIT 1`,[sid,l.id,g.id,b.academic_year_id,b.term_id]);
   if(dup.rows[0]){details.push({learner_id:l.id,learner:learnerName,parent_guardian_id:g.id,parent:`${g.first_name||''} ${g.last_name||''}`.trim(),phone:g.phone,status:'SKIPPED',reason:'Result notification was already published to this parent for this learner, academic year and term.'});skipped++;continue;}
   let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',reason=null;
   try{const d=await deliverSms({phone:g.phone,message:body,school_id:sid,learner_id:l.id});status=d.status;provider=d.provider||provider;}catch(e){reason=e.message;status='FAILED';failed++;}
   if(status==='SENT')sent++;if(status==='QUEUED')queued++;
   details.push({learner_id:l.id,learner:learnerName,parent_guardian_id:g.id,parent:`${g.first_name||''} ${g.last_name||''}`.trim(),phone:g.phone,status,reason:reason||null});
   await db.query(`INSERT INTO communication_messages(school_id,learner_id,parent_guardian_id,class_id,channel,message_type,body,status,provider,failure_reason,created_by,sent_at,academic_year_id,term_id) VALUES($1,$2,$3,$4,'SMS','PUBLISHED_RESULTS',$5,$6,$7,$8,$9,CASE WHEN $6='SENT' THEN now() ELSE NULL END,$10,$11)`,[sid,l.id,g.id,b.class_id,body,status,provider,reason,req.user.user_id,b.academic_year_id,b.term_id]);
  }
 }
 res.status(201).json({learners:learners.length,sent,queued,skipped,failed,details,message:'Class result publication completed; duplicate result notifications are skipped.'});
 }catch(e){res.status(400).json({error:e.message})}});
router.post('/:schoolId/link',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'),async(req,res)=>{
 const sid=req.params.schoolId,c=await db.pool.connect();
 try{
  const {learner_id,parent_guardian_id,is_primary}=req.body||{};
  if(!learner_id||!parent_guardian_id)return res.status(400).json({error:'Learner and guardian are required.'});
  if(is_primary!==undefined&&![true,false,'true','false'].includes(is_primary))return res.status(400).json({error:'Primary guardian must be true or false.'});
  await c.query('BEGIN');
  const learner=(await c.query('SELECT id FROM learners WHERE id=$1 AND school_id=$2 AND COALESCE(is_active,true)=true FOR UPDATE',[learner_id,sid])).rows[0];
  const parent=(await c.query('SELECT id,COALESCE(is_active,true) is_active FROM parent_guardians WHERE id=$1 AND school_id=$2 FOR UPDATE',[parent_guardian_id,sid])).rows[0];
  if(!learner||!parent)throw Object.assign(new Error('Learner or parent not found.'),{status:404});
  if(parent.is_active===false){await c.query('ROLLBACK');return res.status(409).json({error:'That guardian has been removed. Restore or create an active guardian before linking.'});}
  if(req.user.role==='CLASS_TEACHER'){
   const ok=(await c.query(`SELECT 1 FROM learner_enrollments e
     JOIN class_teacher_assignments cta ON cta.school_id=e.school_id AND cta.class_id=e.class_id AND cta.academic_year_id=e.academic_year_id
     JOIN teachers t ON t.id=cta.teacher_id AND t.school_id=cta.school_id
     WHERE e.school_id=$1 AND e.learner_id=$2 AND COALESCE(e.status,'ACTIVE')='ACTIVE'
       AND t.user_id=$3 AND COALESCE(t.is_active,true)=true AND COALESCE(cta.is_active,true)=true LIMIT 1`,
    [sid,learner_id,req.user.user_id])).rows[0];
   if(!ok){await c.query('ROLLBACK');return res.status(403).json({error:'You can only link guardians to learners in your currently assigned class.'});}
  }
  const primary=is_primary===true||is_primary==='true';
  if(primary)await c.query('UPDATE learner_guardians SET is_primary=false WHERE learner_id=$1',[learner_id]);
  const linked=await c.query(`INSERT INTO learner_guardians(learner_id,parent_guardian_id,is_primary)
   VALUES($1,$2,$3) ON CONFLICT(learner_id,parent_guardian_id)
   DO UPDATE SET is_primary=EXCLUDED.is_primary RETURNING learner_id`,
   [learner_id,parent_guardian_id,primary]);
  await c.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'GUARDIAN_LINKED','LEARNER_GUARDIAN',$3,$4::jsonb)`,
   [sid,req.user.user_id,learner_id,JSON.stringify({parent_guardian_id,is_primary:primary})]);
  await c.query('COMMIT');
  res.status(201).json({ok:true,learner_id:linked.rows[0].learner_id,parent_guardian_id});
 }catch(e){try{await c.query('ROLLBACK')}catch{}console.error('Link guardian failed:',e);res.status(e.status||400).json({error:e.message});}
 finally{c.release();}
});
router.delete('/:schoolId/learner/:learnerId/parents/:parentId',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER'),async(req,res)=>{
 const {schoolId:sid,learnerId,parentId}=req.params,c=await db.pool.connect();
 try{
  await c.query('BEGIN');
  const learner=(await c.query('SELECT id FROM learners WHERE id=$1 AND school_id=$2 FOR UPDATE',[learnerId,sid])).rows[0];
  if(!learner)throw Object.assign(new Error('Learner not found.'),{status:404});
  if(req.user.role==='CLASS_TEACHER'){
   const assigned=(await c.query(`SELECT 1 FROM learner_enrollments e
    JOIN class_teacher_assignments a ON a.school_id=e.school_id AND a.class_id=e.class_id AND a.academic_year_id=e.academic_year_id
    JOIN teachers t ON t.id=a.teacher_id AND t.school_id=a.school_id
    WHERE e.school_id=$1 AND e.learner_id=$2 AND COALESCE(e.status,'ACTIVE')='ACTIVE'
      AND t.user_id=$3 AND COALESCE(t.is_active,true)=true AND COALESCE(a.is_active,true)=true LIMIT 1`,
    [sid,learnerId,req.user.user_id])).rows[0];
   if(!assigned)throw Object.assign(new Error('You can only manage guardians for your currently assigned class.'),{status:403});
  }
  const removed=(await c.query(`DELETE FROM learner_guardians lg USING parent_guardians pg
   WHERE lg.learner_id=$1 AND lg.parent_guardian_id=$2 AND pg.id=lg.parent_guardian_id AND pg.school_id=$3
   RETURNING lg.is_primary`,[learnerId,parentId,sid])).rows[0];
  if(!removed)throw Object.assign(new Error('Guardian link not found.'),{status:404});
  if(removed.is_primary){
   const next=(await c.query(`SELECT lg.parent_guardian_id FROM learner_guardians lg
    JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=$2
    WHERE lg.learner_id=$1 AND COALESCE(pg.is_active,true)=true
    ORDER BY lg.created_at,lg.parent_guardian_id LIMIT 1`,[learnerId,sid])).rows[0];
   if(next)await c.query('UPDATE learner_guardians SET is_primary=true WHERE learner_id=$1 AND parent_guardian_id=$2',[learnerId,next.parent_guardian_id]);
  }
  await c.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'GUARDIAN_UNLINKED','LEARNER_GUARDIAN',$3,$4::jsonb)`,
   [sid,req.user.user_id,learnerId,JSON.stringify({parent_guardian_id:parentId})]);
  await c.query('COMMIT');
  res.json({ok:true,learner_id:learnerId,parent_guardian_id:parentId,message:'Guardian was unlinked from this learner only.'});
 }catch(e){try{await c.query('ROLLBACK')}catch{}console.error('Unlink guardian failed:',e);res.status(e.status||400).json({error:e.message});}
 finally{c.release();}
});
router.get('/:schoolId/learner/:learnerId/parents',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER','TEACHER'),async(req,res)=>{try{const q=await db.query(`SELECT pg.*,lg.is_primary FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id WHERE pg.school_id=$1 AND lg.learner_id=$2 ORDER BY lg.is_primary DESC,pg.last_name`,[req.params.schoolId,req.params.learnerId]);res.json(q.rows)}catch(e){res.status(500).json({error:'Unable to load learner parents'})}});
router.post('/:schoolId/send',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','CLASS_TEACHER'),async(req,res)=>{
 try{
  const b=req.body||{},sid=req.params.schoolId;
  const classTeacher=req.user?.role==='CLASS_TEACHER';
  const manualRecipient=b.recipient_phone!==undefined;
  if(classTeacher&&(manualRecipient||Array.isArray(b.parent_guardian_ids)))
   return res.status(403).json({error:'Class Teachers can message only learners or parents in their assigned class.'});
  const recipientPhone=manualRecipient?normalizePublicationRecipientPhone(b.recipient_phone):null;
  if(manualRecipient&&!recipientPhone)
   return res.status(400).json({error:'Enter a valid phone number, such as 0712345678 or +254712345678.'});
  if(manualRecipient&&b.consent_confirmed!==true)
   return res.status(400).json({error:'Confirm that this recipient has agreed to receive SMS messages.'});
  let guardians=[],classId=b.class_id||null;
  if(manualRecipient){
   classId=null;
   guardians=[{id:null,phone:recipientPhone}];
  }else if(b.class_id&&!b.learner_id){
   const classExists=await db.query('SELECT id FROM classes WHERE id=$1 AND school_id=$2',[b.class_id,sid]);
   if(!classExists.rowCount)return res.status(400).json({error:'Class does not belong to this school.'});
   if(classTeacher){
    if(!b.academic_year_id)return res.status(400).json({error:'Academic year is required to message your class.'});
    if(!await classTeacherHasAssignment(sid,req.user.user_id,b.class_id,b.academic_year_id))
     return res.status(403).json({error:'You can only message parents in a class assigned to you as Class Teacher.'});
    guardians=(await db.query(`SELECT DISTINCT pg.id,pg.phone FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id JOIN learner_enrollments le ON le.learner_id=lg.learner_id AND le.school_id=pg.school_id WHERE pg.school_id=$1 AND le.class_id=$2 AND le.academic_year_id=$3 AND COALESCE(le.status,'ACTIVE')='ACTIVE' AND pg.is_active AND pg.sms_enabled AND pg.communication_consent`,[sid,b.class_id,b.academic_year_id])).rows;
   }else{
    guardians=(await db.query(`SELECT DISTINCT pg.id,pg.phone FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id JOIN learner_enrollments le ON le.learner_id=lg.learner_id AND le.school_id=pg.school_id WHERE pg.school_id=$1 AND le.class_id=$2 AND pg.is_active AND pg.sms_enabled AND pg.communication_consent`,[sid,b.class_id])).rows;
   }
  }else if(b.learner_id){
   let learner;
   if(classTeacher){
    if(!b.academic_year_id)return res.status(400).json({error:'Academic year is required to message a learner parent.'});
    learner=(await db.query(`SELECT le.class_id FROM learner_enrollments le JOIN learners l ON l.id=le.learner_id
     WHERE le.learner_id=$1 AND le.school_id=$2 AND le.academic_year_id=$3
       AND COALESCE(le.status,'ACTIVE')='ACTIVE' AND COALESCE(l.is_active,true)=true`,
    [b.learner_id,sid,b.academic_year_id])).rows[0];
    if(learner&&b.class_id&&String(learner.class_id)!==String(b.class_id))return res.status(403).json({error:'The selected learner is not in this class for the selected academic year.'});
    if(learner&&!await classTeacherHasAssignment(sid,req.user.user_id,learner.class_id,b.academic_year_id))
     return res.status(403).json({error:'You can only message parents of learners in your assigned class.'});
   }else learner=(await db.query('SELECT class_id FROM learners WHERE id=$1 AND school_id=$2',[b.learner_id,sid])).rows[0];
   if(!learner)return res.status(400).json({error:'Learner does not belong to this school.'});
   classId=learner.class_id||null;
   guardians=(await db.query(`SELECT pg.id,pg.phone FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id WHERE pg.school_id=$1 AND lg.learner_id=$2 AND pg.is_active AND pg.sms_enabled AND pg.communication_consent`,[sid,b.learner_id])).rows;
  }else if(b.parent_guardian_ids?.length){
   guardians=(await db.query(`SELECT id,phone FROM parent_guardians WHERE school_id=$1 AND id=ANY($2::uuid[]) AND is_active AND sms_enabled AND communication_consent`,[sid,b.parent_guardian_ids])).rows;
  }else return res.status(400).json({error:'Select a class, learner, parent or manual phone recipient'});
  const body=String(b.message||'').trim();
  if(!body)return res.status(400).json({error:'Message is required'});
  const out=[];
  for(const g of guardians){
   const duplicate=manualRecipient
    ?await db.query(`SELECT id FROM communication_messages WHERE school_id=$1 AND recipient_phone=$2 AND parent_guardian_id IS NULL AND learner_id IS NULL AND message_type=$3 AND body=$4 AND created_at>now()-interval '10 minutes' LIMIT 1`,[sid,recipientPhone,b.message_type||'SCHOOL_MESSAGE',body])
    :await db.query(`SELECT id FROM communication_messages WHERE school_id=$1 AND parent_guardian_id=$2 AND COALESCE(learner_id,'00000000-0000-0000-0000-000000000000')=COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000') AND message_type=$4 AND body=$5 AND created_at>now()-interval '10 minutes' AND class_id IS NOT DISTINCT FROM $6::uuid LIMIT 1`,[sid,g.id,b.learner_id||null,b.message_type||'SCHOOL_MESSAGE',body,classId]);
   if(duplicate.rows[0]){
    out.push({status:'SKIPPED_DUPLICATE',parent_guardian_id:g.id,recipient_phone:manualRecipient?recipientPhone:undefined});
    continue;
   }
   let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',failure=null;
   try{
    const delivery=await deliverSms({phone:g.phone,message:body,school_id:sid,learner_id:manualRecipient?null:b.learner_id||null});
    status=delivery.status;provider=delivery.provider||provider;
   }catch(e){status='FAILED';failure=e.message;}
   const saved=(await db.query(`INSERT INTO communication_messages(school_id,learner_id,parent_guardian_id,class_id,channel,message_type,body,status,provider,error_message,created_by,recipient_phone,recipient_consent_confirmed) VALUES($1,$2,$3,$4,'SMS',$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[sid,manualRecipient?null:b.learner_id||null,g.id,classId,b.message_type||'SCHOOL_MESSAGE',body,status,provider,failure,req.user.user_id,manualRecipient?recipientPhone:null,manualRecipient])).rows[0];
   out.push(saved);
  }
  res.status(201).json({
   queued:out.filter(x=>x.status==='QUEUED').length,
   sent:out.filter(x=>x.status==='SENT').length,
   failed:out.filter(x=>x.status==='FAILED').length,
   skipped:out.filter(x=>x.status==='SKIPPED_DUPLICATE').length,
   messages:out,
   notice:process.env.SMS_PROVIDER?'SMS processed through the configured provider.':'Queued locally; configure an SMS provider before production sending.'
  });
 }catch(e){
  if(e.code==='42703')return res.status(503).json({error:'Apply database migration 048_communication_class_history.sql and tracked migration 001_publication_manual_sms_recipients.sql before using communication history.'});
  res.status(400).json({error:e.message});
 }
});
router.post('/:schoolId/results-ready',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{try{const b=req.body;if(!b.learner_id||!b.academic_year_id||!b.term_id)return res.status(400).json({error:'Learner, academic year and term are required'});const report=await buildTermReport(req.params.schoolId,b.learner_id,b.academic_year_id,b.term_id);if(!report)return res.status(404).json({error:'Report not found'});const guardians=(await db.query(`SELECT pg.id,pg.phone FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id WHERE pg.school_id=$1 AND lg.learner_id=$2 AND pg.is_active AND pg.sms_enabled AND pg.communication_consent`,[req.params.schoolId,b.learner_id])).rows;const body=`${report.school_name}: ${report.learner_name}'s ${report.term_name||'term'} results are ready. Average: ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}. Log in to ZELIMU CBC to view the full report.`;const out=[];for(const g of guardians){let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',failure=null;try{const d=await deliverSms({phone:g.phone,message:body,school_id:req.params.schoolId,learner_id:b.learner_id});status=d.status;provider=d.provider||provider;}catch(e){status='FAILED';failure=e.message;}const q=await db.query(`INSERT INTO communication_messages(school_id,learner_id,parent_guardian_id,channel,message_type,body,status,provider,error_message,created_by) VALUES($1,$2,$3,'SMS','RESULTS_READY',$4,$5,$6,$7,$8) RETURNING *`,[req.params.schoolId,b.learner_id,g.id,body,status,provider,failure,req.user.user_id]);out.push(q.rows[0]);}res.status(201).json({queued:out.filter(x=>x.status==='QUEUED').length,sent:out.filter(x=>x.status==='SENT').length,failed:out.filter(x=>x.status==='FAILED').length,messages:out,notice:process.env.SMS_PROVIDER?'SMS processed through the configured provider.':'Queued locally; configure an SMS provider before production sending.'})}catch(e){res.status(400).json({error:e.message})}});
router.get('/:schoolId/history',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','CLASS_TEACHER'),async(req,res)=>{try{
 const classScope=req.user.role==='CLASS_TEACHER'?`AND EXISTS(
  SELECT 1 FROM class_teacher_assignments cta JOIN teachers th ON th.id=cta.teacher_id AND th.school_id=cta.school_id
  WHERE cta.school_id=cm.school_id AND cta.class_id=cm.class_id AND th.user_id=$2 AND COALESCE(th.is_active,true)=true
 )`:'';
 const params=req.user.role==='CLASS_TEACHER'?[req.params.schoolId,req.user.user_id]:[req.params.schoolId];
 const q=await db.query(`SELECT cm.*,pg.first_name parent_first_name,pg.last_name parent_last_name,pg.phone,c.name class_name,c.stream FROM communication_messages cm LEFT JOIN parent_guardians pg ON pg.id=cm.parent_guardian_id LEFT JOIN classes c ON c.id=cm.class_id WHERE cm.school_id=$1 ${classScope} ORDER BY cm.created_at DESC LIMIT 200`,params);res.json(q.rows)
}catch(e){if(e.code==='42703')return res.status(503).json({error:'Apply database migration 048_communication_class_history.sql before using class-based communication history.'});res.status(500).json({error:'Unable to load communication history'})}});
router.delete('/:schoolId/history/:messageId',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 let client;
 try{
  client=await db.pool.connect();
  await client.query('BEGIN');
  const message=(await client.query(
   'SELECT id,status FROM communication_messages WHERE id=$1 AND school_id=$2 FOR UPDATE',
   [req.params.messageId,req.params.schoolId]
  )).rows[0];
  if(!message)throw Object.assign(new Error('Communication history entry not found.'),{status:404});
  if(['QUEUED','SENDING'].includes(String(message.status||'').toUpperCase()))
   throw Object.assign(new Error('Wait for this SMS to finish before permanently deleting its history.'),{status:409});
  await client.query('DELETE FROM communication_messages WHERE id=$1 AND school_id=$2',[message.id,req.params.schoolId]);
  await client.query('COMMIT');
  res.json({ok:true,id:message.id,message:'Communication history entry permanently deleted. Sent SMS cannot be recalled.'});
 }catch(e){
  if(client)try{await client.query('ROLLBACK')}catch(rollbackError){console.error('Failed to roll back communication history deletion:',rollbackError);}
  res.status(e.status||400).json({error:e.message});
 }finally{client?.release();}
});

// Grade/class results publication: builds the learner result SMS from the published assessment context.
router.get('/:schoolId/grade-roster',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{try{const sid=req.params.schoolId,y=req.query.academic_year_id;const q=await db.query(`SELECT lv.id level_id,lv.name level_name,COUNT(DISTINCT l.id)::int learners,COUNT(DISTINCT pg.id)::int parents_with_phone FROM school_levels lv JOIN classes c ON c.school_level_id=lv.id AND c.school_id=lv.school_id LEFT JOIN learner_enrollments e ON e.class_id=c.id AND e.academic_year_id=$2 AND e.school_id=$1 AND COALESCE(e.status,'ACTIVE')='ACTIVE' LEFT JOIN learners l ON l.id=e.learner_id AND l.school_id=$1 LEFT JOIN learner_guardians lg ON lg.learner_id=l.id LEFT JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.is_active AND pg.sms_enabled AND pg.communication_consent WHERE lv.school_id=$1 AND lv.is_active GROUP BY lv.id,lv.name ORDER BY lv.sort_order,lv.name`,[sid,y]);res.json(q.rows)}catch(e){res.status(400).json({error:e.message})}});
router.get('/:schoolId/grade-learners',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{try{const sid=req.params.schoolId,y=req.query.academic_year_id,level=req.query.level_id;if(!y||!level)return res.status(400).json({error:'Academic year and grade are required'});const q=await db.query(`SELECT l.id learner_id,l.admission_no,l.first_name,l.middle_name,l.last_name,c.name class_name,c.stream,lv.name level_name,COALESCE(json_agg(DISTINCT jsonb_build_object('id',pg.id,'name',concat_ws(' ',pg.first_name,pg.last_name),'phone',pg.phone)) FILTER (WHERE pg.id IS NOT NULL),'[]') parents FROM learner_enrollments e JOIN learners l ON l.id=e.learner_id JOIN classes c ON c.id=e.class_id JOIN school_levels lv ON lv.id=c.school_level_id LEFT JOIN learner_guardians lg ON lg.learner_id=l.id LEFT JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.is_active AND pg.sms_enabled AND pg.communication_consent WHERE e.school_id=$1 AND e.academic_year_id=$2 AND c.school_level_id=$3 AND COALESCE(e.status,'ACTIVE')='ACTIVE' GROUP BY l.id,c.id,lv.id ORDER BY c.name,c.stream,l.last_name,l.first_name`,[sid,y,level]);res.json(q.rows)}catch(e){res.status(400).json({error:e.message})}});
function publicationIds(value){
 if(Array.isArray(value))return value.map(String).filter(Boolean);
 if(typeof value==='string')return value.split(',').map(x=>x.trim()).filter(Boolean);
 return [];
}
function canonicalPublicationAssessmentType(assessment){
 const normalize=value=>String(value||'').trim().toUpperCase().replace(/[-\s]+/g,'_');
 const type=normalize(assessment.assessment_type);
 const known={OPENER:'OPENER',OPENING:'OPENER',MID_TERM:'MID_TERM',MIDTERM:'MID_TERM',END_TERM:'END_TERM',ENDTERM:'END_TERM'};
 if(known[type])return known[type];
 if(/(^|_)OPENER(_|$)/.test(type))return 'OPENER';
 if(/(^|_)MID_?TERM(_|$)/.test(type))return 'MID_TERM';
 if(/(^|_)END_?TERM(_|$)/.test(type))return 'END_TERM';
 if(type&&!['CUSTOM','ASSESSMENT','EXAM'].includes(type))return null;
 const name=normalize(assessment.name);
 if(/(^|_)OPENER($|_)/.test(name))return 'OPENER';
 if(/(^|_)MID_?TERM($|_)/.test(name))return 'MID_TERM';
 if(/(^|_)END_?TERM($|_)/.test(name))return 'END_TERM';
 return null;
}
function areAssessmentGroupCompatible(assessments){
 if(!assessments.length)return false;
 const canonicalTypes=new Set(assessments.map(canonicalPublicationAssessmentType));
 if(canonicalTypes.size===1&&![...canonicalTypes].includes(null))return true;
 const types=new Set(assessments.map(a=>String(a.assessment_type||'').trim().toUpperCase()));
 if(types.size!==1)return false;
 if(['OPENER','MID_TERM','END_TERM'].includes([...types][0]))return true;
 const names=new Set(assessments.map(a=>String(a.name||'').trim().toLocaleLowerCase().replace(/\s+/g,' ')));
 return names.size===1;
}
async function ensurePublicationSchema(){
 const result=await db.query(`
  SELECT
   (SELECT COUNT(DISTINCT column_name)::int FROM information_schema.columns
    WHERE table_schema=ANY(current_schemas(false))
      AND table_name='communication_messages'
      AND column_name=ANY($1::text[])) context_columns,
   EXISTS(SELECT 1 FROM pg_indexes
    WHERE schemaname=ANY(current_schemas(false))
      AND tablename='communication_messages'
      AND indexname='uq_comm_published_results_once') duplicate_guard
 `,[['academic_year_id','term_id']]);
 if(Number(result.rows[0]?.context_columns)!==2||!result.rows[0]?.duplicate_guard)
  throw Object.assign(new Error('Apply database migration 021_parent_publish_and_duplicate_guard.sql before previewing or publishing results.'),{status:503});
}
async function ensureResultsCentreSchema(){
 await ensurePublicationSchema();
 const result=await db.query(`
  SELECT to_regclass('result_publications') IS NOT NULL publications,
         to_regclass('result_publication_records') IS NOT NULL records,
         EXISTS(SELECT 1 FROM information_schema.columns
          WHERE table_schema=ANY(current_schemas(false))
           AND table_name='result_publication_records' AND column_name='class_id') class_column,
        (SELECT COUNT(*)::int FROM information_schema.columns
         WHERE table_schema=ANY(current_schemas(false))
           AND table_name='communication_messages' AND column_name=ANY($1::text[])) recipient_columns
 `,[['recipient_phone','recipient_consent_confirmed']]);
 if(!result.rows[0]?.publications||!result.rows[0]?.records)
  throw Object.assign(new Error('Apply database migration 022_results_publication_centre.sql before using the Results Publishing Centre.'),{status:503});
 if(!result.rows[0]?.class_column)
  throw Object.assign(new Error('Apply database migration 037_results_publication_class_history.sql before using class-based publication history.'),{status:503});
 if(Number(result.rows[0]?.recipient_columns)!==2)
  throw Object.assign(new Error('Apply tracked migration 001_publication_manual_sms_recipients.sql with npm run db:migrate before using publication history.'),{status:503});
}
async function ensurePublicationLifecycleSchema(){
 const result=await db.query(`
  SELECT COUNT(*)::int column_count FROM information_schema.columns
  WHERE table_schema=ANY(current_schemas(false)) AND table_name='result_publications'
    AND column_name IN ('archived_at','archived_by')
 `);
 if(Number(result.rows[0]?.column_count)!==2)
  throw Object.assign(new Error('Apply database migration 038_result_publication_lifecycle.sql before archiving or withdrawing publications.'),{status:503});
}
async function ensureControlledReleaseSchema(){
 const result=await db.query(`
  SELECT
   (SELECT COUNT(*)::int FROM information_schema.columns
    WHERE table_schema=ANY(current_schemas(false)) AND table_name='result_publications'
     AND column_name IN ('override_reason','released_at','released_by')) publication_columns,
   (SELECT COUNT(*)::int FROM information_schema.columns
    WHERE table_schema=ANY(current_schemas(false)) AND table_name='communication_message_attempts'
     AND column_name IN ('attempt_no','attempt_type','resend_reason','attempted_by')) attempt_columns,
   to_regclass('communication_message_attempts') IS NOT NULL attempts_table
 `);
 if(Number(result.rows[0]?.publication_columns)!==3||Number(result.rows[0]?.attempt_columns)!==4||!result.rows[0]?.attempts_table)
  throw Object.assign(new Error('Apply tracked migration 005_controlled_result_release.sql with npm run db:migrate before staging or releasing results.'),{status:503});
}
async function startNotificationAttempt(schoolId,messageId,userId,type,provider,resendReason=null){
 const result=await db.query(`
  INSERT INTO communication_message_attempts(
   school_id,communication_message_id,attempt_no,attempt_type,status,provider,attempted_by,resend_reason
  )
  SELECT $1,m.id,COALESCE(MAX(a.attempt_no),0)+1,$3,'SENDING',$4,$5,$6
  FROM communication_messages m
  LEFT JOIN communication_message_attempts a
   ON a.communication_message_id=m.id AND a.school_id=m.school_id
  WHERE m.id=$2 AND m.school_id=$1
  GROUP BY m.id RETURNING id,attempt_no
 `,[schoolId,messageId,type,provider,userId,resendReason]);
 if(!result.rows[0])throw new Error('Unable to record notification attempt.');
 return result.rows[0];
}
async function finishNotificationAttempt(schoolId,attemptId,{status,provider,providerMessageId,failure}){
 await db.query(`
  UPDATE communication_message_attempts
  SET status=$3,provider=$4,provider_message_id=COALESCE($5,provider_message_id),
      failure_reason=$6,completed_at=now()
  WHERE id=$1 AND school_id=$2
 `,[attemptId,schoolId,status,provider,providerMessageId,failure]);
}
async function validatePublicationScope(sid,yearId,termId,levelIds,classIds){
 if(!yearId||!termId)throw Object.assign(new Error('Academic year and term are required.'),{status:400});
 const period=await db.query(
  `SELECT 1 FROM academic_years ay JOIN terms t
     ON t.academic_year_id=ay.id AND t.school_id=ay.school_id
   WHERE ay.id=$1 AND ay.school_id=$2 AND t.id=$3`,
  [yearId,sid,termId]
 );
 if(!period.rowCount)throw Object.assign(new Error('The selected term does not belong to this school and academic year.'),{status:400});
 if(levelIds.length>100||classIds.length>500)throw Object.assign(new Error('Select fewer grades or classes at a time.'),{status:400});
 if(levelIds.length){
  const found=await db.query(
   `SELECT sl.id FROM school_levels sl JOIN school_sections ss ON ss.id=sl.school_section_id
    WHERE ss.school_id=$1 AND sl.id=ANY($2::uuid[])`,
   [sid,levelIds]
  );
  if(found.rowCount!==new Set(levelIds).size)throw Object.assign(new Error('One or more selected grades do not belong to this school.'),{status:400});
 }
 if(classIds.length){
  const found=await db.query(
   'SELECT id FROM classes WHERE school_id=$1 AND id=ANY($2::uuid[])',
   [sid,classIds]
  );
  if(found.rowCount!==new Set(classIds).size)throw Object.assign(new Error('One or more selected classes do not belong to this school.'),{status:400});
 }
}
async function publicationRoster(sid,yearId,termId,levelIds,classIds){
 const result=await db.query(`
  SELECT DISTINCT l.id learner_id,l.admission_no,l.first_name,l.middle_name,l.last_name,
    c.id class_id,c.name class_name,c.stream,lv.id level_id,lv.name level_name,
    pg.id parent_id,pg.first_name parent_first_name,pg.last_name parent_last_name,
    pg.phone,COALESCE(pg.is_active,false) parent_active,
    COALESCE(pg.sms_enabled,false) sms_enabled,
    COALESCE(pg.communication_consent,false) communication_consent,
    EXISTS(
      SELECT 1 FROM result_publication_records r
      WHERE r.school_id=$1 AND r.learner_id=l.id
        AND r.academic_year_id=$2 AND r.term_id=$3 AND r.assessment_id IS NULL
    ) result_published,
    EXISTS(
      SELECT 1 FROM communication_messages cm
      WHERE cm.school_id=$1 AND cm.learner_id=l.id
        AND cm.parent_guardian_id=pg.id
        AND cm.academic_year_id=$2 AND cm.term_id=$3
        AND cm.assessment_id IS NULL AND cm.message_type='PUBLISHED_RESULTS'
    ) already_published
  FROM learner_enrollments e
  JOIN learners l ON l.id=e.learner_id AND l.school_id=e.school_id
  JOIN classes c ON c.id=e.class_id AND c.school_id=e.school_id
  LEFT JOIN school_levels lv ON lv.id=c.school_level_id
  LEFT JOIN learner_guardians lg ON lg.learner_id=l.id
  LEFT JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=e.school_id
  WHERE e.school_id=$1 AND e.academic_year_id=$2
    AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED')
    AND COALESCE(l.is_active,true)=true
    AND (
      (cardinality($4::uuid[])=0 AND cardinality($5::uuid[])=0)
      OR c.school_level_id=ANY($4::uuid[])
      OR c.id=ANY($5::uuid[])
    )
  ORDER BY c.name,c.stream,l.last_name,l.first_name,pg.last_name,pg.first_name
 `,[sid,yearId,termId,levelIds,classIds]);
 const learners=new Map();
 for(const row of result.rows){
  let learner=learners.get(row.learner_id);
  if(!learner){
   learner={
    learner_id:row.learner_id,admission_no:row.admission_no,
    first_name:row.first_name,middle_name:row.middle_name,last_name:row.last_name,
    class_id:row.class_id,class_name:row.class_name,class_stream:row.stream,
   level_id:row.level_id,level_name:row.level_name,
   previously_published:Boolean(row.result_published),parents:[]
   };
   learners.set(row.learner_id,learner);
  }
  if(row.parent_id){
   const eligible=row.parent_active&&row.sms_enabled&&row.communication_consent&&String(row.phone||'').trim();
   learner.parents.push({
    id:row.parent_id,
    name:[row.parent_first_name,row.parent_last_name].filter(Boolean).join(' '),
    phone:row.phone||'',
    eligible:Boolean(eligible),
    already_published:Boolean(row.already_published)
   });
  }
 }
 return [...learners.values()].map(learner=>({
  ...learner,
  eligible_recipients:learner.parents.filter(p=>p.eligible&&!p.already_published).length,
  previously_published:learner.previously_published
 }));
}
function hasPublishableResults(report){
 return Boolean(report&&Array.isArray(report.subjects)&&
  report.subjects.some(subject=>subject.average!==null&&subject.average!==undefined));
}
function incompleteResultSubjects(report){
 return (report?.subjects||[])
  .filter(subject=>subject.average===null||subject.average===undefined)
  .map(subject=>String(subject.subject_name||subject.subject_code||'Unspecified subject'));
}
async function publicationReportPreview(sid,learners,yearId,termId){
 const result=new Array(learners.length);let next=0;
 const worker=async()=>{
  while(next<learners.length){
   const index=next++,learner=learners[index];
   try{
    const report=await buildTermReport(sid,learner.learner_id,yearId,termId);
    result[index]=hasPublishableResults(report)?{
     ready:true,average:report.overall_average,grade:report.overall_grade||null,
     subjects:(report.subjects||[]).length,
     incomplete_subjects:incompleteResultSubjects(report)
    }:{ready:false,reason:'No saved subject marks are available for this learner and term.'};
   }catch(e){result[index]={ready:false,reason:`Unable to prepare result: ${e.message}`};}
  }
 };
 await Promise.all(Array.from({length:Math.min(12,learners.length)},worker));
 return result;
}
router.get('/:schoolId/publication-preview',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,yearId=String(req.query.academic_year_id||''),termId=String(req.query.term_id||'');
  const levelIds=publicationIds(req.query.level_ids),classIds=publicationIds(req.query.class_ids);
  const assessmentIds=publicationIds(req.query.assessment_ids),assessmentId=String(req.query.assessment_id||assessmentIds[0]||'');
  await ensureResultsCentreSchema();
  await ensureAssessmentPublishSchema();
  await validatePublicationScope(sid,yearId,termId,levelIds,classIds);
  if(assessmentId){
   await ensureAssessmentPublishSchema();
   if(!assessmentIds.includes(assessmentId))assessmentIds.unshift(assessmentId);
   if(assessmentIds.length>1000)return res.status(400).json({error:'Too many assessments were selected.'});
   const assessments=(await db.query('SELECT id,assessment_type,name FROM assessments WHERE id=ANY($1::uuid[]) AND school_id=$2 AND academic_year_id=$3 AND term_id=$4',[assessmentIds,sid,yearId,termId])).rows;
   if(assessments.length!==new Set(assessmentIds).size)return res.status(404).json({error:'One or more selected assessments were not found for this year and term.'});
   if(!areAssessmentGroupCompatible(assessments))return res.status(400).json({error:'Selected assessment records must belong to one assessment type and name.'});
   const learners=(await db.query(`
    SELECT DISTINCT l.id learner_id,l.admission_no,l.first_name,l.middle_name,l.last_name,
      c.id class_id,c.name class_name,c.stream
    FROM learner_enrollments e
    JOIN learners l ON l.id=e.learner_id AND l.school_id=e.school_id
    JOIN classes c ON c.id=e.class_id AND c.school_id=e.school_id
    WHERE e.school_id=$1 AND e.academic_year_id=$2 AND e.class_id=ANY($3::uuid[])
      AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED')
      AND COALESCE(l.is_active,true)=true
    ORDER BY c.name,c.stream,l.last_name,l.first_name
   `,[sid,yearId,classIds])).rows;
   const previews=[];
   for(const learner of learners){
    const snapshot=await assessmentResultSnapshot(sid,learner.learner_id,yearId,termId,assessmentId,assessmentIds);
    const previouslyPublished=Boolean((await db.query(`
     SELECT 1 FROM result_publication_records WHERE school_id=$1 AND learner_id=$2
      AND academic_year_id=$3 AND term_id=$4 AND assessment_id=$5 LIMIT 1
    `,[sid,learner.learner_id,yearId,termId,assessmentId])).rowCount);
    const parents=(await db.query(`
     SELECT pg.id,concat_ws(' ',pg.first_name,pg.last_name) name,pg.phone,
      COALESCE(pg.is_active,false) parent_active,COALESCE(pg.sms_enabled,false) sms_enabled,
      COALESCE(pg.communication_consent,false) communication_consent,
      EXISTS(SELECT 1 FROM communication_messages m WHERE m.school_id=$1 AND m.learner_id=$2
       AND m.parent_guardian_id=pg.id AND m.academic_year_id=$3 AND m.term_id=$4
       AND m.assessment_id=$5 AND m.message_type='PUBLISHED_RESULTS') already_published
     FROM learner_guardians lg JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=$1
     WHERE lg.learner_id=$2
     ORDER BY lg.is_primary DESC,pg.last_name,pg.first_name
    `,[sid,learner.learner_id,yearId,termId,assessmentId])).rows.map(parent=>({
     id:parent.id,name:parent.name,phone:parent.phone||'',
     eligible:Boolean(parent.parent_active&&parent.sms_enabled&&parent.communication_consent&&String(parent.phone||'').trim()),
     already_published:Boolean(parent.already_published)
    }));
    previews.push({...learner,previously_published:previouslyPublished,parents,
     eligible_recipients:parents.filter(parent=>parent.eligible&&!parent.already_published).length,
     result:snapshot?{ready:true,average:snapshot.overall_average,grade:null,subjects:snapshot.subjects.length,incomplete_subjects:[]}
      :{ready:false,reason:'No official saved marks are available for this assessment.'}});
   }
   return res.json({learners:previews,summary:{
    learners:previews.length,eligible_recipients:previews.reduce((sum,learner)=>sum+learner.eligible_recipients,0),
    no_eligible_contact:previews.filter(learner=>!learner.parents.some(parent=>parent.eligible)).length,
    already_published:previews.filter(learner=>learner.previously_published).length,
    results_ready:previews.filter(learner=>learner.result.ready&&!learner.previously_published).length,
    results_unavailable:previews.filter(learner=>!learner.result.ready).length,
    incomplete_results:0
   }});
  }
  const learners=await publicationRoster(sid,yearId,termId,levelIds,classIds);
  const reports=await publicationReportPreview(sid,learners,yearId,termId);
  const previewLearners=learners.map((learner,index)=>({...learner,result:reports[index]}));
  const recipients=learners.reduce((sum,l,index)=>sum+(reports[index]?.ready&&!l.previously_published?l.eligible_recipients:0),0);
  const duplicateCount=learners.reduce((sum,l)=>sum+l.parents.filter(p=>p.already_published).length,0);
  res.json({
   learners:previewLearners,summary:{
    learners:learners.length,eligible_recipients:recipients,
    no_eligible_contact:learners.filter(l=>!l.parents.some(p=>p.eligible)).length,
    already_published:duplicateCount,
    results_ready:reports.filter((r,index)=>r?.ready&&!learners[index].previously_published).length,
    results_unavailable:reports.filter(r=>!r?.ready).length,
    incomplete_results:reports.filter((r,index)=>r?.ready&&!learners[index].previously_published&&(r.incomplete_subjects||[]).length).length,
    results_already_published:reports.filter((r,index)=>r?.ready&&learners[index].previously_published).length
   }
  });
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.post('/:schoolId/publish-school-results',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,b=req.body||{};
  const yearId=String(b.academic_year_id||''),termId=String(b.term_id||'');
  const levelIds=publicationIds(b.level_ids),classIds=publicationIds(b.class_ids);
  await ensurePublicationSchema();
  await validatePublicationScope(sid,yearId,termId,levelIds,classIds);
  const learners=await publicationRoster(sid,yearId,termId,levelIds,classIds);
  const details=[];
  let sent=0,queued=0,skipped=0,failed=0;
  for(const learner of learners){
   const eligible=learner.parents.filter(p=>p.eligible);
   if(!eligible.length){
    skipped++;
    details.push({learner: [learner.first_name,learner.middle_name,learner.last_name].filter(Boolean).join(' '),status:'SKIPPED',reason:'No eligible parent contact.'});
    continue;
   }
   let report;
   try{report=await buildTermReport(sid,learner.learner_id,yearId,termId);}
   catch(e){
    skipped++;
    details.push({learner:[learner.first_name,learner.middle_name,learner.last_name].filter(Boolean).join(' '),status:'SKIPPED',reason:`Report error: ${e.message}`});
    continue;
   }
   if(!report){
    skipped++;
    details.push({learner:[learner.first_name,learner.middle_name,learner.last_name].filter(Boolean).join(' '),status:'SKIPPED',reason:'No report data was generated.'});
    continue;
   }
   const learnerName=report.learner_name||[learner.first_name,learner.middle_name,learner.last_name].filter(Boolean).join(' ');
   const subjectSummary=(report.subjects||[]).map(x=>`${x.subject_code||x.subject_name}:${x.average==null?'—':Number(x.average).toFixed(1)}${x.grade?'/'+x.grade:''}`).join(', ');
   const message=String(b.message_template||`${report.school_name}: ${learnerName} ${report.term_name||'term'} results. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}, grade ${report.overall_grade||'—'}. Marks: ${subjectSummary||'See portal for full report.'}`)
    .replaceAll('{learner}',learnerName)
    .replaceAll('{average}',report.overall_average==null?'—':Number(report.overall_average).toFixed(2))
    .replaceAll('{grade}',report.overall_grade||'—')
    .replaceAll('{marks}',subjectSummary);
   for(const guardian of eligible){
    const already=await db.query(
     `SELECT id FROM communication_messages
      WHERE school_id=$1 AND learner_id=$2 AND parent_guardian_id=$3
        AND academic_year_id=$4 AND term_id=$5 AND message_type='PUBLISHED_RESULTS'
      LIMIT 1`,
     [sid,learner.learner_id,guardian.id,yearId,termId]
    );
    if(already.rowCount){
     skipped++;
     details.push({learner:learnerName,parent:guardian.name,phone:guardian.phone,status:'SKIPPED',reason:'Results were already published for this term.'});
     continue;
    }
    let messageRow;
    try{
     messageRow=await db.query(
      `INSERT INTO communication_messages(
        school_id,learner_id,parent_guardian_id,channel,message_type,body,
        status,provider,created_by,academic_year_id,term_id
       ) VALUES($1,$2,$3,'SMS','PUBLISHED_RESULTS',$4,'QUEUED',$5,$6,$7,$8)
       ON CONFLICT DO NOTHING RETURNING id`,
      [sid,learner.learner_id,guardian.id,message,process.env.SMS_PROVIDER||'UNCONFIGURED',req.user.user_id,yearId,termId]
     );
    }catch(e){
     if(e.code==='42P01'||e.code==='42703')throw Object.assign(new Error('Apply database migration 021_parent_publish_and_duplicate_guard.sql before bulk publishing.'),{status:503});
     throw e;
    }
    if(!messageRow.rowCount){
     skipped++;
     details.push({learner:learnerName,parent:guardian.name,phone:guardian.phone,status:'SKIPPED',reason:'Results were already published for this term.'});
     continue;
    }
    let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',failure=null;
    try{
     const delivery=await deliverSms({phone:guardian.phone,message,school_id:sid,learner_id:learner.learner_id});
     status=delivery.status;provider=delivery.provider||provider;
    }catch(e){status='FAILED';failure=e.message;}
    await db.query(
     `UPDATE communication_messages
      SET status=$2,provider=$3,failure_reason=$4,
          sent_at=CASE WHEN $2='SENT' THEN now() ELSE NULL END
      WHERE id=$1`,
     [messageRow.rows[0].id,status,provider,failure]
    );
    if(status==='SENT')sent++;
    else if(status==='QUEUED')queued++;
    else failed++;
    details.push({learner:learnerName,parent:guardian.name,phone:guardian.phone,status,reason:failure});
   }
  }
  res.status(201).json({
   learners:learners.length,sent,queued,skipped,failed,details,
   message:(String(process.env.SMS_PROVIDER||'').toUpperCase()==='TOPMEDIA'&&process.env.SMS_TOPMEDIA_API_KEY)
    ?'Results sent through TopMediaSMS.'
    :(String(process.env.SMS_PROVIDER||'').toUpperCase()==='AFRICASTALKING'&&process.env.SMS_AFRICA_TALKING_API_KEY)
    ?"Results sent through Africa's Talking SMS."
    :(process.env.SMS_WEBHOOK_URL?'Results sent through the configured SMS webhook.':'Results queued safely; configure an SMS provider for live delivery.')
  });
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.get('/:schoolId/result-publications',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,yearId=String(req.query.academic_year_id||''),termId=String(req.query.term_id||'');
  await ensureResultsCentreSchema();
  await ensureControlledReleaseSchema();
  const rows=await db.query(`
   SELECT p.id,p.academic_year_id,p.term_id,p.audience_scope,p.level_ids,p.class_ids,
     p.status,p.learner_count,p.created_at,p.released_at,p.released_by,p.override_reason,
     CONCAT_WS(' ',u.first_name,u.last_name) created_by_name,
     COUNT(DISTINCT r.id)::int published_learners,
     COUNT(m.id)::int sms_total,
     COUNT(m.id) FILTER(WHERE m.status='SENT')::int sms_sent,
     COUNT(m.id) FILTER(WHERE m.status='QUEUED')::int sms_queued,
     COUNT(m.id) FILTER(WHERE m.status='SENDING')::int sms_sending,
     COUNT(m.id) FILTER(WHERE m.status='FAILED')::int sms_failed,
     COUNT(m.id) FILTER(WHERE m.status='SKIPPED')::int sms_skipped
   FROM result_publications p
   LEFT JOIN users u ON u.id=p.created_by
   LEFT JOIN result_publication_records r ON r.publication_id=p.id
   LEFT JOIN communication_messages m ON m.result_publication_record_id=r.id AND m.message_type='PUBLISHED_RESULTS'
   WHERE p.school_id=$1 AND ($2::uuid IS NULL OR p.academic_year_id=$2)
     AND ($3::uuid IS NULL OR p.term_id=$3)
   GROUP BY p.id,u.first_name,u.last_name
   ORDER BY p.created_at DESC LIMIT 100
  `,[sid,yearId||null,termId||null]);
  const summary=buildPublicationSummary(rows.rows);
  res.json({publications:rows.rows,summary,sms_delivery:smsDeliveryConfiguration()});
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.get('/:schoolId/result-publication-classes',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,yearId=String(req.query.academic_year_id||''),termId=String(req.query.term_id||''),assessmentId=String(req.query.assessment_id||'');
  await ensureResultsCentreSchema();
  await ensurePublicationLifecycleSchema();
  await ensureControlledReleaseSchema();
  await ensureAssessmentPublishSchema();
  await validatePublicationScope(sid,yearId,termId,[],[]);
  const includeArchived=String(req.query.include_archived||'')==='true';
  if(assessmentId){
   const assessment=(await db.query(
    'SELECT 1 FROM assessments WHERE id=$1 AND school_id=$2 AND academic_year_id=$3 AND term_id=$4',
    [assessmentId,sid,yearId,termId]
   )).rowCount;
   if(!assessment)return res.status(404).json({error:'The selected assessment was not found for this year and term.'});
  }
  const classes=await db.query(`
   WITH roster AS (
    SELECT e.class_id,COUNT(DISTINCT l.id)::int learners
    FROM learner_enrollments e
    JOIN learners l ON l.id=e.learner_id AND l.school_id=e.school_id
    WHERE e.school_id=$1 AND e.academic_year_id=$2
      AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED')
      AND COALESCE(l.is_active,true)=true
    GROUP BY e.class_id
   ), publication_stats AS (
    SELECT r.class_id,COUNT(DISTINCT r.learner_id) FILTER(WHERE p.status='PUBLISHED')::int published_learners,
      COUNT(DISTINCT r.learner_id) FILTER(WHERE p.status='STAGED')::int staged_learners,
      COUNT(DISTINCT p.id)::int publication_count,
      COUNT(DISTINCT p.id) FILTER(WHERE p.status='STAGED')::int staged_publications,
      COUNT(DISTINCT p.id) FILTER(WHERE p.status='PUBLISHED')::int released_publications,
      COUNT(DISTINCT m.id) FILTER(WHERE m.status='SENT')::int sms_sent,
      COUNT(DISTINCT m.id) FILTER(WHERE m.status='FAILED')::int sms_failed,
      COUNT(DISTINCT m.id) FILTER(WHERE m.status='QUEUED')::int sms_queued,
      COUNT(DISTINCT m.id) FILTER(WHERE m.status='SENDING')::int sms_sending,
      COUNT(DISTINCT m.id) FILTER(WHERE m.status='SKIPPED')::int sms_skipped
    FROM result_publications p
    JOIN result_publication_records r ON r.publication_id=p.id AND r.school_id=p.school_id
    LEFT JOIN communication_messages m ON m.result_publication_record_id=r.id
      AND m.result_publication_id=p.id AND m.message_type='PUBLISHED_RESULTS'
    WHERE p.school_id=$1 AND p.academic_year_id=$2 AND p.term_id=$3
      AND ($4::uuid IS NULL OR p.assessment_id=$4)
      AND ($5::boolean OR p.archived_at IS NULL)
    GROUP BY r.class_id
   )
   SELECT c.id class_id,c.name class_name,c.stream,lv.name level_name,
     COALESCE(roster.learners,0)::int learners,
     COALESCE(stats.published_learners,0)::int published_learners,
     COALESCE(stats.staged_learners,0)::int staged_learners,
     COALESCE(stats.publication_count,0)::int publication_count,
     COALESCE(stats.staged_publications,0)::int staged_publications,
     COALESCE(stats.released_publications,0)::int released_publications,
     COALESCE(stats.sms_sent,0)::int sms_sent,
     COALESCE(stats.sms_failed,0)::int sms_failed,
     COALESCE(stats.sms_queued,0)::int sms_queued,
     COALESCE(stats.sms_sending,0)::int sms_sending,
     COALESCE(stats.sms_skipped,0)::int sms_skipped
   FROM classes c
   LEFT JOIN school_levels lv ON lv.id=c.school_level_id
   LEFT JOIN roster ON roster.class_id=c.id
   LEFT JOIN publication_stats stats ON stats.class_id=c.id
   WHERE c.school_id=$1 AND COALESCE(c.is_active,true)=true
   ORDER BY lv.sort_order,c.name,c.stream
  `,[sid,yearId,termId,assessmentId||null,includeArchived]);
  const publications=await db.query(`
   SELECT c.id class_id,p.id,p.assessment_id,a.name assessment_name,p.status,p.archived_at,p.released_at,
     p.created_at,CONCAT_WS(' ',u.first_name,u.last_name) created_by_name,
     COUNT(DISTINCT r.id)::int learner_count,
     COUNT(DISTINCT m.id) FILTER(WHERE m.status='SENT')::int sms_sent,
     COUNT(DISTINCT m.id) FILTER(WHERE m.status='FAILED')::int sms_failed,
     COUNT(DISTINCT m.id) FILTER(WHERE m.status='QUEUED')::int sms_queued,
     COUNT(DISTINCT m.id) FILTER(WHERE m.status='SENDING')::int sms_sending,
     COUNT(DISTINCT m.id) FILTER(WHERE m.status='SKIPPED')::int sms_skipped
   FROM result_publications p
   JOIN result_publication_records r ON r.publication_id=p.id AND r.school_id=p.school_id
   JOIN classes c ON c.id=r.class_id AND c.school_id=r.school_id
   LEFT JOIN assessments a ON a.id=p.assessment_id
   LEFT JOIN users u ON u.id=p.created_by
   LEFT JOIN communication_messages m ON m.result_publication_record_id=r.id
     AND m.result_publication_id=p.id AND m.message_type='PUBLISHED_RESULTS'
   WHERE p.school_id=$1 AND p.academic_year_id=$2 AND p.term_id=$3
     AND ($4::uuid IS NULL OR p.assessment_id=$4)
     AND ($5::boolean OR p.archived_at IS NULL)
   GROUP BY c.id,p.id,a.name,u.first_name,u.last_name
   ORDER BY c.name,c.stream,p.created_at DESC
  `,[sid,yearId,termId,assessmentId||null,includeArchived]);
  const byClass=new Map(classes.rows.map(row=>[String(row.class_id),{...row,publications:[]}]));
  for(const publication of publications.rows)
   byClass.get(String(publication.class_id))?.publications.push(publication);
  const list=[...byClass.values()];
  res.json({
   classes:list,
   sms_delivery:smsDeliveryConfiguration(),
   summary:{
    classes:list.length,
    classes_published:list.filter(c=>Number(c.released_publications)>0).length,
    classes_staged:list.filter(c=>Number(c.staged_publications)>0).length,
    learners_published:list.reduce((sum,c)=>sum+Number(c.published_learners||0),0),
    sms_sent:list.reduce((sum,c)=>sum+Number(c.sms_sent||0),0),
    sms_failed:list.reduce((sum,c)=>sum+Number(c.sms_failed||0),0),
    sms_queued:list.reduce((sum,c)=>sum+Number(c.sms_queued||0)+Number(c.sms_sending||0),0)
   }
  });
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.post('/:schoolId/result-publications',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 let client;
 try{
  const sid=req.params.schoolId,b=req.body||{};
  const yearId=String(b.academic_year_id||''),termId=String(b.term_id||'');
  const levelIds=publicationIds(b.level_ids),classIds=publicationIds(b.class_ids);
  await ensureResultsCentreSchema();
  await ensureAssessmentPublishSchema();
  await ensureControlledReleaseSchema();
  await validatePublicationScope(sid,yearId,termId,levelIds,classIds);
  const requestedIds=publicationIds(b.learner_ids);
  if(!requestedIds.length||requestedIds.length>500)
   return res.status(400).json({error:'Select between 1 and 500 learners from the preview before staging results.'});
  if(new Set(requestedIds).size!==requestedIds.length)
   return res.status(400).json({error:'A learner was selected more than once.'});
  const roster=await publicationRoster(sid,yearId,termId,levelIds,classIds);
  const rosterById=new Map(roster.map(learner=>[String(learner.learner_id),learner]));
  const outsideScope=requestedIds.filter(id=>!rosterById.has(id));
  if(outsideScope.length)return res.status(400).json({error:'One or more selected learners are outside the chosen school, year or class audience.'});
  const learners=requestedIds.map(id=>rosterById.get(id)),prepared=[],unavailable=[],incomplete=[],skipped=[];
  for(const learner of learners){
   const exists=await db.query(`
    SELECT 1 FROM result_publication_records
    WHERE school_id=$1 AND learner_id=$2 AND academic_year_id=$3 AND term_id=$4
      AND assessment_id IS NULL LIMIT 1
   `,[sid,learner.learner_id,yearId,termId]);
   if(exists.rowCount){unavailable.push({learner_id:learner.learner_id,reason:'A term result is already staged or published for this learner.'});continue;}
   let report;
   try{report=await buildTermReport(sid,learner.learner_id,yearId,termId);}
   catch(e){unavailable.push({learner_id:learner.learner_id,reason:`Official result preparation failed: ${e.message}`});continue;}
   if(!hasPublishableResults(report)){unavailable.push({learner_id:learner.learner_id,reason:'No official saved subject results are available.'});continue;}
   const missingSubjects=incompleteResultSubjects(report);
   if(missingSubjects.length)incomplete.push({learner_id:learner.learner_id,missing_subjects:missingSubjects});
   prepared.push({learner,report});
  }
  if(unavailable.length)return res.status(409).json({error:'One or more selected learners have no new official result available. No results were staged.',unavailable});
  const overrideReason=String(b.override_reason||'').trim();
  if(incomplete.length&&(b.allow_incomplete!==true||overrideReason.length<5))
   return res.status(409).json({error:'Some selected results are incomplete. Review the missing subjects and provide an explicit reason before staging them.',incomplete_learners:incomplete,override_required:true});
  if(overrideReason.length>500)return res.status(400).json({error:'The incomplete-result override reason must be 500 characters or fewer.'});
  if(b.allow_incomplete===true&&!overrideReason)return res.status(400).json({error:'An override reason is required when allowing incomplete results.'});
  if(!prepared.length)return res.status(409).json({error:'No selected learner results are ready to stage.'});
  client=await db.pool.connect();
  await client.query('BEGIN');
  const publication=(await client.query(`
   INSERT INTO result_publications(
    school_id,academic_year_id,term_id,audience_scope,level_ids,class_ids,learner_count,created_by,status,override_reason
   ) VALUES($1,$2,$3,$4,$5::uuid[],$6::uuid[],$7,$8,'STAGED',$9)
   RETURNING id,school_id,academic_year_id,term_id,audience_scope,level_ids,class_ids,status,learner_count,created_at,override_reason
  `,[sid,yearId,termId,levelIds.length||classIds.length?'SELECTED':'WHOLE_SCHOOL',levelIds,classIds,prepared.length,req.user.user_id,overrideReason||null])).rows[0];
  let published=0;
  for(const item of prepared){
   const inserted=await client.query(`
    INSERT INTO result_publication_records(
    publication_id,school_id,academic_year_id,term_id,class_id,learner_id,result_snapshot
    ) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
    ON CONFLICT DO NOTHING
    RETURNING id
   `,[publication.id,sid,yearId,termId,item.learner.class_id,item.learner.learner_id,JSON.stringify(item.report)]);
   published+=inserted.rowCount;
   if(!inserted.rowCount)skipped.push({learner_id:item.learner.learner_id,reason:'Results were published by another request before this publication completed.'});
  }
  if(!published){await client.query('ROLLBACK');return res.status(409).json({error:'A concurrent request staged these learners first. Refresh the preview before continuing.'});}
  await client.query('UPDATE result_publications SET learner_count=$2 WHERE id=$1',[publication.id,published]);
  await client.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'RESULT_PUBLICATION_STAGED','result_publication',$3,$4::jsonb)`,
   [sid,req.user.user_id,publication.id,JSON.stringify({learners:published,incomplete_learners:incomplete.length,override_reason:overrideReason||null})]);
  await client.query('COMMIT');
  res.status(201).json({
   publication:{...publication,learner_count:published},published,skipped:skipped.length,
   sms_sent:0,sms_queued:0,sms_failed:0,
   message:'Results are staged for review. They are not released to parents and no SMS has been sent.'
  });
 }catch(e){
  if(client)try{await client.query('ROLLBACK')}catch(rollbackError){
   console.error('Failed to roll back results publication transaction:',rollbackError);
  }
  if(e.code==='42P01'||e.code==='42703')return res.status(503).json({error:'Apply database migrations 021_parent_publish_and_duplicate_guard.sql and 022_results_publication_centre.sql before publishing results.'});
  res.status(e.status||400).json({error:e.message});
 }finally{client?.release();}
});
router.get('/:schoolId/result-publications/:publicationId',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,publicationId=req.params.publicationId;
  await ensureResultsCentreSchema();
  await ensurePublicationLifecycleSchema();
  await ensureControlledReleaseSchema();
  const publication=(await db.query(`
   SELECT p.*,a.name assessment_name,CONCAT_WS(' ',u.first_name,u.last_name) created_by_name
   FROM result_publications p LEFT JOIN users u ON u.id=p.created_by
   LEFT JOIN assessments a ON a.id=p.assessment_id
   WHERE p.id=$1 AND p.school_id=$2
  `,[publicationId,sid])).rows[0];
  if(!publication)return res.status(404).json({error:'Publication not found.'});
  const records=await db.query(`
   SELECT r.id,r.learner_id,r.result_snapshot,r.created_at,r.class_id,
     CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,l.admission_no,
     c.name class_name,c.stream
   FROM result_publication_records r
   JOIN learners l ON l.id=r.learner_id
   LEFT JOIN classes c ON c.id=r.class_id AND c.school_id=r.school_id
   WHERE r.publication_id=$1 AND r.school_id=$2
   ORDER BY c.name,c.stream,l.last_name,l.first_name
  `,[publicationId,sid]);
  const messages=await db.query(`
   SELECT m.id,m.result_publication_record_id,m.parent_guardian_id,
     COALESCE(NULLIF(CONCAT_WS(' ',pg.first_name,pg.last_name),''),'Additional recipient') parent_name,
     COALESCE(m.recipient_phone,pg.phone) phone,
     m.status,m.provider,m.failure_reason,m.created_at,m.sent_at,m.recipient_consent_confirmed
   FROM communication_messages m
   LEFT JOIN parent_guardians pg ON pg.id=m.parent_guardian_id AND pg.school_id=m.school_id
   WHERE m.result_publication_id=$1 AND m.school_id=$2 AND m.message_type='PUBLISHED_RESULTS'
   ORDER BY m.created_at,m.id
  `,[publicationId,sid]);
  const attempts=await db.query(`
   SELECT a.id,a.communication_message_id,a.attempt_no,a.attempt_type,a.status,a.provider,
    a.provider_message_id,a.failure_reason,a.resend_reason,a.attempted_by,a.started_at,a.completed_at,
    CONCAT_WS(' ',u.first_name,u.last_name) attempted_by_name
   FROM communication_message_attempts a LEFT JOIN users u ON u.id=a.attempted_by
   WHERE a.school_id=$1 AND a.communication_message_id=ANY($2::uuid[])
   ORDER BY a.communication_message_id,a.attempt_no
  `,[sid,messages.rows.map(message=>message.id)]);
  const available=await db.query(`
   SELECT r.id result_publication_record_id,pg.id parent_guardian_id,
    CONCAT_WS(' ',pg.first_name,pg.last_name) parent_name,pg.phone,
    COALESCE(pg.is_active,false) is_active,COALESCE(pg.sms_enabled,false) sms_enabled,
    COALESCE(pg.communication_consent,false) communication_consent,
    EXISTS(SELECT 1 FROM communication_messages m WHERE m.result_publication_record_id=r.id
      AND m.parent_guardian_id=pg.id AND m.message_type='PUBLISHED_RESULTS') already_notified
   FROM result_publication_records r
   JOIN learner_guardians lg ON lg.learner_id=r.learner_id
   JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=r.school_id
   WHERE r.publication_id=$1 AND r.school_id=$2
   ORDER BY r.created_at,lg.is_primary DESC,pg.last_name,pg.first_name
  `,[publicationId,sid]);
  const attemptsByMessage=new Map(),recipientsByRecord=new Map();
  for(const attempt of attempts.rows){
   const list=attemptsByMessage.get(attempt.communication_message_id)||[];
   list.push(attempt);attemptsByMessage.set(attempt.communication_message_id,list);
  }
  for(const recipient of available.rows){
   const list=recipientsByRecord.get(recipient.result_publication_record_id)||[];
   const eligible=recipient.is_active&&recipient.sms_enabled&&recipient.communication_consent&&String(recipient.phone||'').trim();
   list.push({...recipient,eligible:Boolean(eligible)});
   recipientsByRecord.set(recipient.result_publication_record_id,list);
  }
  const byRecord=new Map();
  for(const message of messages.rows){
   const list=byRecord.get(message.result_publication_record_id)||[];
   list.push({...message,attempts:attemptsByMessage.get(message.id)||[]});byRecord.set(message.result_publication_record_id,list);
  }
  res.json({publication,records:records.rows.map(record=>({
   ...record,notifications:byRecord.get(record.id)||[],
   available_recipients:recipientsByRecord.get(record.id)||[]
  })),notifications:messages.rows.map(message=>({...message,attempts:attemptsByMessage.get(message.id)||[]}))});
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.post('/:schoolId/result-publications/:publicationId/release',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 let client;
 try{
  const sid=req.params.schoolId,id=req.params.publicationId;
  await ensureResultsCentreSchema();
  await ensureControlledReleaseSchema();
  client=await db.pool.connect();
  await client.query('BEGIN');
  const current=(await client.query('SELECT id,status FROM result_publications WHERE id=$1 AND school_id=$2 FOR UPDATE',[id,sid])).rows[0];
  if(!current)throw Object.assign(new Error('Publication not found.'),{status:404});
  if(current.status!=='STAGED')throw Object.assign(new Error(current.status==='PUBLISHED'?'This publication has already been released.':'This publication cannot be released in its current state.'),{status:409});
  const publication=(await client.query(`UPDATE result_publications
   SET status='PUBLISHED',released_at=now(),released_by=$3
   WHERE id=$1 AND school_id=$2 AND status='STAGED'
   RETURNING id,status,released_at,released_by`,[id,sid,req.user.user_id])).rows[0];
  await client.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'RESULT_PUBLICATION_RELEASED','result_publication',$3,'{}'::jsonb)`,
   [sid,req.user.user_id,id]);
  await client.query('COMMIT');
  res.json({publication,message:'Results released to parents. No SMS was sent; select recipients and send notifications separately.'});
 }catch(e){
  if(client)try{await client.query('ROLLBACK')}catch(rollbackError){console.error('Failed to roll back result release:',rollbackError);}
  res.status(e.status||400).json({error:e.message});
 }finally{client?.release();}
});
router.patch('/:schoolId/result-publications/:publicationId/archive',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const archived=req.body?.archived;
  if(typeof archived!=='boolean')return res.status(400).json({error:'Set archived to true or false.'});
  await ensureResultsCentreSchema();
  await ensurePublicationLifecycleSchema();
  const publication=(await db.query(`
   UPDATE result_publications
   SET archived_at=CASE WHEN $3 THEN COALESCE(archived_at,now()) ELSE NULL END,
       archived_by=CASE WHEN $3 THEN $4::uuid ELSE NULL END
   WHERE id=$1 AND school_id=$2
   RETURNING id,archived_at,archived_by
  `,[req.params.publicationId,req.params.schoolId,archived,req.user.user_id])).rows[0];
  if(!publication)return res.status(404).json({error:'Publication not found.'});
  res.json({publication,message:archived?'Publication archived; all learner and SMS history is retained.':'Publication restored to the class history.'});
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.delete('/:schoolId/result-publications/:publicationId',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 let client;
 try{
  const sid=req.params.schoolId,publicationId=req.params.publicationId;
  await ensureResultsCentreSchema();
  client=await db.pool.connect();
  await client.query('BEGIN');
  const publication=(await client.query(
   'SELECT id FROM result_publications WHERE id=$1 AND school_id=$2 FOR UPDATE',
   [publicationId,sid]
  )).rows[0];
  if(!publication)throw Object.assign(new Error('Publication not found.'),{status:404});
  const pending=Number((await client.query(`
   SELECT COUNT(*)::int count FROM communication_messages m
   WHERE m.school_id=$1 AND (
    m.result_publication_id=$2 OR m.result_publication_record_id IN (
     SELECT r.id FROM result_publication_records r WHERE r.publication_id=$2 AND r.school_id=$1
    )
   ) AND m.status IN ('QUEUED','SENDING')
  `,[sid,publicationId])).rows[0]?.count||0);
  if(pending)throw Object.assign(new Error('Wait for queued or sending SMS to finish before permanently deleting this publication.'),{status:409});
  const records=Number((await client.query(
   'SELECT COUNT(*)::int count FROM result_publication_records WHERE publication_id=$1 AND school_id=$2',
   [publicationId,sid]
  )).rows[0]?.count||0);
  const messages=await client.query(`
   DELETE FROM communication_messages m
   WHERE m.school_id=$1 AND (
    m.result_publication_id=$2 OR m.result_publication_record_id IN (
     SELECT r.id FROM result_publication_records r WHERE r.publication_id=$2 AND r.school_id=$1
    )
   )
  `,[sid,publicationId]);
  await client.query('DELETE FROM result_publications WHERE id=$1 AND school_id=$2',[publicationId,sid]);
  await client.query('COMMIT');
  res.json({
   ok:true,id:publicationId,deleted_learners:records,deleted_notifications:messages.rowCount,
   message:'Publication, learner result snapshots, and associated SMS history were permanently deleted. Sent SMS cannot be recalled.'
  });
 }catch(e){
  if(client)try{await client.query('ROLLBACK')}catch(rollbackError){console.error('Failed to roll back publication deletion:',rollbackError);}
  res.status(e.status||400).json({error:e.message});
 }finally{client?.release();}
});
router.post('/:schoolId/result-publications/:publicationId/withdraw',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  await ensureResultsCentreSchema();
  await ensurePublicationLifecycleSchema();
  const publication=(await db.query(`
   UPDATE result_publications SET status='WITHDRAWN'
   WHERE id=$1 AND school_id=$2 AND status='PUBLISHED'
   RETURNING id,status
  `,[req.params.publicationId,req.params.schoolId])).rows[0];
  if(!publication){
   const exists=(await db.query('SELECT status FROM result_publications WHERE id=$1 AND school_id=$2',[req.params.publicationId,req.params.schoolId])).rows[0];
   if(!exists)return res.status(404).json({error:'Publication not found.'});
   return res.status(409).json({error:exists.status==='WITHDRAWN'?'Publication is already withdrawn.':'Publication cannot be withdrawn in its current state.'});
  }
  res.json({publication,message:'Publication withdrawn. Existing learner records and sent-message history are retained; delivered SMS cannot be recalled.'});
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.post('/:schoolId/result-publications/:publicationId/notifications',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,publicationId=req.params.publicationId;
  await ensureResultsCentreSchema();
  const publication=(await db.query(
   'SELECT * FROM result_publications WHERE id=$1 AND school_id=$2',[publicationId,sid]
  )).rows[0];
  if(!publication)return res.status(404).json({error:'Publication not found.'});
  if(publication.status!=='PUBLISHED')return res.status(409).json({error:publication.status==='STAGED'?'Release this staged publication before sending parent notifications.':'This publication was withdrawn; parent notifications cannot be sent or retried.'});
  const deliveryConfiguration=smsDeliveryConfiguration();
  if(!deliveryConfiguration.configured)
   return res.status(503).json({error:deliveryConfiguration.provider==='INFOBIP'
    ?'Infobip is not fully configured. Set its HTTPS base URL and API key; in trial mode, add your verified recipient numbers to SMS_INFOBIP_TRIAL_RECIPIENTS.'
    :'SMS delivery is not configured. Add provider credentials to the server before sending notifications.'});
  const retryFailedOnly=req.body?.retry_failed_only===true;
  const notificationId=String(req.body?.notification_id||'');
  const resend=req.body?.resend===true;
  if(notificationId&&resend){
   const resendReason=String(req.body?.resend_reason||'').trim();
   if(resendReason.length<5||resendReason.length>500)
    return res.status(400).json({error:'Provide a resend reason between 5 and 500 characters.'});
  }else if(notificationId&&!retryFailedOnly)
   return res.status(400).json({error:'Set retry_failed_only to true to retry one failed notification, or provide an explicit resend reason.'});
  if(retryFailedOnly&&!notificationId)
   return res.status(400).json({error:'Select one failed notification to retry.'});
  if(req.body?.recipient_phone===undefined&&!notificationId){
   const selections=req.body?.recipient_selections;
   const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
   if(!Array.isArray(selections)||!selections.length||selections.length>1000||
      selections.some(item=>!uuid.test(String(item?.record_id||''))||!uuid.test(String(item?.parent_guardian_id||''))))
    return res.status(400).json({error:'Select at least one valid learner and consenting guardian from the publication details.'});
   const keys=selections.map(item=>`${item.record_id}:${item.parent_guardian_id}`);
   if(new Set(keys).size!==keys.length)return res.status(400).json({error:'A guardian notification was selected more than once.'});
  }
  if(req.body?.recipient_phone!==undefined){
   const recipientPhone=normalizePublicationRecipientPhone(req.body.recipient_phone);
   const recordId=String(req.body?.record_id||'');
   if(!recipientPhone)return res.status(400).json({error:'Enter a valid phone number, such as 0712345678 or +254712345678.'});
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recordId))
    return res.status(400).json({error:'Select a learner from this publication.'});
   if(req.body?.consent_confirmed!==true)
    return res.status(400).json({error:'Confirm that this parent/guardian has agreed to receive the learner’s results by SMS.'});
   const record=(await db.query(`
    SELECT id,learner_id,result_snapshot FROM result_publication_records
    WHERE id=$1 AND publication_id=$2 AND school_id=$3
   `,[recordId,publicationId,sid])).rows[0];
   if(!record)return res.status(404).json({error:'The selected learner is not part of this publication.'});
   const matchingGuardianNotifications=(await db.query(`
    SELECT pg.phone FROM communication_messages m
    JOIN parent_guardians pg ON pg.id=m.parent_guardian_id
    WHERE m.result_publication_record_id=$1 AND m.school_id=$2
      AND m.message_type='PUBLISHED_RESULTS'
   `,[record.id,sid])).rows;
   if(matchingGuardianNotifications.some(row=>normalizePublicationRecipientPhone(row.phone)===recipientPhone))
    return res.status(409).json({error:'This parent number already has a notification for this learner. Review or retry that existing notification instead.'});
   const report=record.result_snapshot||{},learnerName=report.learner_name||'Learner';
   const assessmentName=report.assessment_name?String(report.assessment_name):'';
   const marksSummary=assessmentName&&Array.isArray(report.subjects)
    ?report.subjects.map(x=>`${x.subject_name}:${x.percent==null?'—':Number(x.percent).toFixed(1)+'%'}`).join(', ')
    :'';
   const message=assessmentName
    ?`${report.school_name||'School'}: ${learnerName} ${assessmentName} results. ${marksSummary?('Marks: '+marksSummary+'. '):''}Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}%.`
    :`${report.school_name||'School'}: ${learnerName} ${report.term_name||'term'} results. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}, grade ${report.overall_grade||'—'}. Log in to view the full report.`;
   const trial=infobipTrialConfiguration();
   if(deliveryConfiguration.provider==='INFOBIP'&&trial.trialMode&&
      !trial.recipients.some(phone=>normalizePublicationRecipientPhone(phone)===recipientPhone))
    return res.status(400).json({error:'This number is not in the configured Infobip trial verified-number list.'});
   let attemptType='INITIAL';
   let messageRow=(await db.query(`
    INSERT INTO communication_messages(
     school_id,learner_id,recipient_phone,recipient_consent_confirmed,channel,message_type,body,status,provider,
     created_by,academic_year_id,term_id,result_publication_id,result_publication_record_id,assessment_id
    ) VALUES($1,$2,$3,true,'SMS','PUBLISHED_RESULTS',$4,'SENDING',$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT DO NOTHING RETURNING id
   `,[sid,record.learner_id,recipientPhone,message,process.env.SMS_PROVIDER||'UNCONFIGURED',
      req.user.user_id,publication.academic_year_id,publication.term_id,publication.id,record.id,publication.assessment_id||null])).rows[0];
   if(!messageRow){
    const existing=(await db.query(`
     SELECT status FROM communication_messages
     WHERE result_publication_record_id=$1 AND recipient_phone=$2
       AND message_type='PUBLISHED_RESULTS' LIMIT 1
    `,[record.id,recipientPhone])).rows[0];
    if(existing?.status==='FAILED'){
     attemptType='RETRY';
     messageRow=(await db.query(`
      UPDATE communication_messages SET status='SENDING',body=$3,failure_reason=NULL,
       provider=COALESCE(NULLIF($4,''),provider),recipient_consent_confirmed=true
      WHERE result_publication_record_id=$1 AND recipient_phone=$2 AND status='FAILED'
      RETURNING id
     `,[record.id,recipientPhone,message,process.env.SMS_PROVIDER||'UNCONFIGURED'])).rows[0];
    }
    if(!messageRow)return res.status(409).json({error:'A notification to this number already exists for this learner and publication.'});
   }
   const attempt=await startNotificationAttempt(sid,messageRow.id,req.user.user_id,attemptType,process.env.SMS_PROVIDER||'UNCONFIGURED');
   let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',failure=null,providerMessageId=null;
   try{
    const delivery=await deliverSms({phone:recipientPhone,message,school_id:sid,learner_id:record.learner_id});
    status=delivery.status;provider=delivery.provider||provider;providerMessageId=delivery.providerMessageId||null;
   }catch(e){status='FAILED';failure=e.message;}
   await db.query(`
    UPDATE communication_messages SET status=$2,provider=$3,failure_reason=$4,
     provider_message_id=COALESCE($5,provider_message_id),
     sent_at=CASE WHEN $2 IN ('SENT','QUEUED') THEN now() ELSE NULL END
    WHERE id=$1
   `,[messageRow.id,status,provider,failure,providerMessageId]);
   await finishNotificationAttempt(sid,attempt.id,{status,provider,providerMessageId,failure});
   return res.json({
    publication_id:publicationId,learner_id:record.learner_id,phone:recipientPhone,
    sent:status==='SENT'?1:0,queued:status==='QUEUED'?1:0,failed:status==='FAILED'?1:0,skipped:0,
    message:failure||'Result notification attempted for the selected learner.'
   });
  }
  let notificationTarget=null;
  if(notificationId){
   notificationTarget=(await db.query(`
    SELECT m.status,COALESCE(m.recipient_phone,pg.phone) recipient_phone,m.learner_id,
     m.parent_guardian_id,m.result_publication_record_id,m.body,
     COALESCE(pg.is_active,false) parent_active,COALESCE(pg.sms_enabled,false) sms_enabled,
     COALESCE(pg.communication_consent,false) communication_consent
    FROM communication_messages m
    LEFT JOIN parent_guardians pg ON pg.id=m.parent_guardian_id AND pg.school_id=m.school_id
    WHERE m.id=$1 AND m.result_publication_id=$2 AND m.school_id=$3 AND m.message_type='PUBLISHED_RESULTS'
   `,[notificationId,publicationId,sid])).rows[0];
   if(!notificationTarget)return res.status(404).json({error:'Notification not found for this publication.'});
   if(resend){
    if(!['SENT','FAILED'].includes(notificationTarget.status))return res.status(409).json({error:'Only completed or failed notifications can be explicitly resent.'});
   }else if(notificationTarget.status!=='FAILED')return res.status(409).json({error:'Only failed notifications can be retried.'});
   if(notificationTarget.parent_guardian_id&&(!notificationTarget.parent_active||!notificationTarget.sms_enabled||!notificationTarget.communication_consent))
    return res.status(409).json({error:'This guardian is no longer active or has withdrawn SMS consent. No notification was sent.'});
   if(!notificationTarget.recipient_phone)return res.status(409).json({error:'This notification no longer has a deliverable phone number.'});
   if(notificationTarget.recipient_phone){
    const claimed=(await db.query(`
     UPDATE communication_messages SET status='SENDING',failure_reason=NULL,
      provider=COALESCE(NULLIF($2,''),provider)
     WHERE id=$1 AND status=$3 RETURNING id
    `,[notificationId,process.env.SMS_PROVIDER||'UNCONFIGURED',notificationTarget.status])).rows[0];
    if(!claimed)return res.status(409).json({error:'This notification is already being retried or is no longer failed.'});
    const attempt=await startNotificationAttempt(sid,notificationId,req.user.user_id,resend?'RESEND':'RETRY',process.env.SMS_PROVIDER||'UNCONFIGURED',resend?String(req.body.resend_reason).trim():null);
    let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',failure=null,providerMessageId=null;
    try{
     const delivery=await deliverSms({phone:notificationTarget.recipient_phone,message:notificationTarget.body,school_id:sid,learner_id:notificationTarget.learner_id});
     status=delivery.status;provider=delivery.provider||provider;providerMessageId=delivery.providerMessageId||null;
    }catch(e){status='FAILED';failure=e.message;}
    await db.query(`
     UPDATE communication_messages SET status=$2,provider=$3,failure_reason=$4,
      provider_message_id=COALESCE($5,provider_message_id),
      sent_at=CASE WHEN $2 IN ('SENT','QUEUED') THEN now() ELSE NULL END WHERE id=$1
    `,[notificationId,status,provider,failure,providerMessageId]);
    await finishNotificationAttempt(sid,attempt.id,{status,provider,providerMessageId,failure});
    return res.json({
     publication_id:publicationId,phone:notificationTarget.recipient_phone,
     sent:status==='SENT'?1:0,queued:status==='QUEUED'?1:0,failed:status==='FAILED'?1:0,skipped:0,
     attempt_no:attempt.attempt_no,message:failure||(resend?'Notification resend completed.':'Failed notification retry completed.')
    });
   }
  }
  let selectedRecipients=[];
  if(!notificationId){
   const selections=req.body.recipient_selections;
   const valid=await db.query(`
    SELECT r.id record_id,pg.id parent_guardian_id,pg.phone,
     COALESCE(pg.is_active,false) is_active,COALESCE(pg.sms_enabled,false) sms_enabled,
     COALESCE(pg.communication_consent,false) communication_consent
    FROM unnest($3::uuid[],$4::uuid[]) AS selection(record_id,parent_guardian_id)
    JOIN result_publication_records r ON r.id=selection.record_id
      AND r.publication_id=$1 AND r.school_id=$2
    JOIN learner_guardians lg ON lg.learner_id=r.learner_id
      AND lg.parent_guardian_id=selection.parent_guardian_id
    JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=$2
   `,[publicationId,sid,selections.map(item=>String(item.record_id)),selections.map(item=>String(item.parent_guardian_id))]);
   if(valid.rows.length!==selections.length)return res.status(400).json({error:'One or more selected guardians are not linked to the selected publication learners.'});
   const ineligible=valid.rows.filter(row=>!row.is_active||!row.sms_enabled||!row.communication_consent||!String(row.phone||'').trim());
   if(ineligible.length)return res.status(409).json({error:'A selected guardian is no longer active, has no phone, or has not consented to SMS. Refresh the publication details.'});
   selectedRecipients=valid.rows;
  }
  const records=(await db.query(`
   SELECT id,learner_id,result_snapshot FROM result_publication_records
   WHERE publication_id=$1 AND school_id=$2
    AND ($3::uuid IS NULL OR id=$3)
   ORDER BY created_at,id
  `,[publicationId,sid,notificationId?notificationTarget.result_publication_record_id||null:null])).rows;
  const selectedByRecord=new Map();
  for(const recipient of selectedRecipients){
   const list=selectedByRecord.get(recipient.record_id)||[];
   list.push(recipient);selectedByRecord.set(recipient.record_id,list);
  }
  let sent=0,queued=0,failed=0,skipped=0;
  const details=[];
  for(const record of records){
   const guardians=notificationId&&notificationTarget.parent_guardian_id
    ?(await db.query(`
     SELECT pg.id,pg.first_name,pg.last_name,pg.phone,pg.is_active is_active,
      pg.sms_enabled sms_enabled,pg.communication_consent communication_consent
     FROM parent_guardians pg
     WHERE pg.school_id=$1 AND pg.id=$2
    `,[sid,notificationTarget.parent_guardian_id])).rows
    :(selectedByRecord.get(record.id)||[]);
   if(!notificationId&&!guardians.length)continue;
   const eligibleGuardians=notificationId?guardians:(guardians.filter(guardian=>guardian.is_active&&guardian.sms_enabled&&guardian.communication_consent&&String(guardian.phone||'').trim()));
   if(!eligibleGuardians.length){skipped++;continue;}
   const report=record.result_snapshot||{},learnerName=report.learner_name||'Learner';
   const assessmentName=report.assessment_name?String(report.assessment_name):'';
   const marksSummary=assessmentName&&Array.isArray(report.subjects)?report.subjects.map(x=>`${x.subject_name}:${x.percent==null?'—':Number(x.percent).toFixed(1)+'%'}`).join(', '):'';
   const defaultMessage=assessmentName
    ?`${report.school_name||'School'}: ${learnerName} ${assessmentName} results. ${marksSummary?('Marks: '+marksSummary+'. '):''}Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}%.`
    :`${report.school_name||'School'}: ${learnerName} ${report.term_name||'term'} results. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}, grade ${report.overall_grade||'—'}. Log in to view the full report.`;
   const message=String(req.body?.message_template||defaultMessage)
    .replaceAll('{learner}',learnerName)
    .replaceAll('{average}',report.overall_average==null?'—':Number(report.overall_average).toFixed(2))
    .replaceAll('{grade}',report.overall_grade||'—');
   for(const guardian of eligibleGuardians){
    const trial=infobipTrialConfiguration();
    if(deliveryConfiguration.provider==='INFOBIP'&&trial.trialMode&&
       !trial.recipients.includes(normalizedPhone(guardian.phone))){
      skipped++;
      details.push({learner_id:record.learner_id,learner:learnerName,parent:guardian.name||`${guardian.first_name||''} ${guardian.last_name||''}`.trim(),phone:guardian.phone,status:'SKIPPED',reason:'Recipient is not in the configured Infobip trial verified-number list.'});
      continue;
    }
    let existing=(await db.query(`
     SELECT id,status FROM communication_messages
     WHERE result_publication_record_id=$1 AND parent_guardian_id=$2
       AND message_type='PUBLISHED_RESULTS' LIMIT 1
    `,[record.id,guardian.id])).rows[0];
    if(notificationId&&existing?.id!==notificationId){skipped++;continue;}
    if(notificationId&&(!retryFailedOnly||existing?.status!=='FAILED')){skipped++;continue;}
    if(!notificationId&&existing){skipped++;continue;}
    let messageId=existing?.id;
    if(!existing){
     const pubAssessmentId=publication.assessment_id||null;
     const inserted=await db.query(`
      INSERT INTO communication_messages(
       school_id,learner_id,parent_guardian_id,channel,message_type,body,status,provider,
       created_by,academic_year_id,term_id,result_publication_id,result_publication_record_id${pubAssessmentId?',assessment_id':''}
      ) VALUES($1,$2,$3,'SMS','PUBLISHED_RESULTS',$4,'SENDING',$5,$6,$7,$8,$9,$10${pubAssessmentId?',$11':''})
      ON CONFLICT DO NOTHING RETURNING id
     `,[sid,record.learner_id,guardian.id,message,process.env.SMS_PROVIDER||'UNCONFIGURED',
       req.user.user_id,publication.academic_year_id,publication.term_id,publication.id,record.id,...(pubAssessmentId?[pubAssessmentId]:[])]);
     messageId=inserted.rows[0]?.id;
     if(!messageId){skipped++;continue;}
    }
    const attempt=await startNotificationAttempt(sid,messageId,req.user.user_id,'INITIAL',process.env.SMS_PROVIDER||'UNCONFIGURED');
    let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',failure=null,providerMessageId=null;
    try{
     const delivery=await deliverSms({phone:guardian.phone,message,school_id:sid,learner_id:record.learner_id});
     status=delivery.status;provider=delivery.provider||provider;providerMessageId=delivery.providerMessageId||null;
    }catch(e){status='FAILED';failure=e.message;}
    await db.query(`
     UPDATE communication_messages SET status=$2,provider=$3,failure_reason=$4,
       provider_message_id=COALESCE($5,provider_message_id),
       sent_at=CASE WHEN $2 IN ('SENT','QUEUED') THEN now() ELSE NULL END WHERE id=$1
    `,[messageId,status,provider,failure,providerMessageId]);
    await finishNotificationAttempt(sid,attempt.id,{status,provider,providerMessageId,failure});
    if(status==='SENT')sent++;else if(status==='QUEUED')queued++;else failed++;
    details.push({
     learner_id:record.learner_id,learner:learnerName,
     parent:`${guardian.first_name||''} ${guardian.last_name||''}`.trim(),
     phone:guardian.phone,status,failure_reason:failure
    });
   }
  }
  res.json({
   publication_id:publicationId,sent,queued,failed,skipped,details,
   message:retryFailedOnly?'Failed notifications retry completed.':'Notification delivery attempted; published results remain saved regardless of SMS status.'
  });
 }catch(e){
  if(e.code==='42P01'||e.code==='42703')return res.status(503).json({error:'Apply database migrations 021_parent_publish_and_duplicate_guard.sql and 022_results_publication_centre.sql before sending notifications.'});
  res.status(e.status||400).json({error:e.message});
 }
});
router.post('/:schoolId/publish-grade-results',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{try{const sid=req.params.schoolId,b=req.body||{};if(!b.academic_year_id||!b.term_id||!b.level_id)return res.status(400).json({error:'Academic year, term and grade are required'});const learners=(await db.query(`SELECT DISTINCT l.id,l.first_name,l.middle_name,l.last_name FROM learner_enrollments e JOIN learners l ON l.id=e.learner_id JOIN classes c ON c.id=e.class_id WHERE e.school_id=$1 AND e.academic_year_id=$2 AND c.school_level_id=$3 AND COALESCE(e.status,'ACTIVE')='ACTIVE'`,[sid,b.academic_year_id,b.level_id])).rows;let queued=0,skipped=0,failed=0;for(const l of learners){const report=await buildTermReport(sid,l.id,b.academic_year_id,b.term_id);if(!report){skipped++;continue}const guardians=(await db.query(`SELECT pg.id,pg.phone FROM parent_guardians pg JOIN learner_guardians lg ON lg.parent_guardian_id=pg.id WHERE pg.school_id=$1 AND lg.learner_id=$2 AND pg.is_active AND pg.sms_enabled AND pg.communication_consent AND COALESCE(trim(pg.phone),'')<>''`,[sid,l.id])).rows;if(!guardians.length){skipped++;continue}const subjectSummary=(report.subjects||[]).map(x=>`${x.subject_code||x.subject_name}:${x.average==null?'—':Number(x.average).toFixed(1)}${x.grade?'/'+x.grade:''}`).join(', ');const body=String(b.message_template||`${report.school_name}: ${report.learner_name} ${report.term_name||'term'} results. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}, grade ${report.overall_grade||'—'}. Marks: ${subjectSummary||'See portal for full report.'}`).replaceAll('{learner}',report.learner_name).replaceAll('{average}',report.overall_average==null?'—':Number(report.overall_average).toFixed(2)).replaceAll('{grade}',report.overall_grade||'—').replaceAll('{marks}',subjectSummary);for(const g of guardians){let status='QUEUED',provider=process.env.SMS_PROVIDER||'UNCONFIGURED',reason=null;try{const d=await deliverSms({phone:g.phone,message:body,school_id:sid,learner_id:l.id});status=d.status;provider=d.provider;}catch(e){reason=e.message;status='FAILED';failed++;}await db.query(`INSERT INTO communication_messages(school_id,learner_id,parent_guardian_id,channel,message_type,body,status,provider,failure_reason,created_by,sent_at) VALUES($1,$2,$3,'SMS','PUBLISHED_RESULTS',$4,$5,$6,$7,$8,CASE WHEN $5='SENT' THEN now() ELSE NULL END)`,[sid,l.id,g.id,body,status,provider,reason,req.user.user_id]);if(status==='SENT'||status==='QUEUED')queued++;}}res.status(201).json({learners:learners.length,queued,skipped,failed,message:(String(process.env.SMS_PROVIDER||'').toUpperCase()==='TOPMEDIA'&&process.env.SMS_TOPMEDIA_API_KEY)?'Results sent through TopMediaSMS.':(String(process.env.SMS_PROVIDER||'').toUpperCase()==='AFRICASTALKING'&&process.env.SMS_AFRICA_TALKING_API_KEY)?"Results sent through Africa's Talking SMS.":(process.env.SMS_WEBHOOK_URL?'Results sent through the configured SMS webhook.':'Results queued safely; configure an SMS provider for live delivery.')});}catch(e){res.status(400).json({error:e.message})}});
router.get('/:schoolId/publication-class-overview',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 try{
  const sid=req.params.schoolId,yearId=String(req.query.academic_year_id||''),termId=String(req.query.term_id||'');
  const assessmentIds=publicationIds(req.query.assessment_ids);
  const assessmentId=String(req.query.assessment_id||assessmentIds[0]||'');
  if(assessmentId&&!assessmentIds.includes(assessmentId))assessmentIds.unshift(assessmentId);
  await ensureResultsCentreSchema();
  await ensureControlledReleaseSchema();
  await validatePublicationScope(sid,yearId,termId,[],[]);
  if(assessmentIds.length){
   await ensureAssessmentPublishSchema();
   if(assessmentIds.length>1000)return res.status(400).json({error:'Too many assessments were selected.'});
   const assessments=(await db.query('SELECT id FROM assessments WHERE id=ANY($1::uuid[]) AND school_id=$2 AND academic_year_id=$3 AND term_id=$4',[assessmentIds,sid,yearId,termId])).rows;
   if(assessments.length!==new Set(assessmentIds).size)return res.status(404).json({error:'One or more selected assessments were not found for this year and term.'});
   const q=await db.query(`
    SELECT c.id class_id,c.name class_name,c.stream,lv.name level_name,
     COUNT(DISTINCT l.id)::int learners,
     COUNT(DISTINCT m.learner_id)::int learners_with_results,
     1::int assessments_used,
     COUNT(DISTINCT pgr.learner_id) FILTER(WHERE rp.status='PUBLISHED')::int results_published,
     COUNT(DISTINCT pgr.learner_id) FILTER(WHERE rp.status='STAGED')::int results_staged,
     COUNT(DISTINCT pg.id)::int eligible_parents
    FROM classes c
    LEFT JOIN school_levels lv ON lv.id=c.school_level_id
    LEFT JOIN learner_enrollments e ON e.class_id=c.id AND e.school_id=c.school_id AND e.academic_year_id=$2 AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED')
    LEFT JOIN learners l ON l.id=e.learner_id AND l.school_id=c.school_id AND COALESCE(l.is_active,true)=true
    LEFT JOIN marks m ON m.learner_id=e.learner_id AND m.class_id=c.id AND m.school_id=c.school_id AND m.academic_year_id=e.academic_year_id AND m.term_id=$3 AND m.assessment_id=ANY($4::uuid[]) AND m.mark IS NOT NULL
    LEFT JOIN result_publication_records pgr ON pgr.learner_id=e.learner_id AND pgr.class_id=c.id AND pgr.school_id=c.school_id AND pgr.academic_year_id=e.academic_year_id AND pgr.term_id=$3 AND pgr.assessment_id=$5
    LEFT JOIN result_publications rp ON rp.id=pgr.publication_id AND rp.school_id=pgr.school_id
    LEFT JOIN learner_guardians lg ON lg.learner_id=e.learner_id
    LEFT JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=c.school_id AND COALESCE(pg.is_active,false)=true AND COALESCE(pg.sms_enabled,false)=true AND COALESCE(pg.communication_consent,false)=true AND COALESCE(trim(pg.phone),'')<>''
    WHERE c.school_id=$1 AND COALESCE(c.is_active,true)=true
    GROUP BY c.id,lv.id,lv.name,lv.sort_order
    ORDER BY lv.sort_order,c.name,c.stream`,[sid,yearId,termId,assessmentIds,assessmentId]);
   return res.json({academic_year_id:yearId,term_id:termId,assessment_id:assessmentId,classes:q.rows});
  }
  const q=await db.query(`
   SELECT c.id class_id,c.name class_name,c.stream,lv.name level_name,
    COUNT(DISTINCT l.id)::int learners,
    COUNT(DISTINCT m.learner_id)::int learners_with_results,
    COUNT(DISTINCT a.id)::int assessments_used,
    COUNT(DISTINCT pgr.learner_id) FILTER(WHERE rp.status='PUBLISHED')::int results_published,
    COUNT(DISTINCT pgr.learner_id) FILTER(WHERE rp.status='STAGED')::int results_staged,
    COUNT(DISTINCT pg.id)::int eligible_parents
   FROM classes c
   LEFT JOIN school_levels lv ON lv.id=c.school_level_id
   LEFT JOIN learner_enrollments e ON e.class_id=c.id AND e.school_id=c.school_id AND e.academic_year_id=$2 AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED')
   LEFT JOIN learners l ON l.id=e.learner_id AND l.school_id=c.school_id AND COALESCE(l.is_active,true)=true
   LEFT JOIN marks m ON m.learner_id=e.learner_id AND m.school_id=c.school_id AND m.academic_year_id=e.academic_year_id AND m.term_id=$3 AND m.mark IS NOT NULL
   LEFT JOIN assessments a ON a.id=m.assessment_id AND a.school_id=c.school_id
   LEFT JOIN result_publication_records pgr ON pgr.learner_id=e.learner_id AND pgr.school_id=c.school_id AND pgr.academic_year_id=e.academic_year_id AND pgr.term_id=$3 AND pgr.assessment_id IS NULL
   LEFT JOIN result_publications rp ON rp.id=pgr.publication_id AND rp.school_id=pgr.school_id
   LEFT JOIN learner_guardians lg ON lg.learner_id=e.learner_id
   LEFT JOIN parent_guardians pg ON pg.id=lg.parent_guardian_id AND pg.school_id=c.school_id AND COALESCE(pg.is_active,false)=true AND COALESCE(pg.sms_enabled,false)=true AND COALESCE(pg.communication_consent,false)=true AND COALESCE(trim(pg.phone),'')<>''
   WHERE c.school_id=$1 AND COALESCE(c.is_active,true)=true
   GROUP BY c.id,lv.id,lv.name,lv.sort_order
   ORDER BY lv.sort_order,c.name,c.stream`,[sid,yearId,termId]);
  res.json({academic_year_id:yearId,term_id:termId,classes:q.rows});
 }catch(e){res.status(e.status||400).json({error:e.message})}
});
router.post('/:schoolId/publication-assessment',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{
 let client;
 try{
  const sid=req.params.schoolId,b=req.body||{};
  const yearId=String(b.academic_year_id||''),termId=String(b.term_id||''),classIds=publicationIds(b.class_ids);
  const assessmentIds=publicationIds(b.assessment_ids);
  const assessmentId=String(b.assessment_id||assessmentIds[0]||'');
  if(assessmentId&&!assessmentIds.includes(assessmentId))assessmentIds.unshift(assessmentId);
  await ensureResultsCentreSchema();
  await ensureAssessmentPublishSchema();
  await ensureControlledReleaseSchema();
  await validatePublicationScope(sid,yearId,termId,[],classIds);
  if(!assessmentId)return res.status(400).json({error:'Select an assessment to publish.'});
  if(assessmentIds.length>1000)return res.status(400).json({error:'Too many assessments were selected.'});
  if(!classIds.length)return res.status(400).json({error:'Select at least one class.'});
  const assessments=(await db.query('SELECT id,assessment_type,name FROM assessments WHERE id=ANY($1::uuid[]) AND school_id=$2 AND academic_year_id=$3 AND term_id=$4',[assessmentIds,sid,yearId,termId])).rows;
  if(assessments.length!==new Set(assessmentIds).size)return res.status(404).json({error:'One or more selected assessments were not found for this year and term.'});
  if(!areAssessmentGroupCompatible(assessments))
   return res.status(400).json({error:'Selected assessment records must belong to one assessment type and name.'});
  const learners=(await db.query(`
   SELECT DISTINCT l.id,l.first_name,l.middle_name,l.last_name,m.class_id
   FROM marks m JOIN learners l ON l.id=m.learner_id AND l.school_id=m.school_id
   JOIN classes c ON c.id=m.class_id AND c.school_id=m.school_id
   WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.assessment_id=ANY($4::uuid[]) AND m.mark IS NOT NULL
    AND c.id=ANY($5::uuid[]) AND COALESCE(l.is_active,true)=true
   ORDER BY l.last_name,l.first_name`,[sid,yearId,termId,assessmentIds,classIds])).rows;
   const requestedIds=publicationIds(b.learner_ids);
   if(!requestedIds.length||requestedIds.length>500)
    return res.status(400).json({error:'Select between 1 and 500 learners from the preview before staging results.'});
   if(new Set(requestedIds).size!==requestedIds.length)
    return res.status(400).json({error:'A learner was selected more than once.'});
   const learnerById=new Map(learners.map(learner=>[String(learner.id),learner]));
   const outsideScope=requestedIds.filter(id=>!learnerById.has(id));
   if(outsideScope.length)return res.status(409).json({error:'One or more selected learners have no saved marks in the selected assessment and class audience.',unavailable:outsideScope});
   const prepared=[],unavailable=[];
   for(const learnerId of requestedIds){
    const learner=learnerById.get(learnerId);
   const exists=await db.query('SELECT 1 FROM result_publication_records WHERE school_id=$1 AND learner_id=$2 AND academic_year_id=$3 AND term_id=$4 AND assessment_id=$5 LIMIT 1',[sid,learner.id,yearId,termId,assessmentId]);
    if(exists.rowCount){unavailable.push({learner_id:learner.id,reason:'This assessment is already staged or published for this learner.'});continue;}
   const snapshot=await assessmentResultSnapshot(sid,learner.id,yearId,termId,assessmentId,assessmentIds);
    if(!snapshot){unavailable.push({learner_id:learner.id,reason:'No official saved marks are available for this assessment.'});continue;}
   prepared.push({learner,snapshot});
  }
   if(unavailable.length)return res.status(409).json({error:'One or more selected learners cannot be staged. No results were staged.',unavailable});
   if(!prepared.length)return res.status(409).json({error:'No selected assessment results are ready to stage.'});
  client=await db.pool.connect();
  await client.query('BEGIN');
  const publication=(await client.query(`
    INSERT INTO result_publications(school_id,academic_year_id,term_id,assessment_id,audience_scope,level_ids,class_ids,learner_count,created_by,status)
    VALUES($1,$2,$3,$4,'SELECTED','{}',$5::uuid[],$6,$7,'STAGED')
    RETURNING id,school_id,academic_year_id,term_id,assessment_id,audience_scope,level_ids,class_ids,status,learner_count,created_at`,[sid,yearId,termId,assessmentId,classIds,prepared.length,req.user.user_id])).rows[0];
  let published=0;
  for(const item of prepared){
   const inserted=await client.query(`
    INSERT INTO result_publication_records(publication_id,school_id,academic_year_id,term_id,assessment_id,class_id,learner_id,result_snapshot)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
    ON CONFLICT DO NOTHING RETURNING id`,[publication.id,sid,yearId,termId,assessmentId,item.learner.class_id,item.learner.id,JSON.stringify(item.snapshot)]);
   published+=inserted.rowCount;
  }
  if(!published){await client.query('ROLLBACK');return res.status(409).json({error:'A concurrent request staged these learners first. Refresh the preview before continuing.'});}
  await client.query('UPDATE result_publications SET learner_count=$2 WHERE id=$1',[publication.id,published]);
  await client.query(`INSERT INTO audit_log(school_id,user_id,action,entity_type,entity_id,details)
   VALUES($1,$2,'RESULT_PUBLICATION_STAGED','result_publication',$3,$4::jsonb)`,
   [sid,req.user.user_id,publication.id,JSON.stringify({learners:published,assessment_id:assessmentId})]);
  await client.query('COMMIT');
  res.status(201).json({publication:{...publication,learner_count:published},published,skipped:0,message:'Assessment results are staged for review. They are not released to parents and no SMS has been sent.'});
 }catch(e){
  if(client)try{await client.query('ROLLBACK')}catch(rollbackError){console.error('Failed to roll back assessment publication transaction:',rollbackError);}
  if(e.code==='42P01'||e.code==='42703')return res.status(503).json({error:'Apply database migration 036_publish_per_assessment.sql before publishing per assessment.'});
  res.status(e.status||400).json({error:e.message});
 }finally{client?.release();}
});
// Subject-level descriptive analytics. Official merit and report calculations remain separate.
router.get('/:schoolId/analytics/subjects',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER','TEACHER'),async(req,res)=>{
 let stage='authorization';
 try{
  const sid=req.params.schoolId;
  let {academic_year_id:y,term_id:t,level_id:level,class_id:cls,teacher_id:teacherId,assessment_id:assessmentId}=req.query;
  if(!y||!t)return res.status(400).json({error:'Academic year and term are required'});
  if(req.user.role==='TEACHER'){
   const own=(await db.query(`SELECT id FROM teachers WHERE school_id=$1::uuid AND user_id=$2::uuid AND COALESCE(is_active,true)=true LIMIT 1`,[sid,req.user.user_id])).rows[0];
   if(!own)return res.status(403).json({error:'No active teacher profile is linked to this account.'});
   teacherId=own.id;
  }
  if(req.user.role==='CLASS_TEACHER'){
   const own=(await db.query(`SELECT cta.class_id FROM class_teacher_assignments cta JOIN teachers th ON th.id=cta.teacher_id WHERE cta.school_id=$1::uuid AND th.user_id=$2::uuid AND cta.academic_year_id=$3::uuid AND ($4::uuid IS NULL OR cta.class_id=$4::uuid) ORDER BY cta.created_at DESC LIMIT 1`,[sid,req.user.user_id,y,cls||null])).rows[0];
   if(!own)return res.status(403).json({error:'No active Class Teacher assignment found for this academic year.'});
   cls=own.class_id;
  }
  stage='academic term lookup';
  const term=(await db.query(`SELECT id,academic_year_id FROM terms WHERE id=$1::uuid AND school_id=$2::uuid`,[t,sid])).rows[0];
  if(!term||String(term.academic_year_id)!==String(y))return res.status(404).json({error:'The selected term does not belong to this academic year.'});
  const classParams=[sid];
  let classFilter='';
  if(level){classParams.push(level);classFilter+=` AND c.school_level_id=$${classParams.length}::uuid`;}
  if(cls){classParams.push(cls);classFilter+=` AND c.id=$${classParams.length}::uuid`;}
  if(req.user.role==='TEACHER'){
   classParams.push(teacherId);
   const teacherParam=classParams.length;
   classParams.push(y);
   const yearParam=classParams.length;
   classParams.push(t);
   const termParam=classParams.length;
   classFilter+=` AND EXISTS(SELECT 1 FROM teacher_subject_assignments tsa WHERE tsa.school_id=c.school_id AND tsa.class_id=c.id AND tsa.teacher_id=$${teacherParam}::uuid AND tsa.academic_year_id=$${yearParam}::uuid AND (tsa.term_id=$${termParam}::uuid OR tsa.term_id IS NULL) AND COALESCE(tsa.is_active,true)=true)`;
  }
  stage='class scope lookup';
  const classes=(await db.query(`SELECT c.id,c.name,c.stream,c.school_level_id,sl.name level_name,sl.school_section_id section_id
   FROM classes c LEFT JOIN school_levels sl ON sl.id=c.school_level_id
   WHERE c.school_id=$1::uuid AND COALESCE(c.is_active,true)=true${classFilter} ORDER BY sl.sort_order,c.name,c.stream`,classParams)).rows;
  if(cls&&!classes.length)return res.status(404).json({error:'The selected class was not found in this school or grade.'});
  if(level&&!classes.length)return res.status(404).json({error:'The selected grade was not found in this school.'});
  if(assessmentId){
   stage='assessment validation';
   const selected=(await db.query(`SELECT id FROM assessments WHERE id=$1::uuid AND school_id=$2::uuid AND academic_year_id=$3::uuid AND term_id=$4::uuid`,[assessmentId,sid,y,t])).rows[0];
   if(!selected)return res.status(404).json({error:'The selected assessment was not found for this year and term.'});
  }
  const classIds=classes.map(row=>row.id);
  const levelIds=[...new Set(classes.map(row=>row.school_level_id).filter(Boolean))];
  const sectionIds=[...new Set(classes.map(row=>row.section_id).filter(Boolean))];
  stage='learner roster lookup';
  const roster=classIds.length?(await db.query(`SELECT DISTINCT l.id,l.admission_no,CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,e.class_id,'ENROLLMENT'::text roster_source
   FROM learner_enrollments e JOIN learners l ON l.id=e.learner_id AND l.school_id=e.school_id JOIN classes c ON c.id=e.class_id AND c.school_id=e.school_id
   WHERE e.school_id=$1::uuid AND e.academic_year_id=$2::uuid AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED') AND c.id=ANY($3::uuid[])
   UNION
   SELECT DISTINCT l.id,l.admission_no,CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,m.class_id,'MARKS_FALLBACK'::text roster_source
   FROM marks m JOIN learners l ON l.id=m.learner_id AND l.school_id=m.school_id
    JOIN classes c ON c.id=m.class_id AND c.school_id=m.school_id
   WHERE m.school_id=$1::uuid AND m.academic_year_id=$2::uuid AND m.term_id=$4::uuid AND m.mark IS NOT NULL AND c.id=ANY($3::uuid[])
    AND ($5::uuid IS NULL OR m.assessment_id=$5)
    AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM teacher_subject_assignments tsa
     WHERE tsa.school_id=m.school_id AND tsa.teacher_id=$6::uuid AND tsa.subject_id=m.subject_id AND tsa.class_id=m.class_id
      AND tsa.academic_year_id=m.academic_year_id AND (tsa.term_id=m.term_id OR tsa.term_id IS NULL)
      AND COALESCE(tsa.is_active,true)=true))
    AND NOT EXISTS(SELECT 1 FROM learner_enrollments e WHERE e.school_id=m.school_id
     AND e.learner_id=m.learner_id AND e.academic_year_id=m.academic_year_id AND e.class_id=m.class_id
     AND COALESCE(e.status,'ACTIVE') IN ('ACTIVE','COMPLETED'))
   ORDER BY class_id,admission_no`,[sid,y,classIds,t,assessmentId||null,teacherId||null])).rows:[];
  stage='subject assignment lookup';
  const assignments=classIds.length?(await db.query(`SELECT DISTINCT available.class_id,available.subject_id,available.subject_name,available.subject_code
   FROM (
    SELECT tsa.class_id,tsa.subject_id,s.name subject_name,s.code subject_code
    FROM teacher_subject_assignments tsa JOIN subjects s ON s.id=tsa.subject_id
    WHERE tsa.school_id=$1::uuid AND tsa.academic_year_id=$2::uuid AND (tsa.term_id=$3::uuid OR tsa.term_id IS NULL)
     AND COALESCE(tsa.is_active,true)=true AND tsa.class_id=ANY($4::uuid[])
     AND ($5::uuid IS NULL OR tsa.teacher_id=$5::uuid)
     AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM assessments a WHERE a.id=$6
      AND (a.class_id IS NULL OR a.class_id=tsa.class_id) AND (a.subject_id IS NULL OR a.subject_id=tsa.subject_id)))
    UNION
    SELECT c.id,a.subject_id,s.name subject_name,s.code subject_code
    FROM assessments a JOIN classes c ON (a.class_id IS NULL OR a.class_id=c.id)
     JOIN subjects s ON s.id=a.subject_id
    WHERE a.school_id=$1::uuid AND a.academic_year_id=$2::uuid AND a.term_id=$3::uuid AND a.subject_id IS NOT NULL
     AND c.id=ANY($4::uuid[]) AND ($6::uuid IS NULL OR a.id=$6)
     AND ($5::uuid IS NULL OR EXISTS(SELECT 1 FROM teacher_subject_assignments tsa
      WHERE tsa.school_id=$1::uuid AND tsa.academic_year_id=$2::uuid AND (tsa.term_id=$3::uuid OR tsa.term_id IS NULL)
       AND tsa.class_id=c.id AND tsa.subject_id=a.subject_id AND tsa.teacher_id=$5::uuid
       AND COALESCE(tsa.is_active,true)=true))
   ) available`,[sid,y,t,classIds,teacherId||null,assessmentId||null])).rows:[];
  stage='saved marks lookup';
  const marks=classIds.length?(await db.query(`SELECT m.learner_id,m.class_id,m.subject_id,s.name subject_name,s.code subject_code,
     m.assessment_id,a.name assessment_name,a.assessment_type,m.mark,a.max_mark
   FROM marks m JOIN assessments a ON a.id=m.assessment_id AND a.school_id=m.school_id
   JOIN subjects s ON s.id=m.subject_id JOIN classes c ON c.id=m.class_id AND c.school_id=m.school_id
   JOIN learners l ON l.id=m.learner_id AND l.school_id=m.school_id
   WHERE m.school_id=$1::uuid AND m.academic_year_id=$2::uuid AND m.term_id=$3::uuid AND m.mark IS NOT NULL AND a.max_mark>0
    AND c.id=ANY($4::uuid[]) AND ($5::uuid IS NULL OR a.id=$5)
    AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM teacher_subject_assignments tsa
     WHERE tsa.school_id=m.school_id AND tsa.teacher_id=$6::uuid AND tsa.subject_id=m.subject_id AND tsa.class_id=m.class_id
      AND tsa.academic_year_id=m.academic_year_id AND (tsa.term_id=m.term_id OR tsa.term_id IS NULL)
      AND COALESCE(tsa.is_active,true)=true))
   ORDER BY s.name,m.class_id,m.learner_id,a.assessment_order,a.name`,[sid,y,t,classIds,assessmentId||null,teacherId||null])).rows:[];
  const subjectIds=[...new Set([...assignments.map(row=>row.subject_id),...marks.map(row=>row.subject_id)])];
  stage='grading configuration lookup';
  const configs=classIds.length&&subjectIds.length?(await db.query(`SELECT ac.class_id,ac.level_id,ac.section_id,ac.subject_id,ac.assessment_id,ac.target_mark,
     gs.id grading_system_id,COALESCE(json_agg(json_build_object('label',gb.label,'min_mark',gb.min_mark,'max_mark',gb.max_mark,'descriptor',gb.descriptor)
      ORDER BY gb.min_mark DESC) FILTER(WHERE gb.id IS NOT NULL),'[]') bands
   FROM assessment_configurations ac JOIN grading_systems gs ON gs.id=ac.grading_system_id AND gs.is_active=true
   LEFT JOIN grading_bands gb ON gb.grading_system_id=gs.id
   WHERE ac.school_id=$1 AND (ac.class_id IS NULL OR ac.class_id=ANY($2::uuid[]))
    AND (ac.level_id IS NULL OR ac.level_id=ANY($3::uuid[]))
    AND (ac.section_id IS NULL OR ac.section_id=ANY($4::uuid[]))
    AND (ac.subject_id IS NULL OR ac.subject_id=ANY($5::uuid[]))
    AND (ac.assessment_id IS NULL OR ac.assessment_id=$6::uuid)
   GROUP BY ac.id,gs.id`,[sid,classIds,levelIds,sectionIds,subjectIds,assessmentId||null])).rows.map(row=>({...row,bands:Array.isArray(row.bands)?row.bands:[]})):[];
  stage='historical trend lookup';
  const trends=classIds.length?(await db.query(`SELECT m.academic_year_id,ay.year_label,m.term_id,tr.name term_name,tr.term_no,
     m.subject_id,s.name subject_name,COUNT(DISTINCT m.learner_id)::int assessed,
     AVG((m.mark/NULLIF(a.max_mark,0))*100.0) average
    FROM marks m JOIN assessments a ON a.id=m.assessment_id JOIN subjects s ON s.id=m.subject_id
    JOIN academic_years ay ON ay.id=m.academic_year_id JOIN terms tr ON tr.id=m.term_id
    JOIN classes c ON c.id=m.class_id
    WHERE m.school_id=$1 AND m.mark IS NOT NULL AND a.max_mark>0 AND c.id=ANY($2::uuid[])
     AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM teacher_subject_assignments tsa
      WHERE tsa.school_id=m.school_id AND tsa.teacher_id=$3 AND tsa.subject_id=m.subject_id AND tsa.class_id=m.class_id
       AND tsa.academic_year_id=m.academic_year_id AND (tsa.term_id=m.term_id OR tsa.term_id IS NULL)
       AND COALESCE(tsa.is_active,true)=true))
    GROUP BY m.academic_year_id,ay.year_label,m.term_id,tr.name,tr.term_no,m.subject_id,s.name
    ORDER BY ay.year_label,tr.term_no,s.name`,[sid,classIds,teacherId||null])).rows:[];
  const {analyzeSubjectPerformance}=require('../services/subject-analytics-engine');
  const result=analyzeSubjectPerformance({classes,roster,assignments,marks,configs,trends,assessmentId:assessmentId||null});
  res.json({...result,enrollment_fallback_count:roster.filter(row=>row.roster_source==='MARKS_FALLBACK').length,context:{academic_year_id:y,term_id:t,level_id:level||null,class_id:cls||null,teacher_id:teacherId||null,assessment_id:assessmentId||null}});
 }catch(e){console.error(`Unable to load subject analytics during ${stage}:`,e);res.status(e.status||500).json({error:`Subject analytics failed during ${stage}: ${e.message||'Unable to load results'}`});}
});

// Deep academic analytics for the selected grade/class context.
router.get('/:schoolId/analytics',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','CLASS_TEACHER'),async(req,res)=>{
 try{
 const sid=req.params.schoolId; let {academic_year_id:y,term_id:t,level_id:level,class_id:cls,teacher_id:teacherFilter}=req.query; if(req.user.role==='CLASS_TEACHER'){const own=(await db.query(`SELECT cta.class_id FROM class_teacher_assignments cta JOIN teachers th ON th.id=cta.teacher_id WHERE cta.school_id=$1 AND th.user_id=$2 AND cta.academic_year_id=$3 AND ($4::uuid IS NULL OR cta.class_id=$4) ORDER BY cta.created_at DESC LIMIT 1`,[sid,req.user.user_id,y,cls||null])).rows[0];if(!own)return res.status(403).json({error:'No active Class Teacher assignment found for this academic year.'});cls=own.class_id;const me=(await db.query(`SELECT id FROM teachers WHERE school_id=$1 AND user_id=$2 AND COALESCE(is_active,true)=true LIMIT 1`,[sid,req.user.user_id])).rows[0];teacherFilter=me?.id||null;}
  if(!y||!t)return res.status(400).json({error:'Academic year and term are required'});
  const term=(await db.query(`SELECT id,term_no,name FROM terms WHERE id=$1 AND school_id=$2`,[t,sid])).rows[0];
  if(!term)return res.status(404).json({error:'Term not found'});
  const cacheKey=[sid,y,t,level||'',cls||'',teacherFilter||''].join('|');
  const cached=analyticsResponseCache.get(cacheKey);
  if(cached && cached.expires>Date.now()) return res.json(cached.payload);
  if(cached && cached.expires<=Date.now()) analyticsResponseCache.delete(cacheKey);
  const filters=[];const params=[sid,y,t];let n=4;
  if(level){filters.push(`c.school_level_id=$${n++}`);params.push(level)}
  if(cls){filters.push(`m.class_id=$${n++}`);params.push(cls)}
  const where=filters.length?' AND '+filters.join(' AND '):'';
  const overall=(await db.query(`SELECT COUNT(DISTINCT m.learner_id)::int learners,COUNT(m.id)::int mark_entries,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) mean_mark,ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY (m.mark/NULLIF(a.max_mark,0))*100.0))::numeric,2) median_mark,ROUND(MIN((m.mark/NULLIF(a.max_mark,0))*100.0),2) min_mark,ROUND(MAX((m.mark/NULLIF(a.max_mark,0))*100.0),2) max_mark FROM marks m JOIN assessments a ON a.id=m.assessment_id JOIN classes c ON c.id=m.class_id WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL${where}`,params)).rows[0];
  const expected=(await db.query(`SELECT COUNT(DISTINCT e.learner_id)*COUNT(DISTINCT tsa.subject_id)*COUNT(DISTINCT a.id)::int expected_mark_entries
    FROM learner_enrollments e JOIN classes c ON c.id=e.class_id
    JOIN teacher_subject_assignments tsa ON tsa.school_id=e.school_id AND tsa.class_id=e.class_id AND tsa.academic_year_id=$2 AND (tsa.term_id=$3 OR tsa.term_id IS NULL) AND COALESCE(tsa.is_active,true)=true
    JOIN assessments a ON a.school_id=e.school_id AND a.academic_year_id=$2 AND a.term_id=$3
    WHERE e.school_id=$1 AND e.academic_year_id=$2 AND COALESCE(e.status,'ACTIVE')='ACTIVE'${level?' AND c.school_level_id=$4':''}${cls?` AND c.id=$${level?5:4}`:''}`,[sid,y,t,...(level?[level]:[]),...(cls?[cls]:[])])).rows[0];
  overall.expected_mark_entries=Number(expected?.expected_mark_entries||0);
  const subjects=(await db.query(`SELECT s.id,s.code,s.name,COUNT(m.id)::int entries,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average,ROUND(MIN((m.mark/NULLIF(a.max_mark,0))*100.0),2) min_mark,ROUND(MAX((m.mark/NULLIF(a.max_mark,0))*100.0),2) max_mark,
    COALESCE((SELECT CONCAT_WS(' ',th.first_name,th.last_name) FROM teacher_subject_assignments tsa JOIN teachers th ON th.id=tsa.teacher_id WHERE tsa.school_id=$1 AND tsa.subject_id=s.id AND tsa.academic_year_id=$2 AND (tsa.term_id=$3 OR tsa.term_id IS NULL) AND COALESCE(tsa.is_active,true)=true ${cls?`AND tsa.class_id=$${level?5:4}`:''} AND COALESCE(th.is_active,true)=true AND NOT (upper(trim(coalesce(th.first_name,''))) IN ('TEACHER','ADMIN') OR upper(trim(coalesce(th.last_name,''))) IN ('TEACHER','ADMIN') OR upper(trim(coalesce(th.staff_no,''))) IN ('TEACHER','ADMIN','MR.TEACHER','MR. TEACHER')) ORDER BY (tsa.term_id IS NOT NULL) DESC,tsa.created_at DESC,tsa.id DESC LIMIT 1),'Not assigned') teacher_name
    FROM marks m JOIN assessments a ON a.id=m.assessment_id JOIN subjects s ON s.id=m.subject_id JOIN classes c ON c.id=m.class_id WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL${where} GROUP BY s.id,s.code,s.name ORDER BY average DESC NULLS LAST`,params)).rows;
  const classes=(await db.query(`SELECT c.id,c.name,c.stream,COUNT(DISTINCT m.learner_id)::int learners,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM classes c LEFT JOIN marks m ON m.class_id=c.id AND m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL LEFT JOIN assessments a ON a.id=m.assessment_id WHERE c.school_id=$1 ${level?'AND c.school_level_id=$4':''}${cls?` AND c.id=$${level?5:4}`:''} GROUP BY c.id,c.name,c.stream ORDER BY average DESC NULLS LAST`,params)).rows;
  const streams=(await db.query(`SELECT COALESCE(NULLIF(c.stream,''),'Main') stream,c.name class_name,COUNT(DISTINCT m.learner_id)::int learners,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM classes c JOIN marks m ON m.class_id=c.id AND m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL JOIN assessments a ON a.id=m.assessment_id WHERE c.school_id=$1${level?' AND c.school_level_id=$4':''}${cls?` AND c.id=$${level?5:4}`:''} GROUP BY c.id,c.name,c.stream ORDER BY average DESC NULLS LAST`,params)).rows;
  const gender=(await db.query(`SELECT COALESCE(NULLIF(l.gender,''),'Not specified') gender,COUNT(DISTINCT l.id)::int learners,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM learners l JOIN marks m ON m.learner_id=l.id JOIN assessments a ON a.id=m.assessment_id JOIN classes c ON c.id=m.class_id WHERE l.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL${where} GROUP BY COALESCE(NULLIF(l.gender,''),'Not specified') ORDER BY average DESC`,params)).rows;
  const learnerSubjects=(await db.query(`SELECT l.id learner_id,CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,l.gender,c.name class_name,c.stream,s.id subject_id,s.name subject_name,AVG((m.mark/NULLIF(a.max_mark,0))*100.0) average FROM marks m JOIN learners l ON l.id=m.learner_id JOIN assessments a ON a.id=m.assessment_id JOIN subjects s ON s.id=m.subject_id JOIN classes c ON c.id=m.class_id WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL${where} GROUP BY l.id,l.first_name,l.middle_name,l.last_name,l.gender,c.name,c.stream,s.id,s.name`,params)).rows;
  const gradingSystem=(await db.query(`SELECT gs.id FROM grading_systems gs LEFT JOIN assessment_configurations ac ON ac.grading_system_id=gs.id AND ac.school_id=$1 WHERE gs.school_id=$1 AND gs.is_active=true AND (ac.level_id IS NULL OR ac.level_id=(SELECT school_level_id FROM classes WHERE id=$2 AND school_id=$1)) AND (ac.section_id IS NULL OR ac.section_id=(SELECT ss.id FROM school_sections ss JOIN school_levels sl ON sl.school_section_id=ss.id JOIN classes cc ON cc.school_level_id=sl.id WHERE cc.id=$2 AND cc.school_id=$1 LIMIT 1)) AND (ac.subject_id IS NULL AND ac.assessment_id IS NULL) ORDER BY (ac.level_id IS NOT NULL) DESC,(ac.section_id IS NOT NULL) DESC,gs.id LIMIT 1`,[sid,cls||null])).rows[0]?.id||null;
  const gradingResult=gradingSystem?await db.query(`SELECT gb.label,gb.min_mark,gb.max_mark,gb.points,gb.descriptor,gb.remark FROM grading_bands gb WHERE gb.grading_system_id=$1 ORDER BY gb.min_mark DESC`,[gradingSystem]):{rows:[]}; const grading=Array.isArray(gradingResult?.rows)?gradingResult.rows:[];
  const gradeFor=v=>{const n=Number(v);if(!Number.isFinite(n))return null;return grading.find(g=>n>=Number(g.min_mark)&&n<=Number(g.max_mark))||null;};
  const learnerMap=new Map();for(const r of learnerSubjects){if(!learnerMap.has(r.learner_id))learnerMap.set(r.learner_id,{learner_id:r.learner_id,learner_name:r.learner_name,gender:r.gender,class_name:r.class_name,stream:r.stream,subjects:[]});learnerMap.get(r.learner_id).subjects.push({subject_id:r.subject_id,subject_name:r.subject_name,average:Number(r.average)});}
  const learnerAverages=Array.from(learnerMap.values()).map(l=>({...l,average:l.subjects.length?l.subjects.reduce((a,b)=>a+b.average,0)/l.subjects.length:null}));
  const distribution={};for(const l of learnerAverages){const g=gradeFor(l.average);if(g)distribution[g.label]=(distribution[g.label]||0)+1;}
  let targetRows=[];
  try{targetRows=(await db.query(`SELECT s.id subject_id,s.name subject_name,AVG(ac.target_mark) target_mark,AVG(x.average) achievement FROM assessment_configurations ac JOIN subjects s ON s.id=ac.subject_id JOIN LATERAL (SELECT AVG((m.mark/NULLIF(a.max_mark,0))*100.0) average FROM marks m JOIN assessments a ON a.id=m.assessment_id WHERE m.school_id=ac.school_id AND m.subject_id=ac.subject_id AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL) x ON true WHERE ac.school_id=$1 AND ac.target_mark IS NOT NULL GROUP BY s.id,s.name ORDER BY achievement DESC NULLS LAST`,[sid,y,t])).rows}catch{}
  // Compare with the immediately preceding term in the same academic year where one exists.
  const prev=(await db.query(`SELECT id,term_no,name FROM terms WHERE school_id=$1 AND academic_year_id=$2 AND term_no<$3 ORDER BY term_no DESC LIMIT 1`,[sid,y,term.term_no])).rows[0]||null;
  let progress=[];
  let deviations=[];
  if(prev){
    progress=(await db.query(`SELECT l.id learner_id,CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,ROUND(AVG(CASE WHEN m.term_id=$3 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END),2) current_average,ROUND(AVG(CASE WHEN m.term_id=$4 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END),2) previous_average FROM learners l JOIN marks m ON m.learner_id=l.id JOIN assessments a ON a.id=m.assessment_id JOIN classes c ON c.id=m.class_id WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id IN ($3,$4) AND m.mark IS NOT NULL${level?' AND c.school_level_id=$5':''}${cls?` AND c.id=$${level?6:5}`:''} GROUP BY l.id,l.first_name,l.middle_name,l.last_name ORDER BY (AVG(CASE WHEN m.term_id=$3 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END)-AVG(CASE WHEN m.term_id=$4 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END)) DESC LIMIT 20`,[sid,y,t,prev.id,...(level?[level]:[]),...(cls?[cls]:[])])).rows;
    const deviationResult=await db.query(`SELECT s.id subject_id,s.name subject_name,ROUND(AVG(CASE WHEN m.term_id=$3 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END),2) current_average,ROUND(AVG(CASE WHEN m.term_id=$4 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END),2) previous_average FROM marks m JOIN assessments a ON a.id=m.assessment_id JOIN subjects s ON s.id=m.subject_id JOIN classes c ON c.id=m.class_id WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id IN ($3,$4) AND m.mark IS NOT NULL${level?' AND c.school_level_id=$5':''}${cls?` AND c.id=$${level?6:5}`:''} GROUP BY s.id,s.name ORDER BY (AVG(CASE WHEN m.term_id=$3 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END)-AVG(CASE WHEN m.term_id=$4 THEN (m.mark/NULLIF(a.max_mark,0))*100.0 END)) DESC`,[sid,y,t,prev.id,...(level?[level]:[]),...(cls?[cls]:[])]);
    deviations=Array.isArray(deviationResult?.rows)?deviationResult.rows.map(x=>({...x,deviation:x.current_average==null||x.previous_average==null?null:Number(x.current_average)-Number(x.previous_average)})):[];
  }
  const bestAcross=(await db.query(`SELECT l.id learner_id,CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,c.name class_name,c.stream,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM learners l JOIN marks m ON m.learner_id=l.id JOIN assessments a ON a.id=m.assessment_id JOIN classes c ON c.id=m.class_id WHERE l.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL GROUP BY l.id,l.first_name,l.middle_name,l.last_name,c.name,c.stream ORDER BY average DESC,l.last_name,l.first_name LIMIT 20`,[sid,y,t])).rows;
  const assessmentSummary=(await db.query(`SELECT a.id,a.name,a.assessment_type,a.assessment_order,COUNT(m.id)::int entries,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM assessments a LEFT JOIN marks m ON m.assessment_id=a.id AND m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL WHERE a.school_id=$1 AND a.academic_year_id=$2 AND a.term_id=$3 GROUP BY a.id,a.name,a.assessment_type,a.assessment_order ORDER BY a.assessment_order,a.created_at,a.name`,[sid,y,t])).rows;
  const tpResult=await db.query(`SELECT tsa.teacher_id,CONCAT_WS(' ',th.first_name,th.last_name) teacher_name,s.name subject_name,c.name class_name,c.stream,COUNT(m.id)::int entries,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average,(SELECT AVG(ac.target_mark) FROM assessment_configurations ac WHERE ac.school_id=$1 AND ac.subject_id=s.id AND ac.target_mark IS NOT NULL) target_mark FROM marks m JOIN assessments a ON a.id=m.assessment_id JOIN teacher_subject_assignments tsa ON tsa.school_id=m.school_id AND tsa.subject_id=m.subject_id AND tsa.class_id=m.class_id AND tsa.academic_year_id=m.academic_year_id AND (tsa.term_id=m.term_id OR tsa.term_id IS NULL) AND COALESCE(tsa.is_active,true)=true JOIN teachers th ON th.id=tsa.teacher_id JOIN subjects s ON s.id=m.subject_id JOIN classes c ON c.id=m.class_id WHERE m.school_id=$1 AND m.academic_year_id=$2 AND m.term_id=$3 AND m.mark IS NOT NULL ${cls?'AND m.class_id=$4':''} ${teacherFilter?`AND tsa.teacher_id=$${cls?5:4}`:''} GROUP BY tsa.teacher_id,th.first_name,th.last_name,s.id,s.name,c.id,c.name,c.stream ORDER BY average DESC NULLS LAST`,cls?(teacherFilter?[sid,y,t,cls,teacherFilter]:[sid,y,t,cls]):(teacherFilter?[sid,y,t,teacherFilter]:[sid,y,t]));
  const tp=Array.isArray(tpResult?.rows)?tpResult.rows.map(x=>({...x,target_mark:x.target_mark==null?null:Number(x.target_mark),variance:x.target_mark==null?null:Number(x.average)-Number(x.target_mark)})):[];
  const termTrends=(await db.query(`SELECT tm.term_no,tm.name term_name,tm.opening_date,tm.closing_date,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM terms tm LEFT JOIN marks m ON m.term_id=tm.id AND m.school_id=$1 AND m.academic_year_id=$2 AND m.mark IS NOT NULL ${cls?'AND m.class_id=$3':''} LEFT JOIN assessments a ON a.id=m.assessment_id WHERE tm.school_id=$1 AND tm.academic_year_id=$2 GROUP BY tm.term_no,tm.name,tm.opening_date,tm.closing_date ORDER BY tm.term_no`,cls?[sid,y,cls]:[sid,y])).rows;
  // Expanded analytics: subject trends, class trends, learner trajectories, top improvers/decliners and assessment comparisons.
  let subjectTrends=[],classTrends=[],learnerTrajectories=[],topImprovers=[],topDecliners=[];
  try{subjectTrends=(await db.query(`SELECT tm.term_no,tm.name term_name,s.id subject_id,s.code subject_code,s.name subject_name,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average,COUNT(DISTINCT m.learner_id)::int learners FROM terms tm JOIN marks m ON m.term_id=tm.id AND m.school_id=$1 AND m.academic_year_id=$2 AND m.mark IS NOT NULL JOIN assessments a ON a.id=m.assessment_id JOIN subjects s ON s.id=m.subject_id JOIN classes c ON c.id=m.class_id WHERE tm.school_id=$1 AND tm.academic_year_id=$2 ${level?'AND c.school_level_id=$3':''}${cls?` AND c.id=$${level?4:3}`:''}${teacherFilter?` AND EXISTS (SELECT 1 FROM teacher_subject_assignments tsa WHERE tsa.school_id=m.school_id AND tsa.teacher_id=$${(level?1:0)+(cls?1:0)+4} AND tsa.subject_id=m.subject_id AND tsa.class_id=m.class_id AND tsa.academic_year_id=m.academic_year_id AND (tsa.term_id=m.term_id OR tsa.term_id IS NULL) AND COALESCE(tsa.is_active,true))`:''} GROUP BY tm.term_no,tm.name,s.id,s.code,s.name ORDER BY s.name,tm.term_no`,[sid,y,...(level?[level]:[]),...(cls?[cls]:[]),...(teacherFilter?[teacherFilter]:[])])).rows}catch{}
  try{classTrends=(await db.query(`SELECT tm.term_no,tm.name term_name,c.id class_id,c.name class_name,c.stream,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average,COUNT(DISTINCT m.learner_id)::int learners FROM terms tm JOIN marks m ON m.term_id=tm.id AND m.school_id=$1 AND m.academic_year_id=$2 AND m.mark IS NOT NULL JOIN assessments a ON a.id=m.assessment_id JOIN classes c ON c.id=m.class_id WHERE tm.school_id=$1 AND tm.academic_year_id=$2 ${level?'AND c.school_level_id=$3':''}${cls?` AND c.id=$${level?4:3}`:''} GROUP BY tm.term_no,tm.name,c.id,c.name,c.stream ORDER BY c.name,c.stream,tm.term_no`,[sid,y,...(level?[level]:[]),...(cls?[cls]:[])])).rows}catch{}
  try{learnerTrajectories=(await db.query(`SELECT l.id learner_id,CONCAT_WS(' ',l.first_name,l.middle_name,l.last_name) learner_name,c.name class_name,c.stream,tm.term_no,tm.name term_name,ROUND(AVG((m.mark/NULLIF(a.max_mark,0))*100.0),2) average FROM learners l JOIN marks m ON m.learner_id=l.id JOIN assessments a ON a.id=m.assessment_id JOIN terms tm ON tm.id=m.term_id JOIN classes c ON c.id=m.class_id WHERE l.school_id=$1 AND m.academic_year_id=$2 AND m.mark IS NOT NULL ${level?'AND c.school_level_id=$3':''}${cls?` AND c.id=$${level?4:3}`:''} GROUP BY l.id,l.first_name,l.middle_name,l.last_name,c.name,c.stream,tm.term_no,tm.name ORDER BY learner_name,tm.term_no`,[sid,y,...(level?[level]:[]),...(cls?[cls]:[])])).rows}catch{}
  const trajectoryMap=new Map();for(const r of learnerTrajectories){if(!trajectoryMap.has(r.learner_id))trajectoryMap.set(r.learner_id,{learner_id:r.learner_id,learner_name:r.learner_name,class_name:r.class_name,stream:r.stream,terms:[]});trajectoryMap.get(r.learner_id).terms.push({term_no:r.term_no,term_name:r.term_name,average:r.average==null?null:Number(r.average)});}learnerTrajectories=[...trajectoryMap.values()].map(x=>{const ts=x.terms.slice().sort((a,b)=>a.term_no-b.term_no),first=ts.find(v=>v.average!=null),last=[...ts].reverse().find(v=>v.average!=null);return {...x,change:first&&last&&first!==last?Number(last.average)-Number(first.average):null};});
  topImprovers=learnerTrajectories.filter(x=>x.change!=null).sort((a,b)=>b.change-a.change).slice(0,20);topDecliners=learnerTrajectories.filter(x=>x.change!=null).sort((a,b)=>a.change-b.change).slice(0,20);
  const assessmentComparison=(Array.isArray(assessmentSummary)?assessmentSummary:[]).map(a=>({...a,average:a.average==null?null:Number(a.average)}));
  const proficiency={EE:Number(distribution.EE||0),ME:Number(distribution.ME||0),AE:Number(distribution.AE||0),BE:Number(distribution.BE||0)};
  // Class-summary extensions: derived only from the authenticated, school-scoped learner/subject rows.
  const bySubject=new Map(),byGenderSubject=new Map();
  for(const r of learnerSubjects){
    const score=Number(r.average);if(!Number.isFinite(score))continue;
    const subjectId=String(r.subject_id),genderName=String(r.gender||'Not specified');
    if(!bySubject.has(subjectId))bySubject.set(subjectId,[]);
    bySubject.get(subjectId).push({learner_id:r.learner_id,learner_name:r.learner_name,class_name:r.class_name,stream:r.stream,average:Number(score.toFixed(2)),grade:gradeFor(score)?.label||''});
    const key=subjectId+'|'+genderName;
    if(!byGenderSubject.has(key))byGenderSubject.set(key,{subject_id:r.subject_id,subject_name:r.subject_name,gender:genderName,sum:0,count:0});
    const group=byGenderSubject.get(key);group.sum+=score;group.count++;
  }
  const subject_top_learners=[...bySubject.entries()].map(([subject_id,rows])=>({subject_id,subject_name:learnerSubjects.find(r=>String(r.subject_id)===subject_id)?.subject_name||'',learners:rows.sort((a,b)=>b.average-a.average||a.learner_name.localeCompare(b.learner_name)).slice(0,10).map((r,i)=>({...r,rank:i+1}))})).sort((a,b)=>a.subject_name.localeCompare(b.subject_name));
  const gender_by_subject=[...byGenderSubject.values()].map(({sum,count,...r})=>({...r,learners:count,average:Number((sum/count).toFixed(2))})).sort((a,b)=>a.subject_name.localeCompare(b.subject_name)||a.gender.localeCompare(b.gender));
  const subject_grade_distribution=[...bySubject.entries()].map(([subject_id,rows])=>{const counts={};for(const r of rows){const key=r.grade||'Ungraded';counts[key]=(counts[key]||0)+1;}return {subject_id,subject_name:learnerSubjects.find(r=>String(r.subject_id)===subject_id)?.subject_name||'',total:rows.length,grades:counts};}).sort((a,b)=>a.subject_name.localeCompare(b.subject_name));
  const payload={term,overall,subject_top_learners,gender_by_subject,subject_grade_distribution,teacher_performance:Array.isArray(tp)?tp:[],term_trends:Array.isArray(termTrends)?termTrends:[],subjects:(Array.isArray(subjects)?subjects:[]).map(x=>({...x,grade:gradeFor(x.average)?.label||''})),classes,streams,gender,grade_distribution:distribution,proficiency_distribution:proficiency,grading_bands:grading,target_vs_achievement:(Array.isArray(targetRows)?targetRows:[]).map(x=>({...x,target_mark:Number(x.target_mark),achievement:x.achievement==null?null:Number(x.achievement),variance:x.achievement==null?null:Number(x.achievement)-Number(x.target_mark)})),progress,deviations,best_learners_across_classes:bestAcross,assessment_summary:assessmentSummary,assessment_comparison:assessmentComparison,subject_trends:Array.isArray(subjectTrends)?subjectTrends:[],class_trends:Array.isArray(classTrends)?classTrends:[],learner_trajectories:Array.isArray(learnerTrajectories)?learnerTrajectories:[],top_improvers:topImprovers,top_decliners:topDecliners,learner_averages:learnerAverages.sort((a,b)=>(b.average||-1)-(a.average||-1)).slice(0,20)};
  analyticsResponseCache.set(cacheKey,{expires:Date.now()+10000,payload});
  if(analyticsResponseCache.size>80){const oldest=analyticsResponseCache.keys().next().value;analyticsResponseCache.delete(oldest);}
  res.json(payload);
 }catch(e){res.status(400).json({error:e.message})}});
router.get('/:schoolId/sms-balance',schoolBoundary,roles('SCHOOL_ADMIN','ADMIN'),async(req,res)=>{try{const provider=String(process.env.SMS_PROVIDER||'').toUpperCase();if(provider!=='TOPMEDIA')return res.status(400).json({error:'SMS_PROVIDER must be set to TOPMEDIA to check the TopMediaSMS balance.'});const apiKey=process.env.SMS_TOPMEDIA_API_KEY||process.env.TOPMEDIA_API_KEY;if(!apiKey)return res.status(503).json({error:'Set SMS_TOPMEDIA_API_KEY on the server before checking the balance.'});const base=String(process.env.SMS_TOPMEDIA_BASE_URL||'https://api.topmediasms.com/v1').trim().replace(/\/+$/, '');const rr=await fetch(base+'/api-balance',{headers:{Accept:'application/json',Authorization:'Bearer '+apiKey}});const data=await rr.json().catch(()=>({}));if(!rr.ok)throw new Error(data?.message||('TopMediaSMS returned '+rr.status));res.json({provider:'TOPMEDIA',balance:data?.balance??null,currency:data?.currency||null,sandbox:Boolean(data?.sandbox)})}catch(e){res.status(e.status||502).json({error:e.message})}});
module.exports=router;
module.exports.buildPublicationSummary=buildPublicationSummary;
module.exports.areAssessmentGroupCompatible=areAssessmentGroupCompatible;
module.exports.deliverSms=deliverSms;
module.exports.normalizePublicationRecipientPhone=normalizePublicationRecipientPhone;
