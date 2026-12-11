'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {
 validateCertificateDraft,validateIdCardOptions,idCardVerificationStatus,
 resolveIdCardMutation,officialMeritScore,assertCertificateTransition
}=require('../backend/services/school-certificates');

const draft={
 learner_id:'123e4567-e89b-42d3-a456-426614174000',
 title:'Certificate of Achievement',
 achievement_statement:'Awarded for the verified achievement recorded by the school.',
 academic_year_id:'123e4567-e89b-42d3-a456-426614174001',
 term_id:'123e4567-e89b-42d3-a456-426614174002'
};

test('validates and normalizes academic certificate drafts',()=>{
 const optionalFields={subject_or_activity:null,achievement_date:null,signer_name:null,signer_title:null,second_signer_name:null,second_signer_title:null,replaces_certificate_id:null};
 assert.deepEqual(validateCertificateDraft(draft),{...draft,category:'ACADEMIC_ACHIEVEMENT',...optionalFields});
 assert.deepEqual(validateCertificateDraft({...draft,category:'SPORTS'}),{...draft,category:'SPORTS',...optionalFields});
 assert.deepEqual(validateCertificateDraft({...draft,title:'  Recognition  ',academic_year_id:'',term_id:''}),{
  ...draft,category:'ACADEMIC_ACHIEVEMENT',title:'Recognition',academic_year_id:null,term_id:null,...optionalFields
 });
});

test('rejects invalid learner, context identifiers, title and statement',()=>{
 assert.throws(()=>validateCertificateDraft({...draft,learner_id:'not-a-uuid'}),/valid learner/);
 assert.throws(()=>validateCertificateDraft({...draft,category:'UNVERIFIED'}),/valid certificate category/);
 assert.throws(()=>validateCertificateDraft({...draft,academic_year_id:'wrong'}),/valid academic year/);
 assert.throws(()=>validateCertificateDraft({...draft,title:'x'}),/Certificate title/);
 assert.throws(()=>validateCertificateDraft({...draft,achievement_statement:'no'}),/Achievement statement/);
 assert.throws(()=>validateCertificateDraft({...draft,achievement_date:'2025-02-31'}),/valid achievement date/);
 assert.throws(()=>validateCertificateDraft({...draft,subject_or_activity:'x'.repeat(121)}),/Subject or activity/);
 assert.throws(()=>validateCertificateDraft({...draft,replaces_certificate_id:'invalid'}),/valid certificate being replaced/);
});

test('preserves optional certificate-specific details',()=>{
 assert.deepEqual(validateCertificateDraft({...draft,subject_or_activity:'Mathematics',achievement_date:'2025-04-30',signer_name:'A. Principal',signer_title:'Headteacher'}),{
  ...draft,category:'ACADEMIC_ACHIEVEMENT',subject_or_activity:'Mathematics',achievement_date:'2025-04-30',
  signer_name:'A. Principal',signer_title:'Headteacher',second_signer_name:null,second_signer_title:null,replaces_certificate_id:null
 });
});

test('allows only draft issue and issued revocation transitions',()=>{
 assertCertificateTransition('DRAFT','ISSUED');
 assertCertificateTransition('ISSUED','REVOKED');
 assert.throws(()=>assertCertificateTransition('ISSUED','ISSUED'),/cannot move/);
 assert.throws(()=>assertCertificateTransition('REVOKED','ISSUED'),/cannot move/);
});

test('validates ID card dates and resolves validity without treating expired cards as active',()=>{
 assert.deepEqual(validateIdCardOptions({valid_from:'2026-01-01',valid_until:'2026-12-31'}),{
  valid_from:'2026-01-01',valid_until:'2026-12-31'
 });
 assert.throws(()=>validateIdCardOptions({valid_from:'2026-12-31',valid_until:'2026-01-01'}),/on or after/);
 assert.equal(idCardVerificationStatus({status:'ACTIVE',valid_until:'2025-12-31'},'2026-01-01'),'EXPIRED');
 assert.equal(idCardVerificationStatus({status:'ACTIVE',valid_from:'2026-01-02'},'2026-01-01'),'NOT_YET_VALID');
 assert.equal(idCardVerificationStatus({status:'ACTIVE',valid_from:'2026-01-01',valid_until:'2026-01-01'},'2026-01-01'),'ACTIVE');
 assert.equal(idCardVerificationStatus({status:'REPLACED',valid_until:'2025-01-01'},'2026-01-01'),'REPLACED');
 assert.equal(idCardVerificationStatus({status:'REVOKED'},'2026-01-01'),'REVOKED');
});

test('ID card issue, reprint and replacement require explicit lifecycle choices',()=>{
 const active={status:'ACTIVE',template_id:'classic',valid_from:'2026-01-01',valid_until:'2026-12-31'};
 const selected={template_id:'classic',valid_from:'2026-01-01',valid_until:'2026-12-31'};
 assert.equal(resolveIdCardMutation(null,selected,'ISSUE'),'ISSUE');
 assert.equal(resolveIdCardMutation(active,selected,'REPRINT'),'REPRINT');
 assert.equal(resolveIdCardMutation(active,{...selected,template_id:'modern'},'REPLACE'),'REPLACE');
 assert.throws(()=>resolveIdCardMutation(active,selected,'ISSUE'),/already exists/);
 assert.throws(()=>resolveIdCardMutation(active,{...selected,template_id:'modern'},'REPRINT'),/different design/);
 assert.throws(()=>resolveIdCardMutation(null,selected,'REPRINT'),/No active/);
 assert.throws(()=>resolveIdCardMutation(null,selected,'REPLACE'),/no active/);
});

test('merit certificate scoring uses official report values and rejects incomplete results',()=>{
 const report={
  overall_average:82.5,
  subjects:[
   {subject_id:'math',average:80,assessments:[{id:'exam',percent:75}]},
   {subject_id:'science',average:85,assessments:[{id:'exam',percent:90}]}
  ]
 };
 assert.deepEqual(officialMeritScore(report),{complete:true,score:82.5});
 assert.deepEqual(officialMeritScore(report,{subjectId:'math'}),{complete:true,score:80});
 assert.deepEqual(officialMeritScore(report,{assessmentId:'exam'}),{complete:true,score:82.5});
 assert.deepEqual(officialMeritScore(report,{subjectId:'math',assessmentId:'exam'}),{complete:true,score:75});
 assert.deepEqual(officialMeritScore({...report,subjects:[...report.subjects,{subject_id:'english',average:null}] }),{complete:false,score:null});
 assert.deepEqual(officialMeritScore({...report,overall_average:null}),{complete:false,score:null});
 assert.deepEqual(officialMeritScore(report,{subjectId:'missing'}),{complete:false,score:null});
 assert.deepEqual(officialMeritScore(report,{expectedSubjectIds:['math','english']}),{complete:false,score:null});
});
