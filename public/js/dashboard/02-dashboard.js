(function(){'use strict';
const token=localStorage.getItem('token'),rawUser=localStorage.getItem('user');if(!token||!rawUser){location.href='/login.html';return;}let user;try{user=JSON.parse(rawUser)}catch{localStorage.clear();location.href='/login.html';return;}
const isPlatformOwner=user.role==='PLATFORM_OWNER';let sid=user.school_id||new URLSearchParams(location.search).get('school_id');if(isPlatformOwner&&!sid){location.href='/owner.html';return;}if(!sid){location.href='/owner.html';return;}const isAdmin=isPlatformOwner||['SCHOOL_ADMIN','ADMIN'].includes(user.role),isBursar=user.role==='BURSAR',isFinance=isAdmin||isBursar,isSubjectTeacher=user.role==='TEACHER',isTeacher=isSubjectTeacher||user.role==='CLASS_TEACHER',isLeadership=['HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER'].includes(user.role),isClassTeacher=user.role==='CLASS_TEACHER',isAnyTeacher=isTeacher;
const $=id=>document.getElementById(id);
const api=async(url,opt={})=>{
 const headers=Object.assign({'Authorization':'Bearer '+localStorage.getItem('token')},opt.headers||{});
 if(opt.body&&typeof opt.body!=='string'&&!(opt.body instanceof FormData)){
  headers['Content-Type']='application/json';opt.body=JSON.stringify(opt.body);
 }
 const method=String(opt.method||'GET').toUpperCase();let r,lastError;
 for(let attempt=0;attempt<(method==='GET'?2:1);attempt++){
  try{
   r=await fetch(url,{...opt,headers,cache:method==='GET'?'no-store':opt.cache,signal:opt.signal||AbortSignal.timeout(20000)});
   break;
  }catch(e){
   lastError=e;
   if(e.name==='AbortError'||e.name==='TimeoutError')break;
   if(attempt<1)await new Promise(resolve=>setTimeout(resolve,250));
  }
 }
 if(!r){
  if(lastError?.name==='AbortError'||lastError?.name==='TimeoutError')throw new Error(`Request timed out after 20 seconds: ${url}. Please try again.`);
  throw new Error(`Unable to reach the ZELIMU CBC server for this request. Please try again. (${lastError?.message||'network error'})`);
 }
 const raw=await r.text();let d={};
 if(raw.trim()){try{d=JSON.parse(raw)}catch{throw new Error(`Server returned an invalid response (HTTP ${r.status}).`)}}
 if(r.status===401){localStorage.removeItem('token');localStorage.removeItem('user');location.href='/login.html';throw new Error('Session expired. Please sign in again.')}
 if(!r.ok){const msg=d.error||`Request failed (${r.status})`;throw new Error(`${msg} [HTTP ${r.status}] ${url}`);}
 return d;
};
function opts(el,arr,label,empty='Select…'){if(!el)return;el.innerHTML='';if(!el.multiple){const e=document.createElement('option');e.value='';e.textContent=empty;el.appendChild(e);}for(const x of arr){const o=document.createElement('option');o.value=x.id;o.textContent=label(x);el.appendChild(o);}}
async function terms(yearId,el,keepBlank=false,emptyLabel){if(!yearId){if(el)el.innerHTML=`<option value="">${emptyLabel||'Select term…'}</option>`;return [];}const previous=el?.value||'';const raw=await api(`/api/school/${sid}/terms/${yearId}`);const r=Array.isArray(raw)?raw:(Array.isArray(raw?.terms)?raw.terms:[]);state.terms[yearId]=r;if(el){opts(el,r,x=>x?.name||`Term ${x?.term_no||''}`,emptyLabel);if(previous&&r.some(x=>String(x.id)===String(previous)))el.value=previous;else if(r.length&&!keepBlank)el.value=r[0].id;} if(el?.id==='dateTerm')syncCalendarDates(r,el.value); return r;}
function syncCalendarDates(rows,termId){const t=(rows||[]).find(x=>String(x.id)===String(termId));if(!t)return;if($('openingDate'))$('openingDate').value=t.opening_date||t.start_date||'';if($('closingDate'))$('closingDate').value=t.closing_date||t.end_date||'';if($('reopeningDate'))$('reopeningDate').value=t.reopening_date||'';}
const state={schoolId:sid,years:[],terms:{},levels:[],classes:[],subjects:[],teachers:[],learners:[],assignments:[],classTeacherAssignments:[],resources:[]};let markSaveTimer=null;
const globalPeriodPairs=[
 ['markYear','markTerm'],['asYear','asTerm'],['resYear','resTerm'],['mcYear','mcTerm'],
 ['pubYear','pubTerm'],['anYear','anTerm'],['aYear','aTerm'],['ctYear','ctTerm'],
 ['tamYear','tamTerm'],['cmYear','cmTerm'],['pm24YearFilter','pm24TermFilter'],
 ['dcCertificateYear','dcCertificateTerm']
];
const globalPeriodYearFilters=['learnerFilterYear','resourceFilterYear','attYear'];
let syncingGlobalPeriod=false;
async function applyGlobalAcademicPeriod(detail={}){
 const yearId=String(detail.yearId||'');
 if(!yearId||!state.years.some(year=>String(year.id)===yearId))return;
 const rows=state.terms[yearId]||await terms(yearId,null);
 const requestedTerm=String(detail.termId||'');
 const termId=rows.some(term=>String(term.id)===requestedTerm)?requestedTerm:String(rows[0]?.id||'');
 state.academicPeriod={yearId,termId};
 window.zelimuAcademicPeriod={...state.academicPeriod};
 const updateYear=select=>{
  if(!select)return false;
  const emptyLabel=select.options[0]?.value===''?select.options[0].textContent:'Select…';
  opts(select,state.years,year=>year.year_label,emptyLabel);
  select.value=yearId;
  return true;
 };
 const pending=[];
 for(const [yearControlId,termControlId] of globalPeriodPairs){
  const yearControl=$(yearControlId),termControl=$(termControlId);
  if(yearControl?.closest('.role-hidden'))continue;
  if(!updateYear(yearControl))continue;
  if(termControl){
   const allowsAllTerms=['aTerm','ctTerm','tamTerm'].includes(termControlId);
   const emptyLabel=allowsAllTerms?'All terms (recommended)':'Select term…';
   opts(termControl,rows,term=>term?.name||`Term ${term?.term_no||''}`,emptyLabel);
   termControl.value=termId;
   if(!termControl.value&&allowsAllTerms)termControl.value='';
  }
  pending.push(yearControl,termControl);
 }
 for(const controlId of globalPeriodYearFilters){
  const control=$(controlId);
  if(control?.closest('.role-hidden'))continue;
  if(updateYear(control))pending.push(control);
 }
 syncingGlobalPeriod=true;
 try{pending.filter(Boolean).forEach(control=>control.dispatchEvent(new Event('change',{bubbles:true})));}
 finally{syncingGlobalPeriod=false;}
 if($('learnerFilterYear'))renderLearners();
 renderAssignments();
 renderClassTeachers(state.classTeacherAssignments);
 window.dispatchEvent(new CustomEvent('zelimu:academic-period-updated',{detail:{yearId,termId,terms:rows}}));
}
window.addEventListener('zelimu:academic-period-change',event=>{
 const detail=event.detail||{},headerYear=$('z7YearSelect'),headerTerm=$('z7TermSelect');
 if(headerYear&&[...headerYear.options].some(option=>String(option.value)===String(detail.yearId||''))){headerYear.value=String(detail.yearId);headerYear.dataset.periodTouched='true';}
 if(headerTerm&&detail.termId&&[...headerTerm.options].some(option=>String(option.value)===String(detail.termId))){headerTerm.value=String(detail.termId);headerTerm.dataset.periodTouched='true';}
 applyGlobalAcademicPeriod(event.detail).catch(error=>{
  console.error('Unable to update the portal academic period:',error);
  const status=$('z7PeriodStatus');
  if(status)status.textContent=`Could not update portal period: ${error.message}`;
 });
});
document.addEventListener('change',event=>{
 const control=event.target;
 if(syncingGlobalPeriod||!(control instanceof HTMLSelectElement))return;
 let yearId='',termId='';
 for(const [yearControlId,termControlId] of globalPeriodPairs){
  if(control.id===yearControlId){yearId=control.value;termId=$(termControlId)?.value||'';break;}
  if(control.id===termControlId){yearId=$(yearControlId)?.value||'';termId=control.value;break;}
 }
 if(globalPeriodYearFilters.includes(control.id)){yearId=control.value;termId=$('z7TermSelect')?.value||'';}
 if(!yearId)return;
 const headerYear=$('z7YearSelect'),headerTerm=$('z7TermSelect');
 if(headerYear&&[...headerYear.options].some(option=>String(option.value)===yearId)){headerYear.value=yearId;headerYear.dataset.periodTouched='true';}
 if(headerTerm&&termId&&[...headerTerm.options].some(option=>String(option.value)===termId)){headerTerm.value=termId;headerTerm.dataset.periodTouched='true';}
 window.dispatchEvent(new CustomEvent('zelimu:academic-period-change',{detail:{yearId,termId}}));
});
function applyRoleBrand(){const names={SCHOOL_ADMIN:'School Administrator',ADMIN:'Administrator',HEADTEACHER:'Head Teacher',DEPUTY_HEADTEACHER:'Deputy Head Teacher',SENIOR_TEACHER:'Senior Teacher',BURSAR:'Bursar',CLASS_TEACHER:'Class Teacher',TEACHER:'Subject Teacher'};const n=names[user.role]||user.role;const h=$('portalHeading'),sub=$('portalSubtitle'),badge=$('roleBadge'),cap=$('roleCaption');if(h)h.textContent=n+' workspace';if(badge)badge.textContent=n.toUpperCase();if(cap)cap.textContent='Role-aware school portal';if(sub)sub.textContent=(user.mark_entry_enabled===false?'Mark Entry is currently inactive for this account. ':'')+(isBursar?'Manage school fee structures, receipts, expense records and financial reports.':isAdmin?'Configure the school, academic structure, people, assessments, results, merit and reports.':isLeadership?'Review school-wide academic performance and authorised reports in read-only mode.':isClassTeacher?'Manage your assigned class, learner records and authorised class results.':'Enter marks only for your assigned subjects and classes.');const g=$('userGreeting');if(g)g.textContent=`Welcome, ${[user.first_name,user.last_name].filter(Boolean).join(' ')||user.email}`;}
function applyRoleView(){
  applyRoleBrand();
  // Navigation sections are controlled exclusively by showSection(). Do NOT
  // put inline display:block/display:none on .nav-managed-section because
  // that overrides the tab CSS and makes every section visible at once.
  document.querySelectorAll('.admin-only').forEach(x=>x.classList.toggle('role-hidden',!isAdmin));
  const assessmentHub=$('assess');if(assessmentHub)assessmentHub.classList.toggle('role-hidden',!(isAdmin||isTeacher));
  document.querySelectorAll('.admin-or-leadership').forEach(x=>x.classList.toggle('role-hidden',!(isAdmin||isLeadership)));
  document.querySelectorAll('.class-teacher-analytics').forEach(x=>x.classList.toggle('role-hidden',!(isAdmin||isLeadership||isClassTeacher||isSubjectTeacher)));
  document.querySelectorAll('.teacher-only').forEach(x=>x.classList.toggle('role-hidden',!isTeacher));
  document.querySelectorAll('.class-teacher-only').forEach(x=>x.classList.toggle('role-hidden',!isClassTeacher));
  ['results','merit','reports'].forEach(id=>{const x=$(id);if(x)x.classList.toggle('role-hidden',!(isAdmin||isLeadership||isClassTeacher));});
  document.querySelectorAll('#zaWorkspace [data-za-tool]').forEach(button=>{button.hidden=isSubjectTeacher&&button.dataset.zaTool!=='subjects';});
  document.querySelectorAll('#zaWorkspace .za-group').forEach(group=>{group.hidden=!Array.from(group.querySelectorAll('[data-za-tool]')).some(button=>!button.hidden);});
  const people=$('people');if(people)people.classList.toggle('role-hidden',!(isAdmin||isClassTeacher||isLeadership));
  const leadership=$('leadership');if(leadership)leadership.classList.toggle('role-hidden',!isAdmin);
  const nav=$('navTabs');
  const teacherNavTargets=isClassTeacher
    ?new Set(['pm24_4','pm24_7','pm24_8','pm24_9','pm24_11','pm24_12','pm24_13','pm24_15','pm24_25','pm24_26','results','merit','reports','people','resources','classLists'])
    :new Set(['pm24_8','pm24_9','pm24_25','pm24_26','resources','classLists']);
  if(nav){nav.querySelectorAll('button[data-target]').forEach(b=>{
    const t=b.dataset.target;
    let allowed=isBursar?t==='pm24_28':true;
    if(t==='documentCentre') allowed=isAdmin||isLeadership;
    if(['identity','documents','academic','assign','markControl','leadership','userControl'].includes(t)) allowed=isAdmin;
    if(t==='assess')allowed=isAdmin||isTeacher;
    if(t==='analytics') allowed=isAdmin||isLeadership||isClassTeacher||isSubjectTeacher;
    if(t==='teacherMarking') allowed=isTeacher;
    if(['results','merit','reports'].includes(t)) allowed=isAdmin||isLeadership||isClassTeacher;
    if(t.startsWith('pm24_')){ const n=Number(t.split('_')[1]); if(isAdmin) allowed=true; else if(isBursar) allowed=n===28; else if(isLeadership) allowed=[6,7,9,10,11,12,13,14,15,16,19,20,21,24,25,26].includes(n); else if(isClassTeacher) allowed=[4,7,8,9,11,12,13,15,16,25,26].includes(n); else if(isAnyTeacher) allowed=[8,9,11,25,26].includes(n); else allowed=false; if(n===27) allowed=isAdmin; if(n===28) allowed=isFinance; }
    if(t==='people') allowed=isAdmin||isClassTeacher||isLeadership;
    if(t==='resources') allowed=isAdmin||isLeadership||isClassTeacher||isAnyTeacher;
    if(t==='classLists') allowed=isAdmin||isClassTeacher||isLeadership||isTeacher;
    if(isAnyTeacher)allowed=teacherNavTargets.has(t);
    b.classList.toggle('role-hidden',!allowed);
    b.disabled=!allowed;
  });}
  const certificateEditor=$('dcCertificateEditor');
  if(certificateEditor)certificateEditor.hidden=!(isAdmin||['HEADTEACHER','DEPUTY_HEADTEACHER'].includes(user.role));
}

function roleAllowedClasses(classes){if(isAdmin||isLeadership)return classes;const ids=new Set([...(state.teacherAssignments||[]),...(state.classTeacherAssignments||[])].map(x=>String(x.class_id)));return classes.filter(x=>ids.has(String(x.id)));}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function applySchoolTheme(ident={}){const root=document.documentElement;const p=ident.primary_color||'#17365D',s=ident.secondary_color||'#D9A441';root.style.setProperty('--brand',p);root.style.setProperty('--accent',s);if($('primarySwatch'))$('primarySwatch').style.background=p;if($('secondarySwatch'))$('secondarySwatch').style.background=s;const hero=document.querySelector('.portal-hero');if(hero)hero.style.background=`linear-gradient(135deg,#fff 0%,${p}12 68%,${s}18 100%)`;const logo=document.querySelector('.logo');if(logo)logo.style.color=p;}
async function refreshSchoolIdentity(){
 const form=$('identityForm');
 if(form?.dataset.zelimuDirty==='true')return;
 const ident=await api(`/api/settings/${sid}/identity`);
 if(form){
  form.school_name.value=ident.name||'';form.motto.value=ident.motto||'';
  form.primary_color.value=ident.primary_color||'#17365D';form.secondary_color.value=ident.secondary_color||'#D9A441';
  form.address.value=ident.address||'';form.contact_phone.value=ident.contact_phone||'';form.contact_email.value=ident.contact_email||'';
 }
 applySchoolTheme(ident);
 if($('siteContactEmail'))$('siteContactEmail').textContent=ident.contact_email||'School contact email';
 if($('logoBox'))$('logoBox').innerHTML=ident.logo_url?`<img class="logo-preview" src="${esc(ident.logo_url)}" alt="School logo">`:'No logo uploaded yet.';
}

async function setupClassTeacherLearnerForm(){
    if(!isClassTeacher)return;
    try{
        const assignments=await api(`/api/people/${sid}/my-class-teacher-assignments`);state.classTeacherAssignments=assignments;
        const years=[...new Map(assignments.map(x=>[x.academic_year_id,{id:x.academic_year_id,year_label:x.year_label}])).values()];
        const classes=[...new Map(assignments.map(x=>[x.class_id,{id:x.class_id,name:x.class_name,stream:x.stream,year_id:x.academic_year_id,term_id:x.term_id}])).values()];
        opts($('ctLearnerYear'),years,x=>x.year_label,'Select academic year…');
        opts($('ctLearnerClass'),classes,x=>`${x.name} ${x.stream||''}`,'Select assigned class…');
        if(years[0])$('ctLearnerYear').value=years[0].id;
        if(classes[0])$('ctLearnerClass').value=classes[0].id;
        $('classTeacherAddLearnerWorkspace').onclick=()=>{
            const box=$('classTeacherAddBox');
            box.style.display=box.style.display==='none'?'block':'none';
        };
        $('classTeacherLearnerForm').onsubmit=async e=>{
            e.preventDefault();
            const b=Object.fromEntries(new FormData(e.target));
            const cls=classes.find(x=>x.id===b.class_id);
            const yr=years.find(x=>x.id===b.academic_year_id);
            if(!cls||!yr){$('ctLearnerMsg').textContent='Select your assigned class and academic year.';return;}
            b.academic_year_id=cls.year_id||yr.id;
            const asn=assignments.find(x=>x.class_id===cls.id && x.academic_year_id===b.academic_year_id);
            b.term_id=asn?.term_id||'';
            try{
                await api(`/api/people/${sid}/learners`,{method:'POST',body:b});
                $('ctLearnerMsg').textContent='Learner added successfully.';
                e.target.reset();
                $('ctLearnerYear').value=b.academic_year_id;
                $('ctLearnerClass').value=cls.id;
                await load();
            }catch(x){$('ctLearnerMsg').textContent=x.message;}
        };
    }catch(x){
        console.warn('Class teacher learner workspace:',x.message);
    }
}
async function setupMarkControl(){
  try{
    opts($('mcYear'),state.years,x=>x.year_label);
    opts($('mcClass'),roleAllowedClasses(state.classes),x=>`${x.name} ${x.stream||''}`.trim(),'Select class…');
    opts($('pubYear'),state.years,x=>x.year_label);
    const levels=state.classes.reduce((a,c)=>a.some(x=>x.id===c.school_level_id)?a:a.concat([{id:c.school_level_id,name:c.level_name}]),[]);
    if($('pubLevel'))opts($('pubLevel'),levels,x=>x.name,'Select grade…');
    if($('anLevel'))opts($('anLevel'),levels,x=>x.name,'All grades');
    if($('anClass'))opts($('anClass'),state.classes,x=>`${x.name} ${x.stream||''}`,'All classes');
    if(state.years[0]){
      for(const id of ['mcTerm','pubTerm','anTerm'])if($(id))await terms(state.years[0].id,$(id));
      await loadControlAssessments();
    }
  }catch(e){console.warn('Mark control centre:',e.message);}
}
async function load(){applyRoleView();if(isPlatformOwner){try{const ss=await api('/api/platform/schools');const sw=$('ownerSchoolSwitch');sw.style.display='block';sw.innerHTML=ss.map(x=>`<option value="${x.id}">${esc(x.name)} · ${x.status}</option>`).join('');sw.value=sid;sw.onchange=()=>{location.href='/dashboard.html?school_id='+encodeURIComponent(sw.value)};}catch(e){console.warn('Owner school switch unavailable',e.message)}}const results=await Promise.allSettled([api(`/api/school/${sid}/overview`),api(`/api/school/${sid}/structure`),api(`/api/school/${sid}/academic-years`),api(`/api/people/${sid}/classes`),api(`/api/people/${sid}/subjects`),api(`/api/people/${sid}/teachers`),api(`/api/people/${sid}/learners`),api(`/api/people/${sid}/assignments`),api(`/api/people/${sid}/class-teachers`)]);const [ovR,structureR,yearsR,classesR,subjectsR,teachersR,learnersR,assignmentsR,classTeachersR]=results;if(ovR.status!=='fulfilled')throw ovR.reason;const ov=ovR.value;const structure=structureR.status==='fulfilled'?structureR.value:[];const years=yearsR.status==='fulfilled'?yearsR.value:[];const classes=classesR.status==='fulfilled'?classesR.value:[];const subjects=subjectsR.status==='fulfilled'?subjectsR.value:[];const teachers=teachersR.status==='fulfilled'?teachersR.value:[];const learnersRaw=learnersR.status==='fulfilled'?learnersR.value:[];const learners=[...new Map(learnersRaw.map(x=>[x.id,x])).values()];const assignments=assignmentsR.status==='fulfilled'?assignmentsR.value:[];const classTeachers=classTeachersR.status==='fulfilled'?classTeachersR.value:[];Object.assign(state,{years,classes,subjects,teachers,learners,assignments,teacherAssignments:assignments,classTeacherAssignments:classTeachers,structure});initGradingEditor();await loadGradings();await loadClassLists();$('schoolTitle').textContent=`${ov.name} · ${ov.template_code}`;$('who').textContent=`${user.first_name||''} ${user.last_name||''} · ${user.role}`;$('learnerCount').textContent=ov.learner_count;$('teacherCount').textContent=ov.teacher_count;$('template').textContent=ov.template_code;$('structure').innerHTML=structure.map(x=>`<div class="item"><b>${x.section_name}</b> · ${x.name}</div>`).join('')||'No levels found.';opts($('classLevel'),structure.map(x=>({...x,id:x.level_id})),x=>`${x.section_name} · ${x.name}`);opts($('learnerClass'),classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`);opts($('aTeacher'),teachers,x=>`${x.staff_no} · ${x.first_name} ${x.last_name}`);opts($('ctTeacher'),teachers,x=>`${x.staff_no} · ${x.first_name} ${x.last_name}`);opts($('accountTeacher'),teachers,x=>`${x.staff_no} · ${x.first_name} ${x.last_name}`);opts($('aSubject'),subjects,x=>`${x.code} · ${x.name}`);opts($('asClass'),classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`,'Select class…');opts($('asSubject'),subjects,x=>`${x.code} · ${x.name}`,'Select subject…');opts($('aClass'),classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`);opts($('ctClass'),classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`);for(const id of ['aYear','ctYear','asYear','resYear','mYear','reportYear','learnerYear','mcYear','pubYear','anYear'])opts($(id),years,x=>x.year_label);opts($('mClass'),roleAllowedClasses(classes),x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`);if(years[0]){$('learnerYear').value=years[0].id;await Promise.all(['asTerm','resTerm','mTerm','reportTerm','dateTerm'].map(id=>terms(years[0].id,$(id))));await Promise.all(['aTerm','ctTerm'].map(id=>terms(years[0].id,$(id),true,'All terms (recommended)')));}opts($('reportLearner'),[],x=>`${x.first_name} ${x.last_name}`,'Select class first…');opts($('reportClass'),roleAllowedClasses(classes),x=>`${x.name} ${x.stream||''} · ${x.learner_count} learners`);opts($('resourceSubject'),subjects,x=>`${x.code||''} · ${x.name||''}`,'All / General');opts($('resourceClass'),classes,x=>`${x.name||''} ${x.stream||''}`,'All / General');opts($('resourceYear'),years,x=>x.year_label,'All years');opts($('resourceFilterSubject'),subjects,x=>`${x.code||''} · ${x.name||''}`,'All subjects');opts($('resourceFilterClass'),classes,x=>`${x.name||''} ${x.stream||''}`,'All classes');opts($('resourceFilterYear'),years,x=>x.year_label,'All years');$('years').innerHTML=years.map(y=>`<div class="item"><b>${esc(y.year_label)}</b> · ${esc(String(y.start_date||'').slice(0,10)||'No start date')} → ${esc(String(y.end_date||'').slice(0,10)||'No end date')} <span class="pill">${esc(y.status||'')}</span> <button type="button" class="btn mini secondary" data-year-edit="${y.id}">EDIT</button></div>`).join('')||'No academic years yet.';$('classes').innerHTML=classes.map(x=>`<div class="item class-card"><button type="button" class="class-open" data-class-id="${x.id}"><b>${x.name} ${x.stream||''}</b> · ${x.level_name||''}<span class="pill">${x.learner_count} learners</span></button><button type="button" class="btn danger class-delete" data-class-id="${x.id}" data-class-name="${esc(x.name+' '+(x.stream||''))}">Remove</button><button type="button" class="btn mini secondary edit-class" data-class-id="${x.id}">EDIT</button></div>`).join('')||'No active classes yet.';renderTeachers(teachers);renderLearnerFilters();renderLearners();opts($('assignmentClassFilter'),classes,x=>`${x.name} ${x.stream||''}`);opts($('assignmentTeacherFilter'),teachers,x=>`${x.first_name} ${x.last_name}`);opts($('assignmentSubjectFilter'),subjects,x=>`${x.code} · ${x.name}`);opts($('tamTeacher'),teachers,x=>`${x.staff_no||''} · ${x.first_name||''} ${x.last_name||''}`);opts($('tamClass'),classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`);opts($('tamSubject'),subjects,x=>`${x.code} · ${x.name}`);for(const id of ['tamYear'])opts($(id),years,x=>x.year_label);if(years[0])await terms(years[0].id,$('tamTerm'),true,'All terms (recommended)');renderAssignments();renderClassTeachers(classTeachers);opts($('leadershipTeacher'),teachers,x=>`${x.staff_no} · ${x.first_name} ${x.last_name}`);initPromotion();loadLeadership();loadUserControl();try{const ident=await api(`/api/settings/${sid}/identity`);$('identityForm').school_name.value=ident.name||'';$('identityForm').motto.value=ident.motto||'';$('identityForm').primary_color.value=ident.primary_color||'#17365D';$('identityForm').secondary_color.value=ident.secondary_color||'#D9A441';applySchoolTheme(ident);$('identityForm').address.value=ident.address||'';$('identityForm').contact_phone.value=ident.contact_phone||'';$('identityForm').contact_email.value=ident.contact_email||'';$('siteContactEmail').textContent=ident.contact_email||'School contact email';$('logoBox').innerHTML=ident.logo_url?`<img class="logo-preview" src="${ident.logo_url}" alt="School logo">`:'No logo uploaded yet.';try{const assets=await api(`/api/documents/${sid}/assets`);const stamp=assets.find(a=>a.asset_type==='STAMP');$('stampBox').innerHTML=stamp?`<img class="stamp-preview" src="${stamp.file_url}" alt="School stamp"><div class="muted small">Active stamp · effective ${esc(stamp.effective_from||'')}</div>`:'No active stamp uploaded yet.';}catch{} }catch(e){console.warn('School identity could not be loaded:',e.message);}await Promise.all([loadResources(),isTeacher?setupTeacher():Promise.resolve(),setupResultFilters(),loadParentControls(),isAdmin?setupMarkControl():Promise.resolve(),(isAdmin||isLeadership)?setupAnalytics():Promise.resolve()]);if(isClassTeacher){await setupClassTeacherLearnerForm();renderLearnerFilters();renderLearners();await setupClassTeacherWorkspace();}if(isTeacher||isClassTeacher)await loadClassLists();}
function renderTeachers(list){const q=($('teacherSearch').value||'').toLowerCase();const rows=list.filter(x=>`${x.staff_no} ${x.first_name} ${x.last_name} ${x.email||''} ${x.account_roles||''}`.toLowerCase().includes(q));$('teachers').innerHTML=rows.map(x=>`<button type="button" class="item person-card" data-teacher-id="${x.id}"><span class="avatar">${(x.first_name||'?')[0]}${(x.last_name||'')[0]}</span><span style="flex:1"><b>${esc(x.first_name||'')} ${esc(x.last_name||'')}</b><br><span class="muted small">${esc(x.staff_no||'')} · ${esc(x.email||'No email')}</span><br><span class="pill">${esc(x.account_roles||'NO LOGIN ROLE')} · Mark Entry: ${x.mark_entry_enabled?'ON':'OFF'}</span></span></button>`).join('')||'<div class="notice">No teachers match the search.</div>'}
function renderLearnerFilters(){
 opts($('learnerFilterYear'),state.years,x=>x.year_label);
 let classes=state.classes;
 if(isClassTeacher&&state.classTeacherAssignments?.length){
  const ids=new Set(state.classTeacherAssignments.map(x=>String(x.class_id)));
  classes=classes.filter(x=>ids.has(String(x.id)));
 }
 const classSelect=$('learnerFilterClass'),previous=classSelect?.value;
 opts(classSelect,classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`,'Select a class');
 if(!isClassTeacher&&(state.learners||[]).some(x=>!x.class_id))
  classSelect.insertAdjacentHTML('beforeend','<option value="__unassigned__">Unassigned / removed from class</option>');
 if(previous&&[...classSelect.options].some(option=>option.value===previous))classSelect.value=previous;
 const levels=[...new Map(classes.map(x=>[x.school_level_id,{id:x.school_level_id,name:x.level_name}])).values()];
 opts($('learnerFilterLevel'),levels,x=>x.name,'All levels');
 if(isClassTeacher&&classes[0])classSelect.value=classes[0].id;
}
function renderLearners(){
 const cls=$('learnerFilterClass').value;
 if(!cls){$('learners').innerHTML='';$('learnerDirectoryHint').style.display='block';return;}
 $('learnerDirectoryHint').style.display='none';
 const q=($('learnerSearch').value||'').toLowerCase(),status=$('learnerFilterStatus').value;
 const fullName=x=>[x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' ');
 const rows=state.learners.filter(x=>(cls==='__unassigned__'?!x.class_id:String(x.class_id)===String(cls))&&
  (!status||String(x.status||'ACTIVE').toUpperCase()===status)&&
  `${fullName(x)} ${x.admission_no||''}`.toLowerCase().includes(q))
  .sort((a,b)=>fullName(a).localeCompare(fullName(b),undefined,{sensitivity:'base',numeric:true}));
 const canEdit=['SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'].includes(user.role);
 $('learners').innerHTML=rows.map(x=>`<div class="item person-card learner-directory-card" data-learner-id="${esc(x.id)}">
  ${x.passport_photo_url?`<img class="passport-mini" src="${esc(x.passport_photo_url)}" alt="">`:`<span class="avatar">${esc((x.first_name||'?')[0])}${esc((x.last_name||'?')[0])}</span>`}
  <span class="learner-directory-details"><b>${esc(fullName(x))}</b><br><span class="muted small">${esc(x.admission_no||'Admission number not provided')} · ${esc(x.class_name||'Unassigned')} · ${esc(x.status||'ACTIVE')}</span></span>
  <span class="learner-directory-actions"><button type="button" class="btn mini secondary learner-action" data-action="view" data-learner-id="${esc(x.id)}">VIEW</button>
   ${canEdit?`<button type="button" class="btn mini secondary learner-action" data-action="edit" data-learner-id="${esc(x.id)}">EDIT</button>`:''}
   ${canEdit&&x.class_id?`<button type="button" class="btn mini danger learner-action" data-action="remove" data-learner-id="${esc(x.id)}">REMOVE FROM CLASS</button>`:''}
  </span>
 </div>`).join('')||'<div class="notice">No learners match this class/filter.</div>';
}

async function refreshLearnerRoster(classId){
 const currentYear=$('learnerFilterYear')?.value||'';
 const currentClass=String(classId||$('learnerFilterClass')?.value||'');
 const [classes,learners]=await Promise.all([
  api(`/api/people/${sid}/classes`),
  api(`/api/people/${sid}/learners`)
 ]);
 state.classes=classes;
 state.learners=[...new Map(learners.map(learner=>[learner.id,learner])).values()];
 renderLearnerFilters();
 if(currentYear&&state.years.some(year=>String(year.id)===String(currentYear)))$('learnerFilterYear').value=currentYear;
 if(currentClass==='__unassigned__')$('learnerFilterClass').value='__unassigned__';
 else if(currentClass&&state.classes.some(item=>String(item.id)===currentClass))$('learnerFilterClass').value=currentClass;
 renderLearners();
 await loadClassLists();
 if(currentClass&&currentClass!=='__unassigned__')await openClassList(currentClass);
 window.dispatchEvent(new CustomEvent('zelimu:learners-updated',{detail:{classId:currentClass}}));
}
window.zelimuRefreshLearnerRoster=refreshLearnerRoster;
async function removeLearnerFromClass(learnerId,classId){
 const learner=(state.learners||[]).find(item=>String(item.id)===String(learnerId));
 if(!learner)return alert('Learner is not available in the current school directory.');
 const yearId=$('learnerFilterYear')?.value||state.years?.[0]?.id;
 if(!yearId)return alert('Select the academic year before removing a learner from class.');
 const name=[learner.first_name,learner.middle_name,learner.last_name].filter(Boolean).join(' ');
 if(!confirm(`Remove ${name} from the selected academic year's class? The learner and all historical records will be preserved.`))return;
 const reason=prompt(`Reason for removing ${name} from class:`);
 if(reason===null)return;
 if(!reason.trim())return alert('A reason is required.');
 try{
  await api(`/api/people/${sid}/learners/${encodeURIComponent(learnerId)}/remove-from-class`,{
   method:'POST',body:{academic_year_id:yearId,reason:reason.trim()}
  });
  await refreshLearnerRoster(classId||learner.class_id);
  alert('Learner removed from class. The learner profile and historical records remain available.');
 }catch(error){alert(error.message||'Unable to remove learner from class.');}
}
document.getElementById('learners')?.addEventListener('click',event=>{
 const button=event.target.closest('.learner-action');
 if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 const {action,learnerId}=button.dataset;
 if(action==='view')openLearner(learnerId,false);
 else if(action==='edit')openLearner(learnerId,true);
 else if(action==='remove')removeLearnerFromClass(learnerId,$('learnerFilterClass')?.value);
},true);
document.getElementById('classListLearners')?.addEventListener('click',event=>{
 const edit=event.target.closest('.class-list-edit-learner');
 const remove=event.target.closest('.class-list-remove-learner');
 if(!edit&&!remove)return;
 event.preventDefault();event.stopImmediatePropagation();
 const learnerId=(edit||remove).dataset.learnerId;
 if(edit)openLearner(learnerId,true);
 else removeLearnerFromClass(learnerId,window._openClassListId||$('learnerFilterClass')?.value);
},true);
async function loadUserControl(){
  const box=$('userControlList'); if(!box||!isAdmin)return;
  try{
    const rows=await api(`/api/people/${sid}/user-roles`);
    const roles=['SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER','SENIOR_TEACHER','BURSAR','CLASS_TEACHER','TEACHER'];
    box.innerHTML=rows.map(r=>{
      const name=esc([r.first_name,r.last_name].filter(Boolean).join(' ')||r.email);
      return `<div class="item user-control-row" style="margin:10px 0">
        <div><b>${name}</b><br><span class="muted small">${esc(r.email)}${r.teacher_id?' · Teacher linked':' · No teacher profile linked'}</span>
        ${r.staff_no?`<br><span class="muted small">Staff No: ${esc(r.staff_no)}</span>`:''}</div>
        <div class="actions" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <label class="small">Role <select class="uc-role" data-id="${r.role_id}">${roles.map(x=>`<option value="${x}" ${x===r.role?'selected':''}>${x.replaceAll('_',' ')}</option>`).join('')}</select></label>
          <label class="small"><input type="checkbox" class="uc-active" data-id="${r.role_id}" ${r.is_active?'checked':''}> Account active</label>
          <label class="small"><input type="checkbox" class="uc-mark" data-id="${r.role_id}" ${r.mark_entry_enabled?'checked':''}> Mark Entry active</label>
          <button class="btn secondary uc-save" data-id="${r.role_id}" type="button">Save</button>
          <button class="btn secondary uc-reset" data-id="${r.role_id}" type="button">Reset password</button><button class="btn danger uc-remove" data-id="${r.role_id}" type="button">Remove role</button>
        </div>
      </div>`;
    }).join('')||'<div class="notice">No user roles have been assigned to this school yet.</div>';
  }catch(e){box.innerHTML=`<div class="notice">${esc(e.message)}</div>`;}
}
async function loadLeadership(){try{const r=await api(`/api/people/${sid}/leadership`);$('leadershipList').innerHTML=r.map(x=>`<div class="item assignment-card"><span><b>${x.first_name||''} ${x.last_name||''}</b><br><span class="muted small">${x.staff_no||''} · ${x.login_email||x.email||''}</span></span><span class="pill">${x.role.replaceAll('_',' ')}</span></div>`).join('')||'<div class="notice">No leadership roles assigned yet.</div>';}catch(e){$('leadershipList').innerHTML='<div class="notice">Leadership information is available to authorized administrators.</div>';}}
function renderAssignments(){const cq=$('assignmentClassFilter').value,tq=$('assignmentTeacherFilter').value,sq=$('assignmentSubjectFilter').value,q=($('assignmentSearch').value||'').toLowerCase(),period=state.academicPeriod;let rows=state.assignments.filter(x=>(!period||(String(x.academic_year_id)===period.yearId&&(!x.term_id||!period.termId||String(x.term_id)===period.termId)))&&(!cq||x.class_id===cq)&&(!tq||x.teacher_id===tq)&&(!sq||x.subject_id===sq)&&`${x.subject_name} ${x.class_name} ${x.teacher_first_name} ${x.teacher_last_name}`.toLowerCase().includes(q));$('assignmentSummary').textContent=`Showing ${rows.length} assignment${rows.length===1?'':'s'}; inactive assignments are retained for history.`;$('assignments').innerHTML=rows.map(x=>`<div class="item assignment-card"><span><b>${esc(x.subject_name)}</b><br><span class="muted small">${esc(x.class_name)} ${esc(x.stream||'')} · ${esc(x.level_name||'')} · ${esc(x.year_label)} ${esc(x.term_name||'All terms')}</span></span><span class="pill">${esc(x.teacher_first_name)} ${esc(x.teacher_last_name)} · ${x.is_active===false?'INACTIVE':'ACTIVE'}</span></div>`).join('')||'<div class="notice">No assignments match the filters.</div>';}
function renderClassTeachers(list){
 const box=$('classTeachers');if(!box)return;
 const rows=(list||[]).filter(x=>x&&x.class_id);
 const candidates=(state.teachers||[]).filter(teacher=>{
  if(!teacher.user_id||teacher.is_active===false)return false;
  const accountRoles=String(teacher.account_roles||'').split(',').map(role=>role.trim().toUpperCase());
  return accountRoles.every(role=>['TEACHER','CLASS_TEACHER','NO LOGIN ROLE'].includes(role));
 });
 box.innerHTML=rows.map((x,index)=>{
  const teacherName=[x.teacher_first_name,x.teacher_last_name].filter(Boolean).join(' ')||'Teacher';
  const className=[x.class_name,x.stream].filter(Boolean).join(' ')||state.classes.find(cls=>String(cls.id)===String(x.class_id))?.name||'Class';
  const options=candidates.filter(teacher=>String(teacher.id)!==String(x.teacher_id))
   .map(teacher=>`<option value="${esc(teacher.id)}">${esc([teacher.first_name,teacher.last_name].filter(Boolean).join(' '))} · ${esc(teacher.staff_no||'')}</option>`).join('');
  return `<div class="item assignment-card class-teacher-card" data-assignment-id="${esc(x.id||index)}">
   <span><b>${esc(teacherName)} · CLASS TEACHER</b><br><span class="muted small">Class: ${esc(className)} · ${esc(x.level_name||'')} · ${esc(x.year_label||'')} · ${esc(x.term_name||'All terms')}</span></span>
   <span class="actions" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
    <button type="button" class="btn mini secondary class-teacher-select" data-teacher-id="${esc(x.teacher_id)}" data-class-id="${esc(x.class_id)}">Manage</button>
    <label class="small">Change Class Teacher
     <select class="class-teacher-replacement" aria-label="Choose replacement Class Teacher for ${esc(className)}">
      <option value="">Select teacher…</option>${options}
     </select>
    </label>
    <button type="button" class="btn mini class-teacher-reassign" data-teacher-id="${esc(x.teacher_id)}" data-class-id="${esc(x.class_id)}" data-year-id="${esc(x.academic_year_id)}" data-term-id="${esc(x.term_id||'')}" ${options?'':'disabled'}>Save change</button>
   </span>
  </div>`;
 }).join('')||'<div class="notice">No Class Teacher assignments found for this school.</div>';
}
safeOn('classTeachers','click',async event=>{
 const button=event.target.closest('.class-teacher-reassign');if(!button)return;
 const card=button.closest('.class-teacher-card'),select=card?.querySelector('.class-teacher-replacement'),teacherId=select?.value;
 if(!teacherId)return alert('Select a replacement teacher first.');
 const classLabel=card.querySelector('.muted')?.textContent?.trim()||'this class';
 if(!confirm(`Change the Class Teacher for ${classLabel}?`))return;
 button.disabled=true;
 try{
  await api(`/api/people/${sid}/class-teachers`,{method:'POST',body:{
   teacher_id:teacherId,class_id:button.dataset.classId,
   academic_year_id:button.dataset.yearId,term_id:button.dataset.termId||''
  }});
  await load();
  alert('Class Teacher assignment updated.');
 }catch(error){alert(error.message);button.disabled=false;}
});
async function openLearner(id,editMode=false){
 const cached=state.learners.find(x=>String(x.id)===String(id));if(!cached)return;
 const yearId=$('learnerFilterYear')?.value||state.years?.[0]?.id||'';
 const modal=$('profileModal');modal.classList.add('open');modal.setAttribute('aria-hidden','false');
 $('profileContent').innerHTML='<div class="notice">Loading learner profile…</div>';
 let details;
 try{
  details=await api(`/api/people/${sid}/learners/${encodeURIComponent(id)}/profile${yearId?'?academic_year_id='+encodeURIComponent(yearId):''}`);
 }catch(error){
  $('profileContent').innerHTML=`<div class="notice" role="alert">Unable to load learner profile: ${esc(error.message)}</div>`;
  return;
 }
 const l=details.learner,p=details.admission_profile||{},enrollment=details.enrollment;
 const canEdit=['SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'].includes(user.role);
 const selectedClass=enrollment?.class_id||l.class_id||'';
 const classOptions=(state.classes||[]).map(c=>`<option value="${esc(c.id)}" ${String(c.id)===String(selectedClass)?'selected':''}>${esc(`${c.name||''} ${c.stream||''} · ${c.level_name||''}`.trim())}</option>`).join('');
 const yearOptions=(state.years||[]).map(y=>`<option value="${esc(y.id)}" ${String(y.id)===String(yearId)?'selected':''}>${esc(y.year_label)}</option>`).join('');
 $('profileContent').innerHTML=`<div class="profile-hero">${l.passport_photo_url?`<img class="profile-photo" src="${esc(l.passport_photo_url)}" alt="Learner passport">`:`<div class="profile-photo avatar">${esc((l.first_name||'?')[0])}${esc((l.last_name||'?')[0])}</div>`}<div><h2>${esc([l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' '))}</h2><p class="muted">${esc(enrollment?.class_name||l.class_name||'Unassigned')} ${esc(enrollment?.stream||l.stream||'')} · ${esc(l.level_name||'')}</p></div></div>
 <div class="profile-grid"><div><b>Admission number</b><br>${esc(l.admission_no||'Not provided')}</div><div><b>Assessment No.</b><br>${esc(l.assessment_no||'Not provided')}</div><div><b>Status</b><br>${l.is_active===false?'Inactive':'Active'}</div><div><b>Gender</b><br>${esc(l.gender||'Not specified')}</div><div><b>Section</b><br>${esc(l.section_name||'—')}</div></div>
 ${canEdit&&editMode?`<form id="learnerEditForm" class="card-subsection"><h3>Edit learner profile</h3>
  <fieldset><legend>A · Personal information</legend><div class="grid">
   <label>First name<input name="first_name" required maxlength="100" value="${esc(l.first_name||'')}"></label>
   <label>Middle name<input name="middle_name" maxlength="100" value="${esc(l.middle_name||'')}"></label>
   <label>Last name<input name="last_name" required maxlength="100" value="${esc(l.last_name||'')}"></label>
   <label>Admission number<input name="admission_no" maxlength="60" value="${esc(l.admission_no||'')}"></label>
   <label>Assessment number<input name="assessment_no" maxlength="60" value="${esc(l.assessment_no||'')}"></label>
   <label>Date of birth<input name="date_of_birth" type="date" value="${esc(l.date_of_birth?String(l.date_of_birth).slice(0,10):'')}"></label>
   <label>Gender<input name="gender" maxlength="40" value="${esc(l.gender||'')}"></label>
   <label>CBC pathway<input name="cbc_pathway" maxlength="120" value="${esc(l.cbc_pathway||'')}"></label>
   <label>Legacy parent phone<input name="parent_phone" type="tel" value="${esc(l.parent_phone||'')}"></label>
  </div></fieldset>
  <fieldset><legend>B · Admission information</legend><div class="grid">
   <label>Admission date<input name="admission_date" type="date" value="${esc(p.admission_date?String(p.admission_date).slice(0,10):'')}"></label>
   <label>Admission type<select name="admission_type"><option value="NEW" ${p.admission_type==='NEW'?'selected':''}>New</option><option value="TRANSFER" ${p.admission_type==='TRANSFER'?'selected':''}>Transfer</option><option value="READMISSION" ${p.admission_type==='READMISSION'?'selected':''}>Readmission</option></select></label>
   <label>Previous school<input name="previous_school" maxlength="200" value="${esc(p.previous_school||'')}"></label>
   <label>County<input name="county" maxlength="100" value="${esc(p.county||'')}"></label>
   <label>Sub-county<input name="sub_county" maxlength="100" value="${esc(p.sub_county||'')}"></label>
   <label>Documents pending<textarea name="documents_pending" maxlength="500">${esc(p.documents_pending||'')}</textarea></label>
  </div></fieldset>
  <fieldset><legend>C · Academic information</legend><div class="grid">
   <label>Academic year<select name="academic_year_id">${yearOptions}</select></label>
   <label>Current class<select name="class_id"><option value="">Select class</option>${classOptions}</select></label>
   <label>Learner status<select name="is_active"><option value="true" ${l.is_active!==false?'selected':''}>Active</option><option value="false" ${l.is_active===false?'selected':''}>Inactive</option></select></label>
   <label class="learner-movement-reason" hidden>Class change reason<input name="movement_reason" maxlength="500" placeholder="Required when changing class"></label>
   <label class="learner-movement-reason" hidden>Effective date<input name="effective_date" type="date"></label>
  </div></fieldset>
  <fieldset><legend>D · Parent and guardian details</legend><p class="muted small">Linked guardian records, consent and alternate contacts are managed in the class-first Guardian Management workspace. Editing the learner will not overwrite linked guardian records.</p><div class="grid">
   <label>Guardian relationship<input name="guardian_relationship" maxlength="100" value="${esc(p.guardian_relationship||'')}"></label>
   <label>Guardian alternate phone<input name="guardian_alt_phone" type="tel" value="${esc(p.guardian_alt_phone||'')}"></label>
   <label>Guardian occupation<input name="guardian_occupation" maxlength="120" value="${esc(p.guardian_occupation||'')}"></label>
  </div></fieldset>
  <fieldset><legend>E · Emergency, health and residence support</legend><div class="grid">
   <label>Emergency contact name<input name="emergency_name" maxlength="150" value="${esc(p.emergency_name||'')}"></label>
   <label>Emergency contact phone<input name="emergency_phone" type="tel" value="${esc(p.emergency_phone||'')}"></label>
   <label>Allergies<input name="allergies" maxlength="500" value="${esc(p.allergies||'')}"></label>
   <label>Medical notes<textarea name="medical_notes" maxlength="1000">${esc(p.medical_notes||'')}</textarea></label>
   <label>Learning support<textarea name="learning_support" maxlength="1000">${esc(p.learning_support||'')}</textarea></label>
   <label>Home / residence details<textarea name="home_address" maxlength="500">${esc(p.home_address||'')}</textarea></label>
   <label>Residence type<input name="residence_type" maxlength="100" value="${esc(p.residence_type||'')}"></label>
   <label>Transport route<input name="transport_route" maxlength="150" value="${esc(p.transport_route||'')}"></label>
   <label><input name="transport_required" type="checkbox" value="true" ${p.transport_required?'checked':''}> Transport required</label>
  </div></fieldset>
  <button class="btn primary" type="submit">Save changed fields</button> <span id="learnerEditMsg" class="muted small" role="status"></span></form>`:''}
 ${canEdit&&editMode?`<form id="learnerPhotoForm" class="card-subsection" enctype="multipart/form-data"><h3>Passport photograph</h3><p class="muted small">Upload or replace the learner passport photo (PNG, JPG or WEBP, up to 3MB).</p><input name="photo" type="file" accept="image/png,image/jpeg,image/webp" required><button class="btn" type="submit">Upload / Replace Photo</button> <span id="learnerPhotoMsg" class="muted small"></span></form>`:''}
 <div class="tabs mini-tabs"><span class="pill">Profile</span><span class="pill">Academic history</span><span class="pill">Reports</span><span class="pill">Movement</span></div><div class="notice">This learner remains one identity across academic years. Historical enrollment, marks, reports and attendance are preserved.</div>`;
 if(canEdit&&editMode){
  const form=$('learnerEditForm');
  form.__initialValues=Object.fromEntries(new FormData(form));
  const classSelect=form.elements.namedItem('class_id'),yearSelect=form.elements.namedItem('academic_year_id'),reasonFields=form.querySelectorAll('.learner-movement-reason');
  const showMovementReason=()=>reasonFields.forEach(field=>{field.hidden=String(classSelect.value)!==String(form.__initialValues.class_id||'');});
  classSelect.addEventListener('change',showMovementReason);
  yearSelect.addEventListener('change',async()=>{
   try{
    const updated=await api(`/api/people/${sid}/learners/${encodeURIComponent(id)}/profile?academic_year_id=${encodeURIComponent(yearSelect.value)}`);
    const classId=updated.enrollment?.class_id||'';
    classSelect.value=classId;
    form.__initialValues.academic_year_id=yearSelect.value;
    form.__initialValues.class_id=classSelect.value;
    showMovementReason();
   }catch(error){$('learnerEditMsg').textContent=error.message;}
  });
  form.addEventListener('submit',async e=>{
   e.preventDefault();
   const values=Object.fromEntries(new FormData(form)),payload={};
   for(const [field,value] of Object.entries(values)){
    if(['movement_reason','effective_date','transport_required'].includes(field))continue;
    if(value!==String(form.__initialValues[field]??''))payload[field]=value;
   }
   const transport=form.elements.namedItem('transport_required');
   if(transport.checked!==Boolean(form.__initialValues.transport_required==='true'))payload.transport_required=transport.checked;
   const classChanged=String(values.class_id||'')!==String(form.__initialValues.class_id||'');
   if(classChanged){
    payload.academic_year_id=values.academic_year_id;
    payload.movement_reason=values.movement_reason;
    payload.effective_date=values.effective_date;
   }
   if(!Object.keys(payload).length){$('learnerEditMsg').textContent='No fields changed.';return;}
   try{
    await api(`/api/people/${sid}/learners/${encodeURIComponent(id)}`,{method:'PATCH',body:payload});
    $('learnerEditMsg').textContent='Learner details saved successfully.';
    await refreshLearnerRoster(classChanged?values.class_id:l.class_id);
    await openLearner(id,true);
   }catch(error){$('learnerEditMsg').textContent=error.message;}
  });
  $('learnerPhotoForm').addEventListener('submit',async e=>{
   e.preventDefault();try{
    const photo=new FormData(e.target).get('photo');
    if(!photo||!photo.size){$('learnerPhotoMsg').textContent='Select a photograph first.';return;}
    await api(`/api/documents/${sid}/learner/${encodeURIComponent(id)}/photo`,{method:'POST',body:new FormData(e.target)});
    $('learnerPhotoMsg').textContent='Passport photograph uploaded successfully.';
    await refreshLearnerRoster(l.class_id);await openLearner(id,true);
   }catch(error){$('learnerPhotoMsg').textContent=error.message;}
  });
 }
}
window.zelimuOpenLearnerProfile=id=>{
 const learner=state.learners.find(x=>String(x.id)===String(id));
 if(!learner){alert('This learner is not available in the current dashboard records.');return;}
 showSection('people');
 if($('learnerFilterClass')){$('learnerFilterClass').value=learner.class_id;renderLearners();}
 openLearner(id);
};

function safeOn(id,event,handler){const el=$(id);if(el)el.addEventListener(event,handler);return el;}
function setBusy(btn,busy,text){if(!btn)return;btn.disabled=busy;if(busy){btn.dataset.oldText=btn.textContent;btn.textContent=text||'Working…';}else if(btn.dataset.oldText){btn.textContent=btn.dataset.oldText;delete btn.dataset.oldText;}}
const MANAGED_SECTIONS=['feeStructurePrint','documentCentre','leavingCertificates','operations_workspace','biometrics','pm24_workspace','teacherMarking','identity','parents','documents','announcements','billing','resources','academic','classLists','people','zelimuAdmissionsWorkspaceV2','userControl','assign','assess','gradingSystems','markControl','publishResults','results','merit','analytics','leadership','reports','resultsCentre'];
let zelimuLearnerFormHomeMarker=null;
function restoreLearnerFormToPeople(){
 const form=$('learnerForm'),marker=zelimuLearnerFormHomeMarker;
 if(!form||!marker?.parentNode||form.parentNode===marker.parentNode)return;
 marker.parentNode.insertBefore(form,marker.nextSibling);
}
function portalSyncNotice(message,showRefresh=false){
 let notice=$('portalSyncNotice');
 if(!notice){notice=document.createElement('div');notice.id='portalSyncNotice';notice.className='notice';notice.setAttribute('role','status');document.querySelector('main.page,main')?.prepend(notice);}
 notice.replaceChildren(document.createTextNode(message));
 if(showRefresh){const button=document.createElement('button');button.type='button';button.className='btn secondary';button.textContent='Refresh this section';button.addEventListener('click',()=>{if(!confirm('Refreshing may discard unsaved changes in this section. Continue?'))return;document.querySelectorAll('[data-zelimu-dirty="true"]').forEach(el=>el.setAttribute('data-zelimu-dirty','false'));refreshVisibleModule(true).catch(error=>portalSyncNotice(`Unable to refresh this section: ${error.message}`));});notice.append(' ',button);}
 notice.hidden=false;
}
function hidePortalSyncNotice(){const notice=$('portalSyncNotice');if(notice)notice.hidden=true;}
function activePortalModule(){
 const section=document.querySelector('.nav-managed-section.nav-active');
 const target=section?.id||'';
 const activeButton=document.querySelector('#navTabs button.active');
 const pm24Match=String(activeButton?.dataset.target||'').match(/^pm24_(\d+)$/);
 const panelNumber=Number($('pm24_workspace')?.dataset.moduleId||0);
 return {target,pm24Number:target==='pm24_workspace'?(pm24Match?Number(pm24Match[1]):panelNumber||null):null};
}
async function refreshModuleOnOpen(target,force=false){
 if(!target||target==='pm24_workspace')return;
 if(!force&&document.querySelector('[data-zelimu-dirty="true"]')){portalSyncNotice('A form has unsaved changes. Save or discard them before refreshing this section.',true);return;}
 hidePortalSyncNotice();
 if(['people','academic','assign','classLists','teacherMarking'].includes(target)){await load();return;}
 if(target==='parents'){await loadParentControls();return;}
 if(target==='userControl'){await loadUserControl();return;}
 if(target==='leadership'){await loadLeadership();return;}
 if(target==='identity'){await refreshSchoolIdentity();return;}
 if(target==='documents'){
  await refreshSchoolIdentity();
  const assets=await api(`/api/documents/${sid}/assets`),stamp=assets.find(asset=>asset.asset_type==='STAMP');
  if($('stampBox'))$('stampBox').innerHTML=stamp?`<img class="stamp-preview" src="${esc(stamp.file_url)}" alt="School stamp"><div class="muted small">Active stamp · effective ${esc(stamp.effective_from||'')}</div>`:'No active stamp uploaded yet.';
  return;
 }
 if(target==='documentCentre'){await window.zelimuRefreshDocumentCentre?.();return;}
 if(target==='leavingCertificates'){await window.zelimuRefreshLeavingCertificates?.();return;}
 if(target==='feeStructurePrint'){await window.zelimuRefreshFeeStructures?.();return;}
 if(target==='operations_workspace'){
  const frame=$('operationsFrame');
  if(frame?.dataset.type&&frame.contentDocument?.readyState==='complete')frame.contentWindow.postMessage({type:'zelimu:refresh-operations',schoolId:sid},location.origin);
  return;
 }
 if(target==='resources'){await loadResources();return;}
 if(target==='assess'||target==='markControl'){await setupMarkControl();return;}
 if(target==='gradingSystems'){await loadGradings();return;}
 if(target==='merit'){await loadMeritAssessments();await generateMerit();return;}
 if(target==='analytics'){await setupAnalytics();return;}
 if(target==='publishResults'){await loadClassOverview();await loadPublicationHistory();return;}
 if(target==='billing'){await loadBilling();return;}
 if(target==='results'){await setupResultFilters();await loadResults();return;}
 if(target==='reports'){await loadClassReportRegister();return;}
 if(target==='resultsCentre'){await window.ZRC?.refresh?.();return;}
}
async function refreshVisibleModule(force=false){
 const {target,pm24Number}=activePortalModule();
 if(pm24Number){await refreshModuleOnOpen('pm24_workspace',force);if(force)await openPM24(pm24Number);return;}
 await refreshModuleOnOpen(target,force);
}
function syncDomainAffectsModule(domain,target,pm24Number){
 if(domain==='all')return true;
 const sectionMap={
  people:['people','academic','assign','classLists','teacherMarking','parents','attendance','discipline','reports','results','userControl','leadership'],
  academic:['people','academic','assign','classLists','teacherMarking','attendance','reports','results','merit','analytics','assess','markControl','publishResults'],
  assessment:['assess','markControl','teacherMarking','results','reports','merit','analytics','publishResults','resultsCentre'],
  marks:['teacherMarking','results','reports','merit','analytics','publishResults','resultsCentre'],
  results:['results','reports','merit','analytics','publishResults','resultsCentre','announcements'],
  guardians:['parents','announcements'],
  finance:['schoolFinance','feeStructurePrint'],
  resources:['resources'],
  identity:['identity','documents','resultsCentre'],
  accounts:['people','assign','userControl','leadership'],
  documents:['documentCentre','leavingCertificates','feeStructurePrint'],
  attendance:['attendance'],
  discipline:['discipline'],
  timetable:['timetable'],
  inventory:['inventory'],
  operations:['operations_workspace']
 };
 if(pm24Number){
  const moduleMap={people:[3,4,5,6,8,11,13,14,19,25,26,27],academic:[3,4,6,7,8,9,10,11,12,13,19,20],assessment:[7,8,9,10,11,12,20],marks:[8,9,10,11,12,20],results:[9,10,11,12,20],guardians:[5,15],finance:[28],resources:[16,25],identity:[16,21],accounts:[2,3,27],documents:[16],attendance:[13],discipline:[14],timetable:[19],inventory:[18]};
  return Boolean(moduleMap[domain]?.includes(pm24Number));
 }
 return Boolean(sectionMap[domain]?.includes(target));
}
async function refreshForPortalChange(detail){
 if(detail?.source==='iframe-local')return;
 const {target,pm24Number}=activePortalModule(),domain=detail?.domain||'all';
 if(!syncDomainAffectsModule(domain,target,pm24Number))return;
 const workspace=pm24Number?$('pm24_workspace'):document.getElementById(target);
 if(workspace?.dataset.zelimuDirty==='true'||document.querySelector('form[data-zelimu-dirty="true"]')){
  portalSyncNotice('New school data is available. Your unsaved changes are preserved; refresh this section when ready.',true);return;
 }
 hidePortalSyncNotice();
 if(['people','academic'].includes(domain)||domain==='all'&&(pm24Number&&[3,4,5,6,7,8,9,11,13,19,26,27].includes(pm24Number))){
  await load();
  if(pm24Number){await openPM24(pm24Number);return;}
  if(target==='classLists'&&window._openClassListId)await openClassList(window._openClassListId);
  if(target==='results'){await setupResultFilters();await loadResults();}
  if(target==='parents')await loadParentControls();
  return;
 }
 if(pm24Number){await openPM24(pm24Number);return;}
 await refreshModuleOnOpen(target,true);
}
function schedulePortalRefresh(detail){
 if(detail?.source==='iframe-local')return;
 const pending=schedulePortalRefresh.pending||(schedulePortalRefresh.pending=[]);
 pending.push(detail);
 clearTimeout(schedulePortalRefresh.timer);
 schedulePortalRefresh.timer=setTimeout(()=>{
  const changes=schedulePortalRefresh.pending.splice(0),domains=[...new Set(changes.map(change=>change.domain||'all'))];
  const change={domain:domains.length===1?domains[0]:'all',source:changes.some(item=>item.source==='remote')?'remote':'local'};
  refreshForPortalChange(change).catch(error=>{
   console.error('Portal data refresh failed:',error);
   portalSyncNotice(`New data could not be loaded: ${error.message}`,true);
  });
 },350);
}
function enterZelimuModuleView(){
  document.body?.classList.add('z7-module-open');
  const display=document.getElementById('zelimuWorkspaceDisplay');
  if(!display)return;
  let close=display.querySelector(':scope > .z7-module-close');
  if(!close){
    close=document.createElement('button');
    close.type='button';
    close.className='z7-module-close';
    close.textContent='← Back to dashboard';
    close.setAttribute('aria-label','Return to dashboard');
    close.addEventListener('click',()=>{
      document.body.classList.remove('z7-module-open');
      document.querySelectorAll('.nav-managed-section.nav-active').forEach(section=>section.classList.remove('nav-active'));
      document.querySelectorAll('#navTabs button.active').forEach(button=>button.classList.remove('active'));
      window.scrollTo({top:0,behavior:'instant'});
    });
    display.prepend(close);
  }
  close.hidden=false;
}
function showSection(id,skipFreshness=false){
  document.getElementById('zelimuAdmissionsWorkspaceV2')?.classList.remove('nav-active');
  // The 24-module navigation has its own controller (openPM24). Never let
  // the legacy section controller reinterpret pm24_1..pm24_24 as teacherMarking.
  if(/^pm24_\d+$/.test(String(id))){restoreLearnerFormToPeople();return;}
  const target=MANAGED_SECTIONS.includes(id)?id:'teacherMarking';
  if(target==='analytics'||target==='merit'){
    showSection('resultsCentre',true);
    if(window.ZRC)window.ZRC.refresh(target==='merit'?'merit':'analytics');
    return;
  }
  const selected=$(target);
  if(!selected || selected.classList.contains('role-hidden')) return;
  if(target!=='zelimuAdmissionsWorkspaceV2')restoreLearnerFormToPeople();
  enterZelimuModuleView();
  if(target==='biometrics'){fillBiometricPeople();loadBiometrics();}
  if(target==='resultsCentre'&&window.ZRC)window.ZRC.activate();
  MANAGED_SECTIONS.forEach(sectionId=>{
    const el=$(sectionId);
    if(!el)return;
    el.classList.toggle('nav-active',sectionId===target);
    if(sectionId===target)el.setAttribute('aria-current','page');
    else el.removeAttribute('aria-current');
  });
  const display=$('zelimuWorkspaceDisplay');
  if(display){
    display.scrollTop=0;
    display.scrollIntoView({behavior:'instant',block:'start'});
  }
  selected.scrollTop=0;
  selected.setAttribute('tabindex','-1');
  selected.focus({preventScroll:true});
  const nav=$('navTabs');
  if(nav)nav.querySelectorAll('button[data-target]').forEach(b=>{
    const active=b.dataset.target===target;
    b.classList.toggle('active',active);
    if(active)b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  });
  if(!skipFreshness)refreshModuleOnOpen(target).catch(error=>{
    console.error(`Unable to refresh ${target} when opened:`,error);
    portalSyncNotice(`Unable to refresh this section: ${error.message}`);
  });
}
async function loadBiometrics(){
 const msg=$('bioMessage');if(!msg)return;
 try{
 const d=await api(`/api/biometrics/${sid}/summary`);
 $('bioKpis').innerHTML=`<div class="analytics-kpi"><span>Devices planned</span><strong>${d.devices.length}</strong></div><div class="analytics-kpi"><span>Recorded events</span><strong>${d.events.length}</strong></div><div class="analytics-kpi"><span>Device connection</span><strong>Not connected</strong></div>`;
 $('bioDevices').innerHTML=d.devices.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.manufacturer||'—')}</td><td>${esc(x.model||'—')}</td><td>${esc(x.status)}</td></tr>`).join('')||'<tr><td colspan="4">No devices registered yet.</td></tr>';
 $('bioEvents').innerHTML=d.events.map(x=>`<tr><td>${esc(new Date(x.event_time).toLocaleString())}</td><td>${esc(x.person_type)} · ${esc(x.person_id)}</td><td>${esc(x.event_type)}</td><td>${esc(x.source)}</td><td>${esc(x.verification_status)}</td></tr>`).join('')||'<tr><td colspan="5">No attendance events yet.</td></tr>';
 msg.textContent='Device and attendance register loaded. Real biometric integration remains disabled until a compatible device is configured.';
 }catch(e){msg.textContent=e.message;}
}
function fillBiometricPeople(){
 const type=$('bioManualForm')?.elements?.namedItem('person_type')?.value||'LEARNER';
 const people=type==='LEARNER'?(state.learners||[]):(state.teachers||[]);
 const sel=$('bioPerson');if(!sel)return;sel.replaceChildren(new Option('Select '+(type==='LEARNER'?'learner':'teacher'),'') );
 people.filter(p=>p.is_active!==false).forEach(p=>sel.add(new Option([p.first_name,p.middle_name,p.last_name].filter(Boolean).join(' ')+' · '+(p.admission_no||p.staff_no||''),p.id)));
}
safeOn('bioRefresh','click',loadBiometrics);
safeOn('bioDeviceForm','submit',async e=>{e.preventDefault();try{await api(`/api/biometrics/${sid}/devices`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await loadBiometrics()}catch(x){$('bioMessage').textContent=x.message}});
safeOn('bioManualForm','submit',async e=>{e.preventDefault();try{await api(`/api/biometrics/${sid}/manual-attendance`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});await loadBiometrics()}catch(x){$('bioMessage').textContent=x.message}});
safeOn('bioManualForm','change',e=>{if(e.target.name==='person_type')fillBiometricPeople()});
function wireNavigation(){
  const nav=$('navTabs');
  if(nav)nav.addEventListener('click',e=>{
    const b=e.target.closest('button[data-target]');
    if(!b || b.disabled || b.classList.contains('role-hidden'))return;
    e.preventDefault();
    const target=String(b.dataset.target||'');
    if(/^pm24_\d+$/.test(target))return;
    if(b.dataset.admissionLink==='true'){zelimuOpenAdmissionsV1();return;}
    showSection(target);
  });
}
function wireSignOut(){safeOn('signOut','click',()=>{localStorage.removeItem('token');localStorage.removeItem('user');location.replace('/login.html');});}
safeOn('passwordForm','submit',async e=>{e.preventDefault();const n=$('newPassword').value,c=$('confirmPassword').value,m=$('passwordMessage');m.style.display='block';if(n!==c){m.textContent='New passwords do not match.';return;}try{const r=await api('/api/auth/change-password',{method:'POST',body:{current_password:$('currentPassword').value,new_password:n}});if(r.token)localStorage.setItem('token',r.token);m.textContent=r.message;$('passwordForm').reset();}catch(x){m.textContent=x.message;}});
async function refreshAfterChange(message){if(message)alert(message);await load();}
async function loadResults(){
 const y=$('resYear')?.value,t=$('resTerm')?.value;if(!y||!t)return alert('Select academic year and term first.');
 const b=$('loadResults');setBusy(b,true,'Loading…');
 try{const qs=new URLSearchParams({academic_year_id:y,term_id:t});if($('resClass')?.value)qs.set('class_id',$('resClass').value);if($('resSubject')?.value)qs.set('subject_id',$('resSubject').value);if($('resAssessment')?.value)qs.set('assessment_id',$('resAssessment').value);const r=await api(`/api/assessments/${sid}/marks?${qs}`);$('resultRows').innerHTML=r.map(x=>`<tr><td>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</td><td>${esc(x.admission_no||'—')}</td><td>${esc(x.class_name||'')} ${esc(x.stream||'')}</td><td>${esc(x.subject_name||'')}</td><td>${esc(x.assessment_name||'')}</td><td><b>${x.mark??'—'}</b></td><td>${x.max_mark??'—'}</td></tr>`).join('')||'<tr><td colspan="7">No saved marks found for this selection.</td></tr>';}catch(e){$('resultRows').innerHTML=`<tr><td colspan="7">${esc(e.message)}</td></tr>`;}finally{setBusy(b,false);}
}
function fmtMark(v){const n=Number(v);return Number.isFinite(n)?(Math.abs(n-Math.round(n))<0.00001?String(Math.round(n)):n.toFixed(2).replace(/0+$/,'').replace(/\.$/,'')):'—';}
async function loadMeritAssessments(){const y=$('mYear')?.value,t=$('mTerm')?.value,c=$('mClass')?.value,el=$('mAssessment');if(!el)return;if(!y||!t||!c){el.innerHTML='<option value="">All configured main exams</option>';return;}try{const rows=await api(`/api/assessments/${sid}/${y}/${t}`);const filtered=(rows||[]).filter(a=>(a.class_id==null||String(a.class_id)===String(c))&&['OPENER','MID_TERM','END_TERM'].includes(String(a.assessment_type||'').toUpperCase()));const byType=new Map();for(const a of filtered){const type=String(a.assessment_type||'').toUpperCase();if(!byType.has(type))byType.set(type,a);}const unique=[...byType.values()];const order={OPENER:1,MID_TERM:2,END_TERM:3};unique.sort((a,b)=>(order[String(a.assessment_type||'').toUpperCase()]||9)-(order[String(b.assessment_type||'').toUpperCase()]||9)||Number(a.assessment_order||0));const labels={OPENER:'Opener',MID_TERM:'Mid Term',END_TERM:'End Term'};el.innerHTML='<option value="">All configured main exams</option>'+unique.map(a=>`<option value="${esc(a.id)}">${esc(a.canonical_name||labels[String(a.assessment_type||'').toUpperCase()]||a.name||a.assessment_type)}</option>`).join('');}catch(e){el.innerHTML='<option value="">All configured main exams</option>';console.warn('Merit assessments unavailable',e.message);}}
async function generateMerit(){const y=$('mYear')?.value,t=$('mTerm')?.value,c=$('mClass')?.value,a=$('mAssessment')?.value;if(!y||!t||!c)return alert('Select academic year, term and class first.');const b=$('generateMerit');setBusy(b,true,'Generating…');try{const qs=new URLSearchParams({academic_year_id:y,term_id:t,class_id:c});if(a)qs.set('assessment_id',a);const r=await api(`/api/merit/${sid}?${qs.toString()}`);const rows=r.rows||[];
 if(!rows.length && r.diagnostics){$('meritStatus').textContent='No merit data was generated — see the explanation below.';$('meritRows').innerHTML=`<div class="notice"><b>Why nothing was generated:</b><br>${esc(r.diagnostics)}</div>`;return;}
 const assessmentNames=[...new Set(rows.flatMap(x=>x.assessments_used||[]).map(a=>String(a.name||a.type||'').trim()).filter(Boolean))];const assessmentNote=assessmentNames.length?`Main assessments used: ${assessmentNames.map(esc).join(' · ')}`:'Main assessments used: —';$('meritStatus').textContent=`Merit list generated successfully. ${rows.length} learner(s) ranked by AVERAGE MARK. Average = total marks ÷ subjects assessed. ${assessmentNote}`;const subjects=[...new Map(rows.flatMap(x=>x.subjects||[]).map(s=>[s.subject_id,s])).values()];const head=subjects.map(s=>`<th>${esc(s.subject_name)}<br><span class="muted small">Mark · Grade</span></th>`).join('');const body=rows.map(x=>{const learnerName=[x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' ')||'—';const classLabel=x.class_name?`${x.class_name}${x.class_stream?' / '+x.class_stream:''}`:'';return `<tr><td>${esc(x.admission_no||'—')}</td><td>${esc(x.assessment_no||'—')}</td><td><b>${esc(learnerName)}</b></td><td>${esc(classLabel||'—')}</td>${subjects.map(s=>{const got=(x.subjects||[]).find(v=>v.subject_id===s.subject_id);return `<td>${got?`<b>${fmtMark(got.display_average??got.average)}</b> · <strong>${esc(got.grade||'—')}</strong>`:'—'}</td>`}).join('')}<td><b>${fmtMark(x.total_mark)}</b></td><td><b>${fmtMark(x.average_mark)}</b></td><td><b>${x.class_rank==null?'—':String(x.class_rank)}</b></td><td><b>${x.overall_rank==null?'—':String(x.overall_rank)}</b></td><td><strong>${esc(x.overall_grade||'—')}</strong></td></tr>`}).join('');const subjRank=(r.subject_rankings||[]).map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.subject_name)}</td><td>${fmtMark(x.average)}</td><td><strong>${esc(x.grade||'—')}</strong></td><td>${esc(x.teacher_name||'—')}</td><td>${x.learner_count}</td></tr>`).join('');$('meritRows').innerHTML=`<div class="notice"><b>ASSESSMENTS USED:</b> ${assessmentNames.length?assessmentNames.map(esc).join(' · '):'—'}</div><div class="table-wrap merit-table-wrap"><table class="merit-sheet"><thead><tr><th>ADM. NO.</th><th>ASSES. NO.</th><th>Learner</th><th>Class / Stream</th>${head}<th>Total Mark</th><th>Average</th><th>Class Pos.</th><th>Overall Pos.</th><th>Grade</th></tr></thead><tbody>${body||'<tr><td colspan="7">No merit data available.</td></tr>'}</tbody></table></div><div class="card-subsection"><h3>Subject performance ranking</h3><div class="table-wrap merit-table-wrap"><table class="merit-sheet merit-subject-table"><thead><tr><th>Rank</th><th>Subject</th><th>Class Average</th><th>Grade</th><th>Teacher</th><th>Learners</th></tr></thead><tbody>${subjRank||'<tr><td colspan="6">No subject performance available.</td></tr>'}</tbody></table></div></div>`;}catch(e){$('meritStatus').textContent=`Unable to generate merit list: ${e.message}`;}finally{setBusy(b,false);}}
function meritPdfRequest(){
 const y=$('mYear')?.value,t=$('mTerm')?.value,c=$('mClass')?.value,a=$('mAssessment')?.value;
 if(!y||!t||!c)throw new Error('Select academic year, term and class first.');
 const params=new URLSearchParams({academic_year_id:y,term_id:t,class_id:c});
 if(a)params.set('assessment_id',a);
 const slug=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'');
 const exam=$('mAssessment')?.selectedOptions?.[0]?.textContent||'All-Main-Exams';
 const classLabel=$('mClass')?.selectedOptions?.[0]?.textContent||'Class';
 const yearLabel=state.years?.find(row=>String(row.id)===String(y))?.year_label||y;
 const termLabel=$('mTerm')?.selectedOptions?.[0]?.textContent||t;
 return {url:`/api/merit/${sid}/pdf?${params}`,filename:`ZELIMU-CBC-Merit-${[exam,classLabel,termLabel,yearLabel].map(slug).filter(Boolean).join('-')}.pdf`};
}
function wireMeritPdfActions(){
 $('meritPdf')?.addEventListener('click',async event=>{
  event.preventDefault();event.stopImmediatePropagation();
  const button=$('meritPdf');
  try{
   const request=meritPdfRequest();setBusy(button,true,'Downloading…');
   const blob=await fetchProtectedPdfBlob(request.url),url=URL.createObjectURL(blob),anchor=document.createElement('a');
   anchor.href=url;anchor.download=request.filename;document.body.appendChild(anchor);anchor.click();anchor.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   $('meritStatus').textContent=`Downloaded ${request.filename}.`;
  }catch(error){$('meritStatus').textContent=error.message;alert(error.message);}
  finally{setBusy(button,false);}
 },true);
 safeOn('meritPdfPreview','click',()=>{
  try{const request=meritPdfRequest();openProtectedPdf(request.url).catch(error=>alert(error.message));}
  catch(error){alert(error.message);}
 });
}
async function setupClassTeacherWorkspace(){
 const box=$('myClassTeacherList'); if(!box||!isClassTeacher)return;
 const rows=state.classTeacherAssignments||[];
 if(!rows.length){box.innerHTML='<div class="notice">No active Class Teacher assignment is linked to this account. Ask the School Administrator to assign your class.</div>';return;}
 const unique=[...new Map(rows.map(x=>[`${x.class_id}|${x.academic_year_id}|${x.term_id||''}`,x])).values()];
 box.innerHTML=unique.map(a=>`<div class="item class-teacher-command-card" style="margin:10px 0">
   <div><b>${esc(a.class_name||'Class')} ${esc(a.stream||'')}</b><br><span class="muted small">${esc(a.level_name||'')} · ${esc(a.year_label||'')} · ${esc(a.term_name||'All terms')}</span></div>
   <div class="actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
    <button type="button" class="btn class-teacher-class-list" data-class-id="${a.class_id}" data-year-id="${a.academic_year_id}" data-term-id="${a.term_id||''}">CLASS LIST</button>
    <button type="button" class="btn secondary class-teacher-mark-progress" data-class-id="${a.class_id}" data-year-id="${a.academic_year_id}" data-term-id="${a.term_id||''}">MONITOR MARKS</button>
    <button type="button" class="btn secondary class-teacher-merit" data-class-id="${a.class_id}" data-year-id="${a.academic_year_id}" data-term-id="${a.term_id||''}">MERIT / PAST VIEW</button>
    <button type="button" class="btn secondary class-teacher-report" data-class-id="${a.class_id}" data-year-id="${a.academic_year_id}" data-term-id="${a.term_id||''}">REPORT CARDS / PRINT</button>
    <button type="button" class="btn secondary class-teacher-promote" data-class-id="${a.class_id}" data-year-id="${a.academic_year_id}" data-term-id="${a.term_id||''}">PROMOTE LEARNERS</button>
    <button type="button" class="btn secondary class-teacher-attendance" data-class-id="${a.class_id}" data-year-id="${a.academic_year_id}" data-term-id="${a.term_id||''}">ATTENDANCE REGISTER</button>
   </div>
 </div>`).join('');
 box.onclick=async e=>{
   const b=e.target.closest('button[data-class-id]');if(!b)return;
   const cls=b.dataset.classId,y=b.dataset.yearId,t=b.dataset.termId||'';
   if(b.classList.contains('class-teacher-class-list')){showSection('classLists');await openClassList(cls);return;}
   if(b.classList.contains('class-teacher-mark-progress')){await openPM24(9);const c=$('pm24ClassFilter');if(c){c.value=cls;c.dispatchEvent(new Event('change'));}return;}
   if(b.classList.contains('class-teacher-merit')){showSection('merit');$('mYear').value=y;await terms(y,$('mTerm'));if(t)$('mTerm').value=t;$('mClass').value=cls;await generateMerit();return;}
   if(b.classList.contains('class-teacher-report')){showSection('reports');$('reportYear').value=y;await terms(y,$('reportTerm'));if(t)$('reportTerm').value=t;$('reportClass').value=cls;await loadClassReportRegister();return;}
   if(b.classList.contains('class-teacher-promote')){const source=state.classes.find(x=>String(x.id)===String(cls));const srcYear=state.years.find(x=>String(x.id)===String(y));const nextYear=state.years.find(x=>Number(x.year_label)===Number(srcYear?.year_label)+1);if(!nextYear)return alert('Create the next academic year first.');const candidates=state.classes.filter(x=>String(x.school_level_id)!==String(source?.school_level_id) && (!source?.stream || String(x.stream||'').toLowerCase()===String(source.stream||'').toLowerCase()));const list=candidates.map((x,i)=>`${i+1}. ${x.name} ${x.stream||''}`).join('\n');if(!candidates.length)return alert('No destination class is available in the next level.');const pick=Number(prompt(`Promote learners from ${source?.name||'this class'} to ${nextYear.year_label}.\nChoose destination class number:\n${list}`));const dest=candidates[pick-1];if(!dest)return alert('Invalid destination class.');const enr=await api(`/api/people/${sid}/enrollments/${y}`);const learners=enr.filter(x=>String(x.class_id)===String(cls));if(!learners.length)return alert('No learners are enrolled in this class for the selected year.');if(!confirm(`Promote all ${learners.length} learner(s) from ${source?.name||'this class'} to ${dest.name} ${dest.stream||''} for ${nextYear.year_label}? Historical marks will remain preserved.`))return;try{const r=await api(`/api/people/${sid}/promote`,{method:'POST',body:{learner_ids:learners.map(x=>x.learner_id),source_year_id:y,source_class_id:cls,destination_year_id:nextYear.id,destination_class_id:dest.id,reason:'Class Teacher academic-year promotion'}});alert(`Promoted ${r.promoted} learner(s) successfully.`);await load();}catch(x){alert(x.message);}return;}
   if(b.classList.contains('class-teacher-attendance')){await openPM24(13);const c=$('attClass');if(c)c.value=cls;const yel=$('attYear');if(yel)yel.value=y;if(c)c.dispatchEvent(new Event('change'));}
 };
}
async function loadClassLists(){const box=$('classListCards');if(!box)return;try{const classes=roleAllowedClasses(state.classes||[]);box.innerHTML=classes.map(c=>`<div class="class-list-tile"><h3>${esc(c.name||'Class')} ${esc(c.stream||'')}</h3><div class="muted small">${esc(c.level_name||'')}</div><div class="class-count">${Number(c.learner_count||0)}</div><div class="muted small">learner(s)</div><div class="actions"><button type="button" class="btn class-list-open" data-class-id="${c.id}">Open List</button><button type="button" class="btn secondary class-list-pdf" data-class-id="${c.id}">Print / Save PDF</button></div></div>`).join('')||'<div class="notice">No active classes have been created yet.</div>';}catch(e){box.innerHTML=`<div class="notice">${esc(e.message)}</div>`;}}
async function openClassList(classId){window._openClassListId=classId;const c=(state.classes||[]).find(x=>String(x.id)===String(classId));if(!c)return;const detail=$('classListDetail');$('classListTitle').textContent=`${c.name||'Class'} ${c.stream||''} · Learner Register · A–Z by learner name`;detail.style.display='block';$('classListCards').style.display='none';try{const nameKey=x=>`${x.first_name||''} ${x.middle_name||''} ${x.last_name||''}`.trim().toLocaleLowerCase();const all=(state.learners||[]).filter(x=>String(x.class_id)===String(classId));
 // FIX: report-card/merit generation silently excludes any learner whose
 // is_active flag is false (there is no UI to set this — it only ever comes
 // from data import), while this roster previously showed everyone regardless.
 // That mismatch is exactly what made "2 on the list, 1 on the report card"
 // possible with no warning. Surface inactive learners separately instead of
 // silently mixing them in, so the counts the admin sees are trustworthy.
 const rows=all.filter(x=>x.is_active!==false).sort((a,b)=>nameKey(a).localeCompare(nameKey(b),undefined,{sensitivity:'base',numeric:true}));
 const inactive=all.filter(x=>x.is_active===false).sort((a,b)=>nameKey(a).localeCompare(nameKey(b),undefined,{sensitivity:'base',numeric:true}));
 const inactiveNote=inactive.length?`<div class="notice">${inactive.length} learner(s) are on this class's roster but marked inactive in the database, so they will NOT appear in report cards, merit lists or class counts: <b>${inactive.map(x=>esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))).join(', ')}</b>. Contact support if this is unexpected — there is currently no in-app control to reactivate a learner.</div>`:'';
 $('classListLearners').innerHTML=inactiveNote+`<div class="card-subsection learner-bulk-box" style="margin-bottom:12px; border: 1px solid rgba(214,166,79,.3); border-radius: 14px; padding: 18px; background: rgba(11,26,48,.65);">
  <div class="section-title" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
    <h4 style="margin:0; font-size:1.15rem; color:#f0c465;">ADD LEARNERS FROM EXCEL / WORD / CLIPBOARD</h4>
    <span class="pill" style="background:#0284c7; color:#fff; font-weight:700;">Paste rows or upload Word table</span>
  </div>
  <p class="muted small" style="margin-bottom:12px; line-height:1.5;">
    Copy rows from Excel, Word tables or Google Sheets and paste below. Expected standard column order: <b>Passport Photo URL | Assessment No | Admission No | Full Name | DOB | Gender | CBC Pathway / Track | Parent / Guardian Name | Parent Phone</b>. Headers are auto-detected, or paste directly without headers in this order. You can also upload a Word (.docx) document register with embedded photos.
  </p>
  <textarea id="classBulkLearnerPaste" rows="5" style="width:100%; border-radius:8px; font-family:monospace; font-size:12px; padding:10px; background:rgba(6,16,33,.85); color:#f4f6f9; border:1px solid rgba(214,166,79,.25);" placeholder="Passport Photo URL\tAssessment No\tAdmission No\tFull Name\tDOB\tGender\tCBC Pathway\tParent / Guardian Name\tParent Phone"></textarea>
  <div class="actions" style="margin-top:10px; display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
    <button type="button" class="btn primary" id="classBulkLearnerImport" style="background:#d6a64f; color:#081322; font-weight:800;">IMPORT PASTED LEARNERS</button>
    <button type="button" class="btn secondary" id="classBulkWordBtn" style="background:#1e3a8a; color:#fff; border-color:#3b82f6; font-weight:700;">📄 UPLOAD WORD (.DOCX) REGISTER</button>
    <button type="button" class="btn secondary" id="classBulkLearnerExport">EXPORT CLASS LEARNERS (CSV)</button>
    <span id="classBulkLearnerMsg" class="muted small" style="margin-left:8px;"></span>
  </div>
</div>
<table class="class-register-table">
  <thead>
    <tr>
      <th>#</th>
      <th>Photo</th>
      <th>ADM. NO.</th>
      <th>ASSES. NO.</th>
      <th>Learner (A–Z)</th>
      <th>Gender</th>
      <th>DOB</th>
      <th>CBC Pathway</th>
      <th>Parent Phone</th>
      <th>Status</th>
    </tr>
  </thead>
  <tbody>
    ${rows.map((x,i)=>`<tr>
      <td>${i+1}</td>
      <td><span style="display:inline-flex; width:30px; height:30px; border-radius:50%; overflow:hidden; background:#0f2744; border:1px solid #d6a64f; align-items:center; justify-content:center; font-size:11px; color:#d6a64f;">${x.passport_photo_url ? `<img src="${esc(x.passport_photo_url)}" style="width:100%; height:100%; object-fit:cover;" onerror="this.parentElement.innerHTML='🎓'"/>` : '🎓'}</span></td>
      <td>${esc(x.admission_no||'')}</td>
      <td>${esc(x.assessment_no||'')}</td>
      <td><b>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</b></td>
      <td>${esc(x.gender||'—')}</td>
      <td>${esc(x.date_of_birth?String(x.date_of_birth).slice(0,10):'—')}</td>
      <td><span class="pill mini" style="font-size:10px; background:rgba(214,166,79,.15); color:#e8bf74; border:1px solid rgba(214,166,79,.3);">${esc(x.cbc_pathway||x.selected_pathway||'—')}</span></td>
      <td>${esc(x.parent_phone||'—')}</td>
      <td>${esc(x.status||'ACTIVE')} ${['SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'].includes(user.role)?`<button type="button" class="btn mini secondary class-list-edit-learner" data-learner-id="${x.id}">EDIT</button> <button type="button" class="btn mini danger class-list-remove-learner" data-learner-id="${x.id}">REMOVE</button>`:''}</td>
    </tr>`).join('')||'<tr><td colspan="10">No active learners in this class.</td></tr>'}
  </tbody>
</table>`;}catch(e){$('classListLearners').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}}
$('classListCards')?.addEventListener('click',e=>{const b=e.target.closest('button[data-class-id]');if(!b)return;if(b.classList.contains('class-list-pdf')){const yearId=$('learnerFilterYear')?.value||state.years?.[0]?.id;if(!yearId)return alert('Create or select an academic year before downloading a class register.');const query=new URLSearchParams({academic_year_id:yearId});openProtectedPdf(`/api/people/${sid}/classes/${b.dataset.classId}/pdf?${query}`).catch(x=>alert(x.message));}else openClassList(b.dataset.classId);});
$('classListBack')?.addEventListener('click',()=>{$('classListDetail').style.display='none';$('classListCards').style.display='grid';});
$('classListLearners')?.addEventListener('click',async e=>{const edit=e.target.closest('.class-list-edit-learner');if(edit){const l=(state.learners||[]).find(x=>String(x.id)===String(edit.dataset.learnerId));if(!l)return;const v=(label,current='')=>{const x=prompt(label,current??'');return x===null?null:x.trim()};const first=v('First name:',l.first_name);if(first===null)return;const middle=v('Middle name:',l.middle_name||'');if(middle===null)return;const last=v('Last name:',l.last_name);if(last===null)return;const adm=v('Admission number:',l.admission_no||'');if(adm===null)return;const ass=v('Assessment number:',l.assessment_no||'');if(ass===null)return;const gender=v('Gender (Male/Female):',l.gender||'');if(gender===null)return;const dob=v('Date of birth (YYYY-MM-DD):',l.date_of_birth?String(l.date_of_birth).slice(0,10):'');if(dob===null)return;const phone=v('Parent/guardian phone:',l.parent_phone||'');if(phone===null)return;const y=$('learnerFilterYear')?.value||state.years?.[0]?.id;try{await api(`/api/people/${sid}/learners/${l.id}`,{method:'PATCH',body:{first_name:first,middle_name:middle,last_name:last,admission_no:adm,assessment_no:ass,gender,date_of_birth:dob,parent_phone:phone,class_id:l.class_id,academic_year_id:y}});await load();await openClassList(l.class_id);alert('Learner updated successfully.');}catch(x){alert(x.message);}return;}const b=e.target.closest('.class-list-remove-learner');if(!b)return;const l=(state.learners||[]).find(x=>String(x.id)===String(b.dataset.learnerId));const reason=prompt(`Reason for removing ${l?[l.first_name,l.last_name].filter(Boolean).join(' '):'this learner'} from class:`);if(reason===null)return;if(!reason.trim())return alert('A reason is required.');const c=(state.classes||[]).find(x=>String(x.id)===String(l?.class_id));const y=$('learnerFilterYear')?.value||state.years?.[0]?.id;if(!y)return alert('Select the academic year first.');try{await api(`/api/people/${sid}/learners/${b.dataset.learnerId}/remove-from-class`,{method:'POST',body:{academic_year_id:y,reason}});await load();await openClassList(c?.id||'');alert('Learner removed from class. Historical records remain preserved.');}catch(x){alert(x.message);}});
$('classTeacherAddLearner')?.addEventListener('click',()=>{
 const classId=window._openClassListId;
 const c=(state.classes||[]).find(x=>String(x.id)===String(classId));
 if(!c)return;
 if(isClassTeacher){
  const assignment=(state.classTeacherAssignments||[]).find(x=>String(x.class_id)===String(c.id)&&(!String($('learnerFilterYear')?.value||'')||String(x.academic_year_id)===String($('learnerFilterYear').value)));
  const box=$('classTeacherAddBox');
  if(box)box.style.display='block';
  if(assignment){if($('ctLearnerYear'))$('ctLearnerYear').value=assignment.academic_year_id;if($('ctLearnerClass'))$('ctLearnerClass').value=assignment.class_id;}
  $('classTeacherWorkspace')?.scrollIntoView({block:'start'});
  $('classTeacherLearnerForm')?.querySelector('[name="first_name"]')?.focus();
  return;
 }
 zelimuOpenPeopleMode('learner-entry',true);
 if($('learnerYear')&&$('learnerFilterYear')?.value)$('learnerYear').value=$('learnerFilterYear').value;
 if($('learnerClass'))$('learnerClass').value=c.id;
 $('learnerForm')?.scrollIntoView({block:'start'});
 $('learnerFirstName')?.focus();
});
document.addEventListener('click',async e=>{
  const wb=e.target.closest('#classBulkWordBtn');
  if(wb){
    const classId=(window._openClassListId||'');
    if(typeof window.zelimuOpenDocxImport==='function'){
      window.zelimuOpenDocxImport(classId);
    } else {
      const modal=document.getElementById('docxImportModal');
      if(modal){
        const sel=document.getElementById('docxClass');
        if(sel && classId) sel.value=String(classId);
        modal.classList.add('open');
      } else {
        alert('Word document importer is ready. Please ensure docx-import-modal.js is loaded.');
      }
    }
    return;
  }
  const ex=e.target.closest('#classBulkLearnerExport');
  if(ex){
    const classId=(window._openClassListId||'');
    const c=(state.classes||[]).find(x=>String(x.id)===String(classId));
    const yearId=$('learnerFilterYear')?.value||state.years?.[0]?.id;
    if(!c||!yearId)return alert('Select the class and academic year first.');
    const nameKey=x=>[x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' ');
    const rows=(state.learners||[]).filter(x=>String(x.class_id)===String(c.id)&&x.is_active!==false).sort((a,b)=>nameKey(a).localeCompare(nameKey(b),undefined,{sensitivity:'base',numeric:true}));
    const escCsv=v=>{const x=String(v??'');return /[\",\r\n]/.test(x)?`"${x.replace(/\"/g,'\"\"')}"`:x;};
    const header=['Passport Photo URL','Assessment No','Admission No','First Name','Middle Name','Last Name','Gender','Date of Birth','CBC Pathway','Parent Phone'];
    const lines=[header.join(',')].concat(rows.map(r=>[r.passport_photo_url||'',r.assessment_no||'',r.admission_no||'',r.first_name||'',r.middle_name||'',r.last_name||'',r.gender||'',r.date_of_birth?String(r.date_of_birth).slice(0,10):'',r.cbc_pathway||r.selected_pathway||'',r.parent_phone||''].map(escCsv).join(',')));
    const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
    const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;
    a.download=`ZELIMU-CBC-${String(c.name||'CLASS').replace(/[^a-z0-9_-]/gi,'-')}-LEARNERS.csv`;
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
    return;
  }
  const b=e.target.closest('#classBulkLearnerImport');
  if(!b)return;
  const text=$('classBulkLearnerPaste')?.value||'';
  const msg=$('classBulkLearnerMsg');
  const classId=(window._openClassListId||'');
  const c=(state.classes||[]).find(x=>String(x.id)===String(classId));
  const yearId=$('learnerFilterYear')?.value||state.years?.[0]?.id;
  if(!text.trim())return alert('Paste learner rows from Excel or Word first.');
  if(!c||!yearId)return alert('Select the class and academic year first.');
  const parsed=window.ZelimuLearnerImportParser.parseLearnerPaste(text);
  const rows=parsed.rows;
  if(parsed.errors.length){const message=`Please check the pasted data:\n${parsed.errors.join('\n')}`;if(msg)msg.textContent=message;return alert(message);}
  if(!rows.length)return alert('No learner rows found. Include a header row or paste learner names in the standard column order.');
  try{
    b.disabled=true;
    if(msg)msg.textContent=`Importing ${rows.length} learner(s) with CBC details…`;
    const r=await api(`/api/people/${sid}/learners/bulk`,{method:'POST',body:{academic_year_id:yearId,class_id:c.id,rows}});
    const summary=`Imported: ${r.created} new, ${r.updated} updated, ${r.skipped} skipped.`;
    $('classBulkLearnerPaste').value='';
    await refreshLearnerRoster(c.id);
    const refreshedMsg=$('classBulkLearnerMsg');
    if(refreshedMsg)refreshedMsg.textContent=summary;
  }catch(x){
    if(msg)msg.textContent=x.message;
    alert(x.message);
  }finally{
    b.disabled=false;
  }
});

async function loadClassReportRegister(){
 const c=$('reportClass')?.value,y=$('reportYear')?.value,t=$('reportTerm')?.value;if(!c||!y||!t)return;
 $('reportInfo').textContent='Loading class learners…';
 try{
   const rows=await api(`/api/reports/${sid}/class/${c}/${y}/${t}/learners`);
   $('reportLearner').innerHTML='<option value="">Select learner…</option>'+rows.map(x=>`<option value="${x.id}">${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</option>`).join('');
   $('classReportRows').innerHTML=rows.map((x,i)=>`<tr><td>${i+1}</td><td><b>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</b></td><td>${esc(x.admission_no||'')}</td><td>${esc(x.assessment_no||'')}</td><td><button type="button" class="btn mini learner-report" data-learner-id="${x.id}">View</button> <button type="button" class="btn mini secondary learner-report-pdf" data-learner-id="${x.id}">PDF</button></td></tr>`).join('')||'<tr><td colspan="5">No learners in this class.</td></tr>';
   const status=$('reportInfo'),pdfUrl=`/api/reports/${sid}/class/${c}/${y}/${t}/pdf`;
   status.textContent=`${rows.length} learner(s) loaded. Preparing class PDF in the background…`;
   fetchProtectedPdfBlob(pdfUrl).then(()=>{
     if($('reportClass')?.value===c&&$('reportYear')?.value===y&&$('reportTerm')?.value===t)status.textContent=`${rows.length} learner(s) loaded. Class PDF is ready to open or download.`;
   }).catch(()=>{
     if($('reportClass')?.value===c&&$('reportYear')?.value===y&&$('reportTerm')?.value===t)status.textContent=`${rows.length} learner(s) loaded. The PDF will prepare when opened.`;
   });
 }catch(e){$('reportInfo').textContent=e.message;}
}

async function loadTermExamBreakdown(){
 const l=$('reportLearner')?.value,y=$('reportYear')?.value,t=$('reportTerm')?.value,box=$('termExamBreakdown'),info=$('termExamBreakdownInfo'),basis=$('termExamBasis');
 if(!box)return;
 if(!l||!y||!t){box.innerHTML='<div class="notice">Select a learner, academic year and term first.</div>';if(info)info.textContent='';return;}
 if(info)info.textContent='Loading every exam recorded this term…';
 try{
  const r=await api(`/api/reports/${sid}/term/${l}/${y}/${t}`);
  const columns=r.exam_columns||[],subjects=r.subjects||[];
  const bases={DEFAULT_MAIN_EXAMS:'Main exams averaged equally',DEFAULT_ALL_EXAMS:'All available exams averaged equally',SELECTED_EQUAL_AVERAGE:'Selected exams averaged equally',CAT_GROUP_AVERAGE:'Selected exams with CAT group average',CUSTOM_WEIGHTS:'Custom exam weights'};
  if(basis)basis.textContent=bases[r.term_average_basis]||`${columns.length} exam${columns.length===1?'':'s'} captured`;
  const entryFor=(subject,column)=>{const list=subject.assessments||[];return list.find(a=>String(a.column_key||'')===String(column.key))||list.find(a=>column.id!=null&&String(a.id)===String(column.id))||list.find(a=>String(a.name||'').toUpperCase()===String(column.name||'').toUpperCase());};
  const head=columns.map(c=>`<th>${esc(c.name)}${c.cat?' <span class="muted small">CAT</span>':''}<br><span class="muted small">out of ${esc(fmtMark(c.max_mark))}</span></th>`).join('');
  const body=subjects.map(s=>`<tr><td><b>${esc(s.subject_name||'Subject')}</b></td>${columns.map(c=>{const e=entryFor(s,c);const counted=e&&e.counts_toward_average;return `<td${counted?' style="background:#ECFDF3"':''} title="${counted?'Counts toward the term average':'Displayed only; not counted in the term average'}">${e&&e.mark!=null?`<b>${esc(fmtMark(e.mark))}</b> <span class="muted small">/ ${esc(fmtMark(e.max_mark))}</span>`:'—'}</td>`}).join('')}<td><b>${s.average==null?'—':esc(fmtMark(s.average))}</b></td><td><b>${esc(s.grade||'—')}</b></td><td>${s.subject_rank==null?'—':`${s.subject_rank}/${s.subject_rank_total??'—'}`}</td></tr>`).join('');
  box.innerHTML=columns.length?`<table><thead><tr><th>Subject</th>${head}<th>Term avg %</th><th>Grade</th><th>Pos.</th></tr></thead><tbody>${body||`<tr><td colspan="${columns.length+4}">No subjects recorded.</td></tr>`}</tbody></table>`:'<div class="notice">No exams have been configured for this class and term yet.</div>';
  if(info)info.textContent=`${columns.length} exam column(s) · ${r.merit_profile_applied?'saved merit settings applied':'default report-card calculation'}. Green cells count toward the term average.`;
 }catch(e){box.innerHTML=`<div class="notice">${esc(e.message)}</div>`;if(info)info.textContent='';}
}
async function setupResultFilters(){
 const y=$('resYear')?.value,t=$('resTerm')?.value;if(!y)return;
 let cls=[],subs=[];
 if(isAdmin||isLeadership){
   cls=[...(state.classes||[])];
 }else if(isClassTeacher){
   cls=state.classTeacherAssignments.filter(x=>String(x.academic_year_id)===String(y)).map(x=>({id:x.class_id,name:x.class_name,stream:x.stream,level_name:x.level_name}));
 }else{
   cls=(state.teacherAssignments||[]).filter(x=>String(x.academic_year_id)===String(y)).map(x=>({id:x.class_id,name:x.class_name,stream:x.stream,level_name:x.level_name}));
 }
 cls=[...new Map(cls.filter(x=>x&&x.id).map(x=>[String(x.id),x])).values()];
 const prevClass=String($('resClass')?.value||'');
 opts($('resClass'),cls,x=>`${x.name||''} ${x.stream||''} · ${x.level_name||''}`,'Select class…');
 if(prevClass && cls.some(x=>String(x.id)===prevClass))$('resClass').value=prevClass;
 else if(cls.length===1)$('resClass').value=cls[0].id;
 await rebuildResultSubjects();
}
async function rebuildResultSubjects(){
 const y=String($('resYear')?.value||''),c=String($('resClass')?.value||'');
 if(!y||!c){opts($('resSubject'),[],x=>x.name,'Select subject…');opts($('resAssessment'),[],x=>x.name,'All assessments');return;}
 let subs=[];
 if(isAdmin||isLeadership){
   subs=(state.assignments||[]).filter(x=>String(x.class_id)===c&&String(x.academic_year_id)===y).map(x=>({id:x.subject_id,code:x.subject_code,name:x.subject_name}));
 }else if(isClassTeacher){
   const termId=String($('resTerm')?.value||'');
   if(!termId){opts($('resSubject'),[],x=>x.name,'Select subject…');return;}
   try{subs=await api(`/api/assessments/${sid}/${y}/${termId}/class/${c}/subjects`);}
   catch(error){opts($('resSubject'),[],x=>x.name,'Subjects unavailable');return;}
 }else{
   subs=(state.teacherAssignments||[]).filter(x=>String(x.class_id)===c&&String(x.academic_year_id)===y).map(x=>({id:x.subject_id,code:x.subject_code,name:x.subject_name}));
 }
 subs=[...new Map(subs.filter(x=>x&&x.id).map(x=>[String(x.id),x])).values()];
 const prev=String($('resSubject')?.value||'');
 opts($('resSubject'),subs,x=>`${x.code||''} · ${x.name||''}`,'Select subject…');
 if(prev&&subs.some(x=>String(x.id)===prev))$('resSubject').value=prev; else if(subs.length===1)$('resSubject').value=subs[0].id;
 await rebuildResultAssessments();
}
async function rebuildResultAssessments(){
 const y=String($('resYear')?.value||''),t=String($('resTerm')?.value||''),c=String($('resClass')?.value||''),su=String($('resSubject')?.value||'');
 opts($('resAssessment'),[],x=>x.name,'All assessments');
 if(!y||!t||!c||!su)return;
 try{
   const all=await api(`/api/assessments/${sid}/${y}/${t}`);
   const rows=all.filter(x=>(!x.class_id||String(x.class_id)===c)&&(!x.subject_id||String(x.subject_id)===su));
   opts($('resAssessment'),rows,x=>`${x.name} · ${x.assessment_type}`,'All assessments');
 }catch(e){console.warn('Result assessment filter failed:',e.message);}
}

function reportDesignationContext(){return {learner_id:$('reportLearner').value,academic_year_id:$('reportYear').value,term_id:$('reportTerm').value};}
function fillReportDesignation(r={}){$('rcDesignation').value=r.designation||'AUTO';$('rcDecision').value=r.decision||'AUTO';$('rcAttendance').value=r.attendance_days??'';$('rcOpenDays').value=r.school_open_days??'';$('rcConduct').value=r.conduct||'';$('rcEffort').value=r.effort||'';$('rcTarget').value=r.next_term_target??'';$('rcTeacherComment').value=r.teacher_comment||'';$('rcHeadComment').value=r.headteacher_comment||'';$('rcIntervention').value=r.intervention_plan||'';}
async function loadReportDesignation(){const c=reportDesignationContext();if(!c.learner_id||!c.academic_year_id||!c.term_id){$('designationInfo').textContent='Select learner, academic year and term first.';return;}try{const r=await api(`/api/reports/${sid}/designation/${c.learner_id}/${c.academic_year_id}/${c.term_id}`);fillReportDesignation(r);$('designationInfo').textContent=Object.keys(r).length?'Saved designation record loaded.':'No saved override: automatic designation will be used.';}catch(e){$('designationInfo').textContent=e.message;}}
async function saveReportDesignation(){const c=reportDesignationContext();if(!c.learner_id||!c.academic_year_id||!c.term_id){$('designationInfo').textContent='Select learner, academic year and term first.';return;}try{await api(`/api/reports/${sid}/designation`,{method:'PUT',body:{...c,designation:$('rcDesignation').value,decision:$('rcDecision').value,attendance_days:$('rcAttendance').value,school_open_days:$('rcOpenDays').value,conduct:$('rcConduct').value,effort:$('rcEffort').value,next_term_target:$('rcTarget').value,teacher_comment:$('rcTeacherComment').value,headteacher_comment:$('rcHeadComment').value,intervention_plan:$('rcIntervention').value}});clearProtectedPdfCache();$('designationInfo').textContent='Designation and support plan saved. Preview or reopen the report to see it on the A4 card.';}catch(e){$('designationInfo').textContent=e.message;}}
async function loadReportCalendarInfo(){const y=$('reportYear')?.value,t=$('reportTerm')?.value,box=$('reportCalendarInfo');if(!box||!y||!t){if(box)box.textContent='Select an academic year and term to see the official school closing and next reopening dates on the report.';return;}try{const rows=state.terms[y]||await terms(y,$('reportTerm'));const cur=rows.find(x=>String(x.id)===String(t));const next=rows.find(x=>Number(x.term_no)===Number(cur?.term_no||0)+1);box.innerHTML=`<b>School calendar:</b> ${cur?.name||'Selected term'} closes <b>${cur?.closing_date||'date not set'}</b>${next?.opening_date?` · ${next.name} opens <b>${next.opening_date}</b>`:' · Next reopening date not yet set.'}`;}catch(e){box.textContent=e.message;}}
async function downloadClassReportPdf(){const c=$('reportClass').value,y=$('reportYear').value,t=$('reportTerm').value;if(!c||!y||!t)return alert('Select class, academic year and term first.');const count=$('classReportRows')?.querySelectorAll('tr').length||state.learners.filter(x=>String(x.class_id)===String(c)).length;$('reportInfo').textContent=`Preparing one PDF containing all ${count||''} learner report cards…`;setBusy($('classReport'),true,'Building class PDF…');try{const blob=await fetchProtectedPdfBlob(`/api/reports/${sid}/class/${c}/${y}/${t}/pdf`);if(!blob.size)throw new Error('The class PDF is empty.');const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=`ZELIMU-CBC-Class-Reports-${y}-${t}.pdf`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);$('reportInfo').textContent=`Downloaded one class PDF containing ${count} learner report${count===1?'':'s'}.`;}catch(e){$('reportInfo').textContent=e.message;alert(e.message);}finally{setBusy($('classReport'),false)}}
async function openClassReportPdf(){const c=$('reportClass').value,y=$('reportYear').value,t=$('reportTerm').value;if(!c||!y||!t)return alert('Select class, academic year and term first.');await openProtectedPdf(`/api/reports/${sid}/class/${c}/${y}/${t}/pdf`);}
function wireReportButtons(){safeOn('reportClass','change',loadClassReportRegister);safeOn('reportYear','change',async()=>{await terms($('reportYear').value,$('reportTerm'));await loadReportCalendarInfo();loadClassReportRegister();if($('reportLearner').value)loadTermExamBreakdown();});safeOn('reportTerm','change',async()=>{await loadReportCalendarInfo();await loadClassReportRegister();const l=$('reportLearner').value,y=$('reportYear').value,t=$('reportTerm').value;if(l&&y&&t){fetchProtectedPdfBlob(`/api/reports/${sid}/term/${l}/${y}/${t}/pdf`).catch(()=>{});loadTermExamBreakdown();}});safeOn('reportLearner','change',async()=>{await loadReportDesignation();loadTermExamBreakdown();const l=$('reportLearner').value,y=$('reportYear').value,t=$('reportTerm').value;if(l&&y&&t){clearTimeout(window._reportPrefetchTimer);window._reportPrefetchTimer=setTimeout(()=>{fetchProtectedPdfBlob(`/api/reports/${sid}/term/${l}/${y}/${t}/pdf`).catch(()=>{});},120);}});safeOn('loadTermExamBreakdown','click',loadTermExamBreakdown);safeOn('loadReportDesignation','click',loadReportDesignation);safeOn('saveReportDesignation','click',saveReportDesignation);safeOn('termReport','click',async()=>{const l=$('reportLearner').value,y=$('reportYear').value,t=$('reportTerm').value;if(!l||!y||!t)return alert('Select learner, academic year and term first.');const b=$('termReport');setBusy(b,true,'Opening report…');try{await openProtectedPdf(`/api/reports/${sid}/term/${l}/${y}/${t}/pdf`);}catch(e){alert(e.message);}finally{setBusy(b,false);}});safeOn('termReportPreview','click',async()=>{const l=$('reportLearner').value,y=$('reportYear').value,t=$('reportTerm').value;if(!l||!y||!t)return alert('Select learner, academic year and term first.');if(window._reportPreviewBusy)return;window._reportPreviewBusy=true;const b=$('termReportPreview');setBusy(b,true,'Loading preview…');try{const blob=await fetchProtectedPdfBlob(`/api/reports/${sid}/term/${l}/${y}/${t}/pdf`);if(!blob.size)throw new Error('The report preview PDF was empty.');if(window._reportPreviewUrl)URL.revokeObjectURL(window._reportPreviewUrl);window._reportPreviewUrl=URL.createObjectURL(blob);$('reportPreview').src=window._reportPreviewUrl;$('reportInfo').textContent='Report card PDF loaded for viewing. You can now print or save it from the preview.';}catch(e){alert(e.message);}finally{window._reportPreviewBusy=false;setBusy(b,false);}});safeOn('annualReport','click',async()=>{const l=$('reportLearner').value,y=$('reportYear').value;if(!l||!y)return alert('Select learner and academic year first.');const b=$('annualReport');setBusy(b,true,'Opening annual report…');try{await openProtectedPdf(`/api/reports/${sid}/year/${l}/${y}/pdf`);}catch(e){alert(e.message);}finally{setBusy(b,false);}});safeOn('classReport','click',downloadClassReportPdf);safeOn('classReportPrint','click',openClassReportPdf);}
function wireWorkspaceBackButtons(){safeOn('teacherMarkingBack','click',()=>{if(typeof window.zelimuOpenAssessmentHub==='function')window.zelimuOpenAssessmentHub();else showSection('assess');});}
function wirePeopleForms(){
 safeOn('teacherForm','submit',async e=>{
  e.preventDefault();
  try{
   await api(`/api/people/${sid}/teachers`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});
   e.target.reset();await load();alert('Teacher added successfully.');
  }catch(x){alert(x.message);}
 });
 safeOn('learnerForm','submit',async e=>{
  e.preventDefault();
  const form=e.target,admissionWorkspace=form.closest('#zelimuAdmissionsWorkspaceV2');
  try{
   const f=new FormData(form),body={};
   for(const [k,v] of f.entries())if(k!=='passport_photo')body[k]=v;
   if(!body.academic_year_id||!body.class_id)throw new Error('Select an academic year and class.');
const guardian=[body.guardian_first_name,body.guardian_last_name,body.guardian_phone].filter(Boolean);
if(guardian.length>0&&guardian.length<3)throw new Error('Guardian first name, last name and phone must all be supplied.');
if(!confirm('Confirm admission of '+[body.first_name,body.last_name].filter(Boolean).join(' ')+'? This will create the learner and enroll them in the selected class.'))return;
   if(zelimuCurrentAdmissionApplication)body.admission_application_id=zelimuCurrentAdmissionApplication;
   body.admission_workflow='CONFIRMED';
   if(body.guardian_phone&&!body.parent_phone)body.parent_phone=body.guardian_phone;
   const l=await api(`/api/people/${sid}/learners`,{method:'POST',body});
   const photo=f.get('passport_photo');
   if(photo&&photo.size){
    const pf=new FormData();pf.append('photo',photo);
    try{await api(`/api/documents/${sid}/learner/${l.id}/photo`,{method:'POST',body:pf});}
    catch(photoError){alert('Learner was admitted successfully, but the passport photo was not uploaded: '+photoError.message+'. Do NOT register the learner again; add the photo from the existing learner record.');}
   }
   form.reset();zelimuCurrentAdmissionApplication=null;await load();
   if(admissionWorkspace){
    if($('learnerYear'))$('learnerYear').value=body.academic_year_id;
    if($('learnerClass'))$('learnerClass').value=body.class_id;
    showSection('zelimuAdmissionsWorkspaceV2',true);
    form.scrollIntoView({block:'start'});
   }
   await zelimuLoadAdmissionApplications();alert('Learner admitted and enrolled successfully.');
if(confirm('Print admission confirmation now?')){
 const w=window.open('','_blank');if(w){const escPrint=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));w.document.write('<!doctype html><title>Admission Confirmation</title><style>body{font:16px Arial;margin:40px;line-height:1.7}h1{color:#16683f}hr{border:1px solid #ddd}</style><h1>ZELIMU CBC · Admission Confirmation</h1><hr><p><b>Learner:</b> '+escPrint([body.first_name,body.middle_name,body.last_name].filter(Boolean).join(' '))+'</p><p><b>Admission number:</b> '+escPrint(body.admission_no||'Not provided')+'</p><p><b>Assessment number:</b> '+escPrint(body.assessment_no||'Not provided')+'</p><p><b>Admission date:</b> '+escPrint(body.admission_date||new Date().toISOString().slice(0,10))+'</p><p><b>Record ID:</b> '+escPrint(l.id)+'</p><p>Admission and class enrollment recorded in ZELIMU CBC.</p>');w.document.close();w.print();}
  }
  }catch(x){alert(x.message);}
 });
 safeOn('teacherSearch','input',()=>renderTeachers(state.teachers));
 safeOn('learnerSearch','input',renderLearners);
 safeOn('learnerFilterClass','change',renderLearners);
 safeOn('learnerFilterStatus','change',renderLearners);
 safeOn('learnerFilterLevel','change',()=>{
  const level=$('learnerFilterLevel').value;
  const classes=state.classes.filter(x=>!level||String(x.school_level_id)===String(level));
  opts($('learnerFilterClass'),classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`,'Select a class');
  renderLearners();
 });
}
safeOn('classes','click',async e=>{const b=e.target.closest('.edit-class');if(!b)return;const c=(state.classes||[]).find(x=>String(x.id)===String(b.dataset.classId));if(!c)return;const box=document.createElement('div');box.className='card-subsection';box.innerHTML=`<h3>Edit class</h3><div class="grid"><label>Class name<input id="editClassName" value="${esc(c.name||'')}"></label><label>Stream<input id="editClassStream" value="${esc(c.stream||'')}"></label></div><div class="actions"><button type="button" class="btn primary" id="saveEditClass">Save class</button><button type="button" class="btn secondary" id="cancelEditClass">Cancel</button></div>`;b.closest('.class-card')?.after(box);$('cancelEditClass').onclick=()=>box.remove();$('saveEditClass').onclick=async()=>{const name=$('editClassName').value.trim(),stream=$('editClassStream').value.trim();if(!name)return alert('Class name is required.');try{await api(`/api/people/${sid}/classes/${c.id}`,{method:'PATCH',body:{name,stream,school_level_id:c.school_level_id}});box.remove();await load();alert('Class updated successfully.');}catch(x){alert(x.message);}};});
function wireAcademicForms(){
 function resetYearForm(){const f=$('yearForm');if(!f)return;delete f.dataset.yearId;f.reset();$('yearFormTitle').textContent='Academic year';$('yearSubmit').textContent='Create year + Term 1–3';$('yearCancelEdit').style.display='none';$('yearMsg').textContent='';}
 safeOn('yearCancelEdit','click',resetYearForm);
 safeOn('years','click',e=>{const b=e.target.closest('[data-year-edit]');if(!b)return;const y=(state.years||[]).find(v=>String(v.id)===String(b.dataset.yearEdit));if(!y)return;const f=$('yearForm');f.dataset.yearId=y.id;f.year_label.value=y.year_label||'';f.start_date.value=String(y.start_date||'').slice(0,10);f.end_date.value=String(y.end_date||'').slice(0,10);f.status.value=y.status||'PLANNED';$('yearFormTitle').textContent='Edit academic year';$('yearSubmit').textContent='Save academic year';$('yearCancelEdit').style.display='inline-block';$('yearMsg').textContent='Editing an existing academic year.';f.scrollIntoView({behavior:'smooth',block:'center'});});
 safeOn('yearForm','submit',async e=>{e.preventDefault();const f=e.target,id=f.dataset.yearId;try{const r=await api(`/api/school/${sid}/academic-years${id?'/'+encodeURIComponent(id):''}`,{method:id?'PUT':'POST',body:Object.fromEntries(new FormData(f))});resetYearForm();await load();alert(id?`Academic year ${r.year_label||''} updated.`:`Academic year ${r.year?.year_label||''} created with Term 1–3.`);}catch(x){alert(x.message);}});safeOn('classForm','submit',async e=>{e.preventDefault();try{await api(`/api/people/${sid}/classes`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();alert('Class created successfully.');}catch(x){alert(x.message);}});safeOn('subjectForm','submit',async e=>{e.preventDefault();try{await api(`/api/people/${sid}/subjects`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();alert('Subject created successfully.');}catch(x){alert(x.message);}});safeOn('termDatesForm','submit',async e=>{e.preventDefault();try{const f=new FormData(e.target);const termId=f.get('term_id');const opening=f.get('opening_date'),closing=f.get('closing_date'),reopening=f.get('reopening_date');await api(`/api/school/${sid}/terms/${termId}`,{method:'PUT',body:{opening_date:opening,closing_date:closing,reopening_date:reopening}});$('calendarDateMsg').textContent='School calendar dates saved exactly as entered.';await terms($('learnerYear').value,$('dateTerm'));}catch(x){$('calendarDateMsg').textContent=x.message;}});}
async function saveTeacherSubjectAssignment(body){
 const url=`/api/people/${sid}/assignments`;
 try{return await api(url,{method:'POST',body});}
 catch(error){
  if(!/\[HTTP 409\]/.test(error.message)||!confirm(`${error.message.split(' [HTTP ')[0]}\n\nReassign this subject to the selected teacher? Previous active assignment(s) will be retained as inactive history.`))throw error;
  return api(url,{method:'POST',body:{...body,replace_existing:true}});
 }
}
document.addEventListener('change',async event=>{
 const select=event.target.closest('[data-tam-swap]'),id=select?.dataset.tamSwap,teacherId=select?.value;
 if(!id||!teacherId)return;
 if(!confirm('Move this subject to the selected teacher? The previous assignment will remain as inactive history.')){select.value='';return;}
 const body={teacher_id:teacherId};
 try{
  try{await api(`/api/people/${sid}/assignments/${id}`,{method:'PATCH',body});}
  catch(error){
   if(!/\[HTTP 409\]/.test(error.message)||!confirm(`${error.message.split(' [HTTP ')[0]}\n\nReassign this subject to the selected teacher? Other active assignment(s) will be retained as inactive history.`))throw error;
   await api(`/api/people/${sid}/assignments/${id}`,{method:'PATCH',body:{...body,replace_existing:true}});
  }
  const selected=$('tamTeacher')?.value;await load();if($('tamTeacher'))$('tamTeacher').value=selected;renderTeacherAssignmentManager();alert('Subject moved.');
 }catch(error){alert(error.message);}
});
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-tam-remove]'),id=button?.dataset.tamRemove;
 if(!id||!confirm('Remove this subject assignment? The assignment will be retained as inactive history.'))return;
 try{const selected=$('tamTeacher')?.value;await api(`/api/people/${sid}/assignments/${id}`,{method:'DELETE'});await load();if($('tamTeacher'))$('tamTeacher').value=selected;renderTeacherAssignmentManager();alert('Subject removed.');}
 catch(error){alert(error.message);}
});
function renderTeacherAssignmentManager(){
 const teacherId=$('tamTeacher')?.value;if(!teacherId)return;
 const rows=(state.assignments||[]).filter(x=>String(x.teacher_id)===String(teacherId)&&x.is_active!==false);
 $('tamSummary').textContent=`${rows.length} active subject/class assignment${rows.length===1?'':'s'} found for the selected teacher. Moving or removing an assignment preserves its history.`;
 $('tamAssignments').innerHTML=rows.map(x=>`<div class="item assignment-card"><span><b>${esc(x.subject_name||'Subject')}</b><br><span class="muted small">${esc(x.class_name||'Class')} ${esc(x.stream||'')} · ${esc(x.year_label||'')} · ${esc(x.term_name||'All terms')}</span></span><span class="pill">${esc(x.teacher_first_name||'')} ${esc(x.teacher_last_name||'')}</span><span class="sfw-row-actions" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><select data-tam-swap="${x.id}" aria-label="Move to another teacher"><option value="">Move to teacher…</option>${(state.teachers||[]).filter(t=>String(t.id)!==String(teacherId)).map(t=>`<option value="${t.id}">${esc(t.first_name||'')} ${esc(t.last_name||'')}</option>`).join('')}</select><button type="button" class="btn" data-tam-remove="${x.id}">Remove</button></span></div>`).join('')||'<div class="notice">No active subject assignments yet.</div>';
}
function wireTeacherAssignmentManager(){safeOn('tamTeacher','change',renderTeacherAssignmentManager);safeOn('tamYear','change',async()=>{await terms($('tamYear').value,$('tamTerm'),true,'All terms (recommended)');});safeOn('aYear','change',async()=>{await terms($('aYear').value,$('aTerm'),true,'All terms (recommended)');});safeOn('ctYear','change',async()=>{await terms($('ctYear').value,$('ctTerm'),true,'All terms (recommended)');});safeOn('tamAssignSubject','click',async()=>{try{const b={teacher_id:$('tamTeacher').value,subject_id:$('tamSubject').value,class_id:$('tamClass').value,academic_year_id:$('tamYear').value,term_id:$('tamTerm').value};if(!b.teacher_id||!b.subject_id||!b.class_id||!b.academic_year_id)return alert('Select teacher, year, class and subject first.');await saveTeacherSubjectAssignment(b);await load();$('tamTeacher').value=b.teacher_id;renderTeacherAssignmentManager();alert('Subject and class assignment saved.');}catch(e){alert(e.message);}});safeOn('tamAssignClassTeacher','click',async()=>{try{const b={teacher_id:$('tamTeacher').value,class_id:$('tamClass').value,academic_year_id:$('tamYear').value,term_id:$('tamTerm').value};if(!b.teacher_id||!b.class_id||!b.academic_year_id)return alert('Select teacher, year and class first.');await api(`/api/people/${sid}/class-teachers`,{method:'POST',body:b});await load();$('tamTeacher').value=b.teacher_id;renderTeacherAssignmentManager();alert('Class Teacher assignment saved.');}catch(e){alert(e.message);}});}
function wireAssignmentForms(){safeOn('assignForm','submit',async e=>{e.preventDefault();try{await saveTeacherSubjectAssignment(Object.fromEntries(new FormData(e.target)));e.target.reset();await load();alert('Subject teacher assignment saved.');}catch(x){alert(x.message);}});safeOn('classTeacherForm','submit',async e=>{e.preventDefault();try{await api(`/api/people/${sid}/class-teachers`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();alert('Class teacher assignment saved.');}catch(x){alert(x.message);}});safeOn('teacherAccountForm','submit',async e=>{e.preventDefault();try{await api(`/api/people/${sid}/teacher-accounts`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});alert('Teacher login created successfully.');}catch(x){alert(x.message);}});safeOn('assignmentClassFilter','change',renderAssignments);safeOn('assignmentTeacherFilter','change',renderAssignments);safeOn('assignmentSubjectFilter','change',renderAssignments);safeOn('assignmentSearch','input',renderAssignments);safeOn('leadershipForm','submit',async e=>{e.preventDefault();try{await api(`/api/people/${sid}/leadership`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();alert('Leadership role assigned.');}catch(x){alert(x.message);}});}
async function loadAssessmentClassSubjects(){
 const y=$('asYear')?.value,t=$('asTerm')?.value,classIds=[...($('asClass')?.selectedOptions||[])].map(option=>String(option.value)).filter(Boolean),box=$('assessmentSubjects'); if(!box)return;
 if(!y||!t||!classIds.length){box.innerHTML='<div class="notice">Select an academic year, term and one or more classes. Saved assessments for the selected term are shown below.</div>';await loadConfiguredAssessments();return;}
 try{
  const grouped=await Promise.all(classIds.map(async classId=>({classId,rows:await api(`/api/assessments/${sid}/${y}/${t}/class/${classId}/subjects`)})));
  box.innerHTML=grouped.map(group=>{const cls=state.classes.find(item=>String(item.id)===group.classId);return `<div class="assessment-class-subjects"><b>${esc(cls?`${cls.name} ${cls.stream||''}`:'Selected class')}</b><div class="notice">${group.rows.length} subject(s) will receive the selected assessments.</div><div class="assessment-subject-list">${group.rows.map(x=>`<span class="pill">${esc(x.name)} · ${esc(x.code||'')}</span>`).join(' ')||'<span class="muted small">No subjects assigned.</span>'}</div></div>`;}).join('');
  await loadConfiguredAssessments();
 }catch(e){box.innerHTML=`<div class="notice">Unable to load class subjects: ${esc(e.message)}</div>`;}
}
function localDateTimeValue(iso){ if(!iso)return ''; const d=new Date(iso); if(Number.isNaN(d.getTime()))return ''; const pad=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function configuredAssessmentIdentity(a){
 const type=String(a?.assessment_type||'').trim().toUpperCase().replace(/[-\s]+/g,'_'),name=String(a?.name||'').trim().toUpperCase().replace(/\s+/g,' ');
 const standard=['OPENER','MID_TERM','END_TERM'].includes(type);
 const scope=a?.class_id?String(a.class_id):(a?.subject_id?`subject:${a.subject_id}`:'school');
 return `${scope}|${standard?type:`${type}|${name}`}`;
}
function configuredAssessmentLabel(a){
 const type=String(a?.assessment_type||'').trim().toUpperCase().replace(/[-\s]+/g,'_');
 return ({OPENER:'Opener',MID_TERM:'Mid Term',END_TERM:'End Term'})[type]||String(a?.name||'Assessment').trim();
}
async function loadConfiguredAssessments(){
 const y=$('asYear')?.value,t=$('asTerm')?.value,classIds=[...($('asClass')?.selectedOptions||[])].map(option=>String(option.value)).filter(Boolean),box=$('assessmentList'); if(!box||!y||!t)return;
 try{const rows=await api(`/api/assessments/${sid}/${y}/${t}`); const selected=new Set(classIds);const filtered=selected.size?rows.filter(x=>!x.class_id||selected.has(String(x.class_id))):rows;
 const groups=new Map();
 for(const a of filtered){
  const key=configuredAssessmentIdentity(a);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(a);
 }
 const grouped=[...groups.values()].map(items=>{
  const representative=items[0],subjects=new Set(items.filter(a=>a.subject_id).map(a=>String(a.subject_id)));
  const maxima=[...new Set(items.map(a=>String(a.max_mark??100)))];
  const statuses=[...new Set(items.map(a=>String(a.status||'OPEN').toUpperCase()))];
  const deadlines=[...new Set(items.map(a=>a.deadline_at?new Date(a.deadline_at).toISOString():''))];
  return {representative,items,subjects,maxima,statuses,deadlines};
 }).sort((a,b)=>configuredAssessmentLabel(a.representative).localeCompare(configuredAssessmentLabel(b.representative)));
 box.innerHTML=grouped.length?`<div class="table-wrap"><table><thead><tr><th>Class / stream</th><th>Subjects combined</th><th>Assessment</th><th>Max mark</th><th>Status / marks entry</th><th>Deadline</th><th>Action</th></tr></thead><tbody>${grouped.map(g=>{const x=g.representative,scopeClass=x.class_id||'',name=configuredAssessmentLabel(x),allDeadlines=g.deadlines.length===1,status=g.statuses.length===1?g.statuses[0]:'MIXED',nextStatus=status==='OPEN'?'CLOSED':'OPEN',classLabel=[x.class_name,x.stream].filter(Boolean).join(' ')||'Class-wide';return `<tr><td>${esc(classLabel)}</td><td>${g.subjects.size?`${g.subjects.size} subject${g.subjects.size===1?'':'s'}`:'All subjects'}</td><td><b>${esc(name)}</b><br><span class="muted small">${esc(x.assessment_type||'')}</span></td><td>${g.maxima.length===1?esc(g.maxima[0]):'Varies by subject'}</td><td><span class="pill">${esc(status)}</span> <button class="btn secondary mini toggle-configured-assessment" type="button" data-assessment-id="${esc(x.id)}" data-class-id="${esc(scopeClass)}" data-year-id="${esc(y)}" data-term-id="${esc(t)}" data-status="${esc(status==='MIXED'?'CLOSED':status)}">${nextStatus==='OPEN'?'Activate':'Disable'}</button></td><td><input class="admin-assessment-deadline" type="datetime-local" data-assessment-id="${esc(x.id)}" value="${localDateTimeValue(allDeadlines?g.deadlines[0]:'')}"></td><td><button class="btn secondary edit-configured-assessment" type="button" data-assessment-id="${esc(x.id)}" data-class-id="${esc(scopeClass)}" data-year-id="${esc(y)}" data-term-id="${esc(t)}" data-name="${esc(name)}" data-max="${esc(g.maxima.length===1?g.maxima[0]:x.max_mark)}" data-weight="${esc(x.weight||0)}">Edit</button> <button class="btn danger mini remove-configured-assessment" type="button" data-assessment-id="${esc(x.id)}" data-class-id="${esc(scopeClass)}" data-year-id="${esc(y)}" data-term-id="${esc(t)}" aria-label="Remove ${esc(name)} from ${esc(classLabel)}">Remove</button></td></tr>`}).join('')}</tbody></table></div>`:'<div class="notice">No assessments have been configured for the selected class and term.</div>';
 if(classIds.length===1)await loadMeritConfiguration(y,t,classIds[0]);else $('meritUnifiedMount').innerHTML='<div class="notice">Select exactly one class to edit its overall merit configuration. Multi-class assessment setup remains available above.</div>';
 }catch(e){box.innerHTML=`<div class="notice">Unable to load configured assessments: ${esc(e.message)}</div>`;}
}
function assessmentDefinitionRow(kind='MAIN',name=''){const tr=document.createElement('tr');tr.className='assessment-definition';const suggestedMax=String(name).trim().toUpperCase()==='OPENER'?50:100;tr.innerHTML=`<td><select class="assessment-kind"><option value="MAIN">Main exam</option><option value="CAT">CAT</option></select></td><td><input class="assessment-name" maxlength="60" required></td><td><input class="assessment-max" type="number" min="0.01" step="0.01" value="${suggestedMax}" required></td><td><input class="assessment-weight" type="number" min="0" max="100" step="0.01" value="0" required></td><td><input class="assessment-included" type="checkbox" checked aria-label="Include this assessment in the final result"></td><td><input class="assessment-enabled" type="checkbox" checked aria-label="Enable marks for this assessment now"></td><td><button class="btn danger mini remove-assessment-definition" type="button">Remove</button></td>`;tr.querySelector('.assessment-kind').value=kind;tr.querySelector('.assessment-name').value=name;return tr;}
let meritSetupGroups=[];
async function loadMeritConfiguration(yearId,termId,classId){
 const box=$('meritUnifiedMount');if(!box)return;
 try{
  const query=new URLSearchParams({academic_year_id:yearId,term_id:termId,class_id:classId});
  const setup=await api(`/api/merit-flex/${sid}/setup?${query}`);
  const grouped=new Map();
  for(const a of setup.assessments||[]){
   const name=String(a.name||'').trim();if(!name)continue;
   const type=String(a.assessment_type||'').trim().toUpperCase().replace(/[-\s]+/g,'_');
   const standardNames={OPENER:'Opener',MID_TERM:'Mid Term',END_TERM:'End Term'};
   const cat=type.startsWith('CAT')||/\bCAT\b|CONTINUOUS/i.test(name);
   const displayName=standardNames[type]||name;
   const key=standardNames[type]?`EXAM:${type}`:`${cat?'CAT':'EXAM'}:${name.toUpperCase().replace(/\s+/g,' ')}`;
   if(!grouped.has(key))grouped.set(key,{key,name:displayName,cat,ids:[],maxMarks:[],include:a.include_in_final!==false});
   const group=grouped.get(key);
   group.ids.push(String(a.id));
   group.maxMarks.push(Number(a.max_mark));
  }
  meritSetupGroups=[...grouped.values()].sort((a,b)=>a.cat===b.cat?a.name.localeCompare(b.name):a.cat?1:-1);
  const profile=setup.profile,selectedIds=new Set((profile?.selected_assessment_ids||[]).map(String));
  const defaults=meritSetupGroups.filter(g=>profile?g.ids.some(id=>selectedIds.has(id)):!g.cat&&g.include);
  const currentWeights=profile?.custom_weights||{};
  const selectedGroups=meritSetupGroups.filter(g=>defaults.includes(g));
  const fallbackWeight=selectedGroups.length?100/selectedGroups.length:0;
  const mode=profile?.cat_group_mode||'INDIVIDUAL';
  box.innerHTML=`<div class="grid"><label>Calculation method<select id="meritCalculationMode"><option value="INDIVIDUAL">Equal contribution per selected exam</option><option value="CAT_GROUP">Treat selected CATs as one averaged group</option><option value="CUSTOM">Set custom percentage contributions</option></select></label><div class="notice"><b>How contributions work:</b> the mark is first converted to a percentage of its maximum (for example, 20/50 = 40%). Equal mode gives each selected exam the same share. Custom mode lets you set each share; selected weights must total 100%.</div></div><p class="muted small">Select the assessments that count toward term merit and the report-card average. The table shows each maximum mark and the actual percentage contribution under the selected method. Disabled/unselected exams remain in subject results but do not count in the average.</p><div class="table-wrap"><table><thead><tr><th>Include in average</th><th>Exam / CAT</th><th>Type</th><th>Maximum mark (out of)</th><th>Custom weight / actual contribution (%)</th></tr></thead><tbody>${meritSetupGroups.map((g,i)=>{const checked=profile?g.ids.some(id=>selectedIds.has(id)):!g.cat&&g.include;const weight=Number(currentWeights[g.ids.find(id=>currentWeights[id]!==undefined)]??fallbackWeight),maxMarks=[...new Set(g.maxMarks.filter(Number.isFinite))];return `<tr><td><input type="checkbox" class="merit-assessment-selected" data-group="${i}" ${checked?'checked':''} aria-label="Include ${esc(g.name)} in the term average"></td><td><b>${esc(g.name)}</b></td><td>${g.cat?'CAT':'Main exam'}</td><td>${maxMarks.length===1?esc(maxMarks[0]):maxMarks.length?'Varies by subject':'—'}</td><td><input type="number" class="merit-assessment-weight" data-group="${i}" min="0" max="100" step="0.01" value="${weight.toFixed(2)}" aria-label="Custom contribution for ${esc(g.name)}"><small class="merit-assessment-contribution" data-group="${i}" aria-live="polite">Not included</small></td></tr>`}).join('')||'<tr><td colspan="5">No exams or CATs are configured for this class and term.</td></tr>'}</tbody></table></div><p id="meritContributionSummary" class="notice" aria-live="polite"></p><p class="muted small">To weight by the raw mark ranges, use maximum-mark proportions. Example: Opener /50 and End Term /100 gives 33.33% and 66.67%. You can also keep equal contribution or enter custom percentages.</p><div class="actions"><button type="button" class="btn secondary" id="useMaxMarkWeights">Use maximum-mark proportions</button><button class="btn primary" id="saveMeritConfiguration" type="button">Save approved exams and term average</button></div><p id="meritConfigurationStatus" class="notice" aria-live="polite">${profile?'Saved merit configuration loaded.':'Default: include main exams and keep CATs separate from overall merit.'}</p>`;
  $('meritCalculationMode').value=mode;
  const setWeightInputs=()=>{
   const selected=[...box.querySelectorAll('.merit-assessment-selected:checked')]
    .map(input=>meritSetupGroups[Number(input.dataset.group)]).filter(Boolean);
   const cats=selected.filter(group=>group.cat),mains=selected.filter(group=>!group.cat);
   const mode=$('meritCalculationMode').value;
   const components=mode==='CAT_GROUP'?mains.length+(cats.length?1:0):selected.length;
   const componentWeight=components?100/components:0;
   box.querySelectorAll('.merit-assessment-weight').forEach(input=>{
    const group=meritSetupGroups[Number(input.dataset.group)];
    input.disabled=mode!=='CUSTOM';
    const contribution=box.querySelector(`.merit-assessment-contribution[data-group="${input.dataset.group}"]`);
    const included=selected.includes(group);
    if(!included){contribution.textContent='Not included';return;}
    const weight=mode==='CUSTOM'
     ?Number(input.value)
     :mode==='CAT_GROUP'&&group.cat&&cats.length
      ?componentWeight/cats.length
      :componentWeight;
    contribution.textContent=Number.isFinite(weight)&&weight>=0
     ?`${weight.toFixed(2)}% of average`
     :'Enter a valid weight';
   });
   const summary=$('meritContributionSummary');
   const total=mode==='CUSTOM'
    ?selected.reduce((sum,group)=>sum+Number(box.querySelector(`.merit-assessment-weight[data-group="${meritSetupGroups.indexOf(group)}"]`)?.value),0)
    :selected.length?100:0;
   summary.textContent=!selected.length
    ?'Select at least one exam or CAT to see its contribution.'
    :`Selected contribution total: ${total.toFixed(2)}%${mode==='CUSTOM'?' (must equal 100%)':''}`;
   summary.setAttribute('role',mode==='CUSTOM'&&Math.abs(total-100)>0.02?'alert':'status');
  };
  $('meritCalculationMode').addEventListener('change',setWeightInputs);
  box.querySelectorAll('.merit-assessment-selected').forEach(input=>input.addEventListener('change',setWeightInputs));
  box.querySelectorAll('.merit-assessment-weight').forEach(input=>input.addEventListener('input',setWeightInputs));
  setWeightInputs();
  $('useMaxMarkWeights').addEventListener('click',()=>{
   const status=$('meritConfigurationStatus'),chosen=[...box.querySelectorAll('.merit-assessment-selected:checked')].map(input=>meritSetupGroups[Number(input.dataset.group)]).filter(Boolean);
   if(!chosen.length){status.textContent='Select at least one exam or CAT first.';return;}
   if(chosen.some(group=>{const valid=group.maxMarks.filter(Number.isFinite);return valid.length!==group.maxMarks.length||new Set(valid).size!==1||!valid.length;})){
    status.textContent='Maximum marks differ by subject for at least one selected assessment. Make each assessment maximum consistent before using this option.';
    status.setAttribute('role','alert');return;
   }
   const maxima=chosen.map(group=>group.maxMarks[0]),total=maxima.reduce((sum,value)=>sum+value,0);
   if(!Number.isFinite(total)||total<=0){status.textContent='Selected assessments need valid maximum marks greater than zero.';status.setAttribute('role','alert');return;}
   let assigned=0;
   chosen.forEach((group,index)=>{
    const weight=index===chosen.length-1?100-assigned:Math.round(maxima[index]/total*10000)/100;
    assigned+=weight;
    box.querySelector(`.merit-assessment-weight[data-group="${meritSetupGroups.indexOf(group)}"]`).value=weight.toFixed(2);
   });
   $('meritCalculationMode').value='CUSTOM';setWeightInputs();
   status.removeAttribute('role');status.textContent=`Maximum-mark proportions applied (${maxima.join(' + ')} = ${total} total marks). Save to use them for term merit and report-card averages.`;
  });
  $('saveMeritConfiguration').addEventListener('click',async()=>{
   const status=$('meritConfigurationStatus'),chosen=[...box.querySelectorAll('.merit-assessment-selected:checked')].map(input=>meritSetupGroups[Number(input.dataset.group)]).filter(Boolean);
   const ids=[...new Set(chosen.flatMap(g=>g.ids))],selectedMode=$('meritCalculationMode').value,weights={};
   if(!ids.length){status.textContent='Select at least one exam or CAT for overall merit.';return;}
   if(selectedMode==='CUSTOM'){
    const totals=new Map(chosen.map(g=>[g.key,Number(box.querySelector(`.merit-assessment-weight[data-group="${meritSetupGroups.indexOf(g)}"]`)?.value)]));
    if([...totals.values()].some(v=>!Number.isFinite(v)||v<0||v>100)){status.textContent='Enter a valid weight from 0 to 100 for each selected exam.';return;}
    const total=[...totals.values()].reduce((sum,value)=>sum+value,0);
    if(Math.abs(total-100)>0.02){status.textContent=`Selected exam weights must total 100%. Current total: ${total.toFixed(2)}%.`;return;}
    for(const group of chosen)for(const id of group.ids)weights[id]=totals.get(group.key);
   }
   status.textContent='Saving overall merit settings…';
   try{await api(`/api/merit-flex/${sid}/profile`,{method:'PUT',body:{academic_year_id:yearId,term_id:termId,class_id:classId,selected_assessment_ids:ids,cat_group_mode:selectedMode,custom_weights:weights}});status.textContent='Overall merit settings saved.';await loadMeritConfiguration(yearId,termId,classId);}catch(e){status.textContent=e.message;status.setAttribute('role','alert');}
  });
 }catch(e){box.innerHTML=`<div class="notice" role="alert">Unable to load overall merit settings: ${esc(e.message)}</div>`;}
}
async function createClassAssessments(){
 const y=$('asYear').value,t=$('asTerm').value,classIds=[...$('asClass').selectedOptions].map(option=>option.value).filter(Boolean);
 if(!y||!t||!classIds.length)return alert('Select academic year, term and at least one class first.');
 const definitions=[...document.querySelectorAll('#assessmentDefinitionRows .assessment-definition')].map(row=>({kind:row.querySelector('.assessment-kind').value,name:row.querySelector('.assessment-name').value.trim(),max_mark:Number(row.querySelector('.assessment-max').value),weight:Number(row.querySelector('.assessment-weight')?.value),include_in_final:row.querySelector('.assessment-included')?.checked!==false,status:row.querySelector('.assessment-enabled').checked?'OPEN':'CLOSED'}));
 if(!definitions.length)return alert('Add at least one exam or CAT.');
 if(definitions.some(x=>!x.name||!Number.isFinite(x.max_mark)||x.max_mark<=0))return alert('Every exam or CAT needs a name and a maximum mark greater than zero.');
 if(definitions.some(x=>!Number.isFinite(x.weight)||x.weight<0||x.weight>100))return alert('Every assessment needs a weight between 0 and 100 percent.');
 const includedTotal=definitions.filter(x=>x.include_in_final).reduce((sum,x)=>sum+x.weight,0);
 if(definitions.some(x=>x.include_in_final&&x.weight===0))return alert('An assessment included in the final result cannot have a 0 percent weight.');
 if(Math.abs(includedTotal-100)>0.000001)return alert(`Included assessment weights must total exactly 100 percent. Current total: ${includedTotal.toFixed(2)} percent.`);
 const names=definitions.map(x=>x.name.toLocaleLowerCase());if(new Set(names).size!==names.length)return alert('Use a different name for each exam or CAT in this setup.');
 try{const r=await api(`/api/assessments/${sid}/${y}/${t}/class-bulk`,{method:'POST',body:{class_ids:classIds,assessments:definitions}});$('assessmentBulkMsg').textContent=`${r.message} Created: ${r.created}; already existed: ${r.skipped}.`;await loadConfiguredAssessments();await loadControlAssessments();}catch(e){$('assessmentBulkMsg').textContent=e.message;}
}
document.addEventListener('click',async e=>{
 const edit=e.target.closest('.edit-configured-assessment');
 if(edit){
   const name=prompt('Assessment name:',edit.dataset.name||''); if(name===null)return;
  const max=prompt('Maximum mark for this exam across the selected subjects (e.g. 30, 50, 100):',edit.dataset.max||'100'); if(max===null)return;
  try{await api(`/api/assessments/${sid}/${edit.dataset.yearId}/${edit.dataset.termId}/${edit.dataset.assessmentId}`,{method:'PATCH',body:{name:name.trim(),max_mark:Number(max),class_id:edit.dataset.classId||$('asClass').value||undefined}});$('assessmentBulkMsg').textContent='Assessment updated successfully across the selected class and its subjects.';await loadConfiguredAssessments();await loadControlAssessments();}catch(x){alert(x.message);}
   return;
 }
 const rem=e.target.closest('.remove-configured-assessment');
 if(rem){
   if(!confirm('Remove this combined assessment from the class and all its subjects? Removal is refused if any subject has recorded marks.'))return;
   const classQuery=rem.dataset.classId?`?class_id=${encodeURIComponent(rem.dataset.classId)}`:'';
   try{const result=await api(`/api/assessments/${sid}/${rem.dataset.yearId}/${rem.dataset.termId}/${rem.dataset.assessmentId}${classQuery}`,{method:'DELETE'});$('assessmentBulkMsg').textContent=`Combined assessment removed from ${result.removed_count||1} subject record(s).`;await loadConfiguredAssessments();await loadControlAssessments();}catch(x){alert(x.message);}
   return;
 }
 const toggle=e.target.closest('.toggle-configured-assessment');
 if(toggle){
   const next=toggle.dataset.status==='OPEN'?'CLOSED':'OPEN';
   if(!confirm(`${next==='OPEN'?'Activate':'Disable'} marks entry for this assessment in the selected class?`))return;
   try{await api(`/api/assessments/${sid}/${toggle.dataset.yearId}/${toggle.dataset.termId}/${toggle.dataset.assessmentId}`,{method:'PATCH',body:{status:next,class_id:toggle.dataset.classId||undefined}});$('assessmentBulkMsg').textContent=`Marks entry ${next==='OPEN'?'activated':'disabled'} for this assessment.`;await loadConfiguredAssessments();await loadControlAssessments();}catch(x){alert(x.message);}
 }
});
function defaultGradingRows(){return [
 {label:'EE',min_mark:80,max_mark:100,points:4,descriptor:'Exceeding Expectations',remark:'Excellent'},
 {label:'ME',min_mark:60,max_mark:79,points:3,descriptor:'Meeting Expectations',remark:'Good'},
 {label:'AE',min_mark:40,max_mark:59,points:2,descriptor:'Approaching Expectations',remark:'Developing'},
 {label:'BE',min_mark:0,max_mark:39,points:1,descriptor:'Below Expectations',remark:'Needs Support'}
];}
function addGradingRow(row={label:'',min_mark:'',max_mark:'',points:'',descriptor:'',remark:''}){const body=$('gradingBandRows');if(!body)return;const tr=document.createElement('tr');tr.innerHTML=`<td><input class="grade-label" value="${esc(row.label)}" placeholder="EE" required></td><td><input class="grade-min" type="number" min="0" max="100" step="0.01" value="${row.min_mark}" required></td><td><input class="grade-max" type="number" min="0" max="100" step="0.01" value="${row.max_mark}" required></td><td><input class="grade-points" type="number" min="0" step="0.01" value="${row.points}" required></td><td><input class="grade-desc" value="${esc(row.descriptor)}" placeholder="Descriptor"></td><td><input class="grade-remark" value="${esc(row.remark)}" placeholder="Remark"></td><td><button type="button" class="btn danger mini remove-grade-row">Remove</button></td>`;body.appendChild(tr);}
function getGradingBands(){return [...document.querySelectorAll('#gradingBandRows tr')].map(tr=>({label:tr.querySelector('.grade-label')?.value.trim(),min_mark:Number(tr.querySelector('.grade-min')?.value),max_mark:Number(tr.querySelector('.grade-max')?.value),points:Number(tr.querySelector('.grade-points')?.value||0),descriptor:tr.querySelector('.grade-desc')?.value.trim()||'',remark:tr.querySelector('.grade-remark')?.value.trim()||''})).filter(x=>x.label&&Number.isFinite(x.min_mark)&&Number.isFinite(x.max_mark));}

function renderGradingChecks(selectId,boxId){
 const select=document.getElementById(selectId);
 if(!select)return;

 let box=document.getElementById(boxId);
 if(!box){
  box=document.createElement('div');
  box.id=boxId;
  box.style.cssText='display:grid;gap:9px;padding:12px;border:1px solid #cbd5d1;border-radius:10px;max-height:250px;overflow:auto';
  (select.closest('label')||select).insertAdjacentElement('afterend',box);
 }

 select.style.display='none';

 box.replaceChildren();

 for(const option of select.options){
  if(option.disabled)continue;

  const label=document.createElement('label');
  label.style.cssText='display:flex;align-items:center;gap:10px;cursor:pointer';

  const input=document.createElement('input');
  input.type='checkbox';
  input.checked=option.selected;
  input.value=option.value;
  input.dataset.gradingTarget=selectId;
  input.style.cssText='width:18px;height:18px';

  input.addEventListener('change',()=>{
   option.selected=input.checked;
   select.dispatchEvent(new Event('change',{bubbles:true}));
  });

  label.append(input,document.createTextNode(option.textContent));
  box.append(label);
 }
}

function renderGradingClassChecks(){renderGradingChecks('gradingTargets','gradingClassChecks');renderGradingChecks('gradingLevelTargets','gradingLevelChecks');}

function initGradingEditor(){const target=$('gradingTargets'),levelTarget=$('gradingLevelTargets'),body=$('gradingBandRows');if(target){const classes=roleAllowedClasses(state.classes||[]);target.innerHTML=classes.map(x=>`<option value="${esc(x.id)}">${esc(`${x.name||''} ${x.stream||''} · ${x.level_name||''}`.trim())}</option>`).join('')||'<option disabled>No classes found for this school</option>';}if(levelTarget){const levels=(state.structure||[]);levelTarget.innerHTML=levels.map(x=>`<option value="${esc(x.level_id)}">${esc(`${x.section_name||''} · ${x.name||''}`)}</option>`).join('')||'<option disabled>No levels found</option>';}if(body&&!body.children.length)defaultGradingRows().forEach(addGradingRow);renderGradingClassChecks();}safeOn('addGradingLevel','click',()=>addGradingRow());safeOn('gradingList','click',e=>{const b=e.target.closest('.edit-grading');if(!b)return;const x=(window.pmGradingSystems||[]).find(v=>String(v.id)===String(b.dataset.gradingId));if(!x)return;const f=$('gradingForm');f.dataset.editId=x.id;f.name.value=x.name||'';f.code.value=x.code||'';if(f.description)f.description.value=x.description||'';document.querySelectorAll('#gradingTargets option').forEach(o=>o.selected=(x.target_class_ids||[]).some(id=>String(id)===String(o.value)));document.querySelectorAll('#gradingLevelTargets option').forEach(o=>o.selected=(x.target_level_ids||[]).some(id=>String(id)===String(o.value)));renderGradingClassChecks();document.getElementById('gradingBandRows').innerHTML='';(Array.isArray(x.bands)?x.bands:[]).forEach(addGradingRow);$('gradingMsg').textContent=`Editing ${x.name}. Save grading system to apply the changes.`;document.getElementById('gradingForm')?.scrollIntoView({behavior:'smooth',block:'start'});});
safeOn('gradingBandRows','click',e=>{if(e.target.closest('.remove-grade-row')){const tr=e.target.closest('tr');if(tr)tr.remove();}});
function wireAssessmentForms(){
 safeOn('createClassAssessments','click',createClassAssessments);
 safeOn('addAssessmentDefinition','click',()=>{$('assessmentDefinitionRows').appendChild(assessmentDefinitionRow());});
 function updateAssessmentWeightTotal(){
  const total=[...document.querySelectorAll('#assessmentDefinitionRows .assessment-definition')].filter(row=>row.querySelector('.assessment-included')?.checked).reduce((sum,row)=>sum+(Number(row.querySelector('.assessment-weight')?.value)||0),0);
  const label=$('assessmentWeightTotal');
  if(label){label.textContent=`Included weight: ${total.toFixed(2).replace(/\.?0+$/,'')}%`;label.style.color=Math.abs(total-100)<0.000001?'#176b43':'#b42318';}
 }
 safeOn('assessmentDefinitionRows','click',e=>{
  const remove=e.target.closest('.remove-assessment-definition');
  if(remove){remove.closest('.assessment-definition')?.remove();updateAssessmentWeightTotal();}
 });
 safeOn('assessmentDefinitionRows','input',updateAssessmentWeightTotal);
 safeOn('assessmentDefinitionRows','change',updateAssessmentWeightTotal);
 updateAssessmentWeightTotal();
 safeOn('asClass','change',loadAssessmentClassSubjects);
 safeOn('asTerm','change',loadAssessmentClassSubjects);
 safeOn('asYear','change',async()=>{await terms($('asYear').value,$('asTerm'));await loadAssessmentClassSubjects();});
 safeOn('assessmentList','click',async e=>{const btn=e.target.closest('.save-assessment-deadline');if(!btn)return;const input=document.querySelector(`.admin-assessment-deadline[data-assessment-id="${btn.dataset.assessmentId}"]`);const raw=input?.value||'';if(!raw){$('deadlineMsg').textContent='Choose a date and time before saving the deadline.';return;}const d=new Date(raw);if(Number.isNaN(d.getTime())){$('deadlineMsg').textContent='The selected deadline is invalid. Choose the date and time again.';return;}try{setBusy(btn,true,'Saving…');const r=await api(`/api/assessments/${sid}/${btn.dataset.yearId}/${btn.dataset.termId}/${btn.dataset.assessmentId}`,{method:'PATCH',body:{deadline_at:d.toISOString(),status:'OPEN'}});$('deadlineMsg').textContent=r.deadline_at?`Deadline saved successfully: ${new Date(r.deadline_at).toLocaleString()}. Mark entry is OPEN.`:'Deadline was not saved; please try again.';await loadConfiguredAssessments();await loadControlAssessments();}catch(err){alert(err.message)}finally{setBusy(btn,false)}});
 safeOn('gradingForm','submit',async e=>{e.preventDefault();try{const f=Object.fromEntries(new FormData(e.target));const bands=getGradingBands();if(!bands.length)throw new Error('Add at least one grading level.');const targetClassIds=[...document.querySelectorAll('#gradingClassChecks input[type="checkbox"]:checked')].map(x=>x.value);const targetLevelIds=[...document.querySelectorAll('#gradingLevelChecks input[type="checkbox"]:checked')].map(x=>x.value);if(!targetClassIds.length&&!targetLevelIds.length)throw new Error('Select at least one target class or level.');const editId=e.target.dataset.editId||'';if(editId){await api(`/api/grading/${sid}/systems/${editId}`,{method:'PATCH',body:{name:f.name,code:f.code,description:f.description,bands,target_class_ids:targetClassIds,target_level_ids:targetLevelIds}});delete e.target.dataset.editId;$('gradingMsg').textContent=`Updated ${bands.length} grading band(s) and applied them to ${targetClassIds.length} class(es)${targetLevelIds.length?` plus ${targetLevelIds.length} level fallback(s)`:''}.`;e.target.reset();document.querySelectorAll('#gradingTargets option,#gradingLevelTargets option').forEach(o=>o.selected=false);document.getElementById('gradingBandRows').innerHTML='';defaultGradingRows().forEach(addGradingRow);renderGradingClassChecks();await loadGradings();return;}const created=await api(`/api/grading/${sid}/systems`,{method:'POST',body:{name:f.name,code:f.code,description:f.description,bands,target_class_ids:targetClassIds,target_level_ids:targetLevelIds}});e.target.reset();initGradingEditor();$('gradingMsg').textContent=`Saved ${bands.length} grading band(s) for ${targetClassIds.length} class(es)${targetLevelIds.length?` plus ${targetLevelIds.length} level fallback(s)`:''}.`;await loadGradings();}catch(x){$('gradingMsg').textContent=x.message;}});
 safeOn('resYear','change',async()=>{await terms($('resYear').value,$('resTerm'));await setupResultFilters();});safeOn('resTerm','change',async()=>{await rebuildResultAssessments();});safeOn('resClass','change',async()=>{await rebuildResultSubjects();});safeOn('resSubject','change',async()=>{await rebuildResultAssessments();});
}
safeOn('openResultsPublishing','click',()=>showSection('publishResults'));
safeOn('returnToMarkControl','click',()=>showSection('markControl'));
safeOn('openConfigurableMerit','click',()=>{if(typeof window.zelimuOpenAssessmentModule==='function')window.zelimuOpenAssessmentModule('analytics');else showSection('analytics');document.querySelector('#analytics [data-za-tool="merit"]')?.click();});
safeOn('openMeritAnalyticsFromSetup','click',()=>{if(typeof window.zelimuOpenAssessmentModule==='function')window.zelimuOpenAssessmentModule('analytics');else showSection('analytics');document.querySelector('#analytics [data-za-tool="merit"]')?.click();});
function wireDynamicButtons(){safeOn('peopleOpenClassLists','click',()=>showSection('classLists'));safeOn('peopleOpenAssignments','click',()=>showSection('assign'));safeOn('loadResults','click',loadResults);safeOn('generateMerit','click',generateMerit);safeOn('meritPdf','click',()=>{const y=$('mYear').value,t=$('mTerm').value,c=$('mClass').value,a=$('mAssessment')?.value;if(!y||!t||!c)return alert('Select academic year, term and class first.');const qs=new URLSearchParams({academic_year_id:y,term_id:t,class_id:c});if(a)qs.set('assessment_id',a);openProtectedPdf(`/api/merit/${sid}/pdf?${qs.toString()}`).catch(e=>alert(e.message));});safeOn('profileClose','click',()=>{$('profileModal').classList.remove('open');$('profileModal').setAttribute('aria-hidden','true');});safeOn('classes','click',async e=>{const b=e.target.closest('.class-open,.class-delete');if(!b)return;const id=b.dataset.classId;if(b.classList.contains('class-open')){showSection('people');if($('learnerFilterClass')){$('learnerFilterClass').value=id;renderLearners();}}else{if(!confirm(`Remove class ${b.dataset.className||''}?`))return;try{await api(`/api/people/${sid}/classes/${id}`,{method:'DELETE'});await load();}catch(x){alert(x.message);}}});safeOn('teachers','click',e=>{const b=e.target.closest('[data-teacher-id]');if(!b)return;const id=b.dataset.teacherId;const t=state.teachers.find(x=>String(x.id)===String(id));if(!t)return;['aTeacher','ctTeacher','accountTeacher','leadershipTeacher'].forEach(k=>{const el=$(k);if(el){el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}));}});showSection('assign');$('assignmentTeacherFilter').value=id;renderAssignments();$('assignmentSummary').textContent=`Teacher selected: ${t.first_name||''} ${t.last_name||''}. Assignment, class-teacher and account controls are ready below.`;window.scrollTo({top:document.getElementById('assign')?.offsetTop||0,behavior:'smooth'});});safeOn('classTeachers','click',e=>{const b=e.target.closest('.class-teacher-select');if(!b)return;const t=b.dataset.teacherId,c=b.dataset.classId;if($('ctTeacher'))$('ctTeacher').value=t;if($('ctClass'))$('ctClass').value=c;showSection('assign');window.scrollTo({top:document.getElementById('assign')?.offsetTop||0,behavior:'smooth'});});safeOn('learners','click',async e=>{const b=e.target.closest('[data-learner-id]');if(!b)return;const id=b.dataset.learnerId;if(e.target.closest('.learner-remove')){if(!['SCHOOL_ADMIN','ADMIN','CLASS_TEACHER','SENIOR_TEACHER'].includes(user.role))return;const l=state.learners.find(x=>String(x.id)===String(id));const reason=prompt(`Reason for removing ${l?[l.first_name,l.last_name].filter(Boolean).join(' '):'this learner'} from class:`);if(reason===null)return;if(!reason.trim())return alert('A reason is required.');try{await api(`/api/people/${sid}/learners/${id}/remove-from-class`,{method:'POST',body:{academic_year_id:$('learnerFilterYear').value,reason}});await load();alert('Learner removed from class. Historical records remain preserved.');}catch(x){alert(x.message);}}else openLearner(id);});safeOn('classReportRows','click',e=>{const pdf=e.target.closest('.learner-report-pdf');if(pdf){const l=pdf.dataset.learnerId,y=$('reportYear').value,t=$('reportTerm').value;if(l&&y&&t)openProtectedPdf(`/api/reports/${sid}/term/${l}/${y}/${t}/pdf`).catch(x=>alert(x.message));return;}const b=e.target.closest('.learner-report');if(!b)return;$('reportLearner').value=b.dataset.learnerId;showSection('reports');});}
const protectedPdfCache=new Map();
function clearProtectedPdfCache(){protectedPdfCache.clear();}
window.clearProtectedPdfCache=clearProtectedPdfCache;
async function fetchProtectedPdfBlob(url){
 const key=String(url);
 const hit=protectedPdfCache.get(key);
 if(hit && hit.expires>Date.now())return hit.promise;
 const promise=(async()=>{
   const r=await fetch(url,{cache:'no-store',headers:{Authorization:'Bearer '+localStorage.getItem('token')}});
   if(r.status===401){localStorage.removeItem('token');localStorage.removeItem('user');location.replace('/login.html');throw new Error('Session expired. Please sign in again.');}
   if(!r.ok){let d={};try{d=await r.json()}catch{}throw new Error(d.error||`PDF request failed (${r.status})`);}
   const blob=await r.blob();
   if(!blob.size)throw new Error('The server returned an empty PDF.');
   return blob;
 })();
 const entry={promise,expires:Infinity};
 protectedPdfCache.set(key,entry);
 promise.then(()=>{
   if(protectedPdfCache.get(key)!==entry)return;
   entry.expires=Date.now()+300000;
   if(protectedPdfCache.size>8){
     for(const [oldKey,oldEntry] of protectedPdfCache){
       if(oldKey!==key&&oldEntry.expires!==Infinity){protectedPdfCache.delete(oldKey);break;}
     }
   }
 },()=>{if(protectedPdfCache.get(key)===entry)protectedPdfCache.delete(key);});
 return promise;
}
async function openProtectedPdf(url,existingPopup=null){
 const popup=existingPopup||window.open('about:blank','_blank');
 if(!popup)throw new Error('Your browser blocked the PDF window. Please allow pop-ups for ZELIMU CBC and try again.');
 try{popup.document.open();popup.document.write('<!doctype html><html><head><title>ZELIMU CBC PDF</title></head><body style="font-family:Arial,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f8fafc;color:#17365D"><div style="text-align:center"><div style="font-size:28px;font-weight:700">ZELIMU CBC</div><div style="margin-top:10px">Preparing PDF…</div><div style="margin:14px auto;width:220px;height:6px;background:#e5e7eb;border-radius:99px;overflow:hidden"><div style="width:45%;height:100%;background:#17365D"></div></div></div></body></html>');popup.document.close();}catch{}
 try{const blob=await fetchProtectedPdfBlob(url);const u=URL.createObjectURL(blob);popup.location.href=u;setTimeout(()=>URL.revokeObjectURL(u),5*60*1000);return true;}catch(e){try{popup.close();}catch{}throw new Error(e.message||'Unable to prepare PDF.');}
}
async function loadGradings(){const el=$('gradingList');if(!el)return;try{const r=await api(`/api/grading/${sid}/systems`);window.pmGradingSystems=r||[];el.innerHTML=(r||[]).map(x=>`<div class="item"><b>${esc(x.name)}</b> · ${esc(x.code)} <button type="button" class="btn secondary mini edit-grading" data-grading-id="${esc(x.id)}">Edit</button> <button type="button" class="btn secondary mini remove-grading" data-grading-id="${esc(x.id)}" style="color:#b91c1c;border-color:#b91c1c">Remove</button><br><span class="muted small">${esc(x.description||'')} · ${Array.isArray(x.bands)?x.bands.length:0} grading levels</span></div>`).join('')||'<div class="notice">No grading systems created yet.</div>';}catch(e){el.innerHTML=`<div class="notice">${esc(e.message)}</div>`;}}
function initPromotion(){const fill=(id,arr,empty)=>opts($(id),arr,x=>`${x.name||x.class_name||x.year_label||''}${x.stream?' '+x.stream:''}`,empty);fill('promotionSourceYear',state.years,'Select source year…');fill('promotionDestinationYear',state.years,'Select destination year…');const sourceClasses=state.classes,destClasses=state.classes;fill('promotionSourceClass',sourceClasses,'Select source class…');fill('promotionDestinationClass',destClasses,'Select destination class…');const autoDestination=()=>{const sc=state.classes.find(x=>String(x.id)===String($('promotionSourceClass').value));if(!sc)return;const sourceLevel=state.classes.filter(x=>String(x.school_level_id)===String(sc.school_level_id));const levelRows=state.classes.map(x=>({id:x.school_level_id,name:x.level_name,sort:Number(x.sort_order||0)})).filter((x,i,a)=>a.findIndex(y=>String(y.id)===String(x.id))===i).sort((a,b)=>a.sort-b.sort);const idx=levelRows.findIndex(x=>String(x.id)===String(sc.school_level_id));const nextLevel=idx>=0?levelRows[idx+1]:null;let candidate=nextLevel?state.classes.filter(x=>String(x.school_level_id)===String(nextLevel.id)):[];if(sc.stream)candidate=candidate.filter(x=>String(x.stream||'').toLowerCase()===String(sc.stream||'').toLowerCase());if(!candidate.length&&nextLevel)candidate=state.classes.filter(x=>String(x.school_level_id)===String(nextLevel.id));if(candidate[0]){$('promotionDestinationClass').value=candidate[0].id;$('promotionStatus').textContent=`Suggested destination: ${candidate[0].name} ${candidate[0].stream||''}. You can change it before promoting.`;}};safeOn('promotionSourceYear','change',async()=>{const y=$('promotionSourceYear').value;if(!y)return;const next=state.years.find(x=>Number(x.year_label)===Number(state.years.find(z=>String(z.id)===String(y))?.year_label)+1);if(next)$('promotionDestinationYear').value=next.id;try{const r=await api(`/api/people/${sid}/enrollments/${y}`);state.promotionEnrollments=r;$('promotionStatus').textContent=`${r.length} learner(s) found in source year.`;$('promotionLearners').innerHTML='';autoDestination();}catch(e){$('promotionStatus').textContent=e.message;}});safeOn('promotionSourceClass','change',()=>{if(state.promotionEnrollments){const c=$('promotionSourceClass').value;const r=state.promotionEnrollments.filter(x=>String(x.class_id)===String(c));$('promotionStatus').textContent=`${r.length} learner(s) found in the selected source class.`;autoDestination();}});safeOn('loadPromotionLearners','click',async()=>{const y=$('promotionSourceYear').value,c=$('promotionSourceClass').value;if(!y||!c)return alert('Select source academic year and source class first.');try{const r=await api(`/api/people/${sid}/enrollments/${y}`);state.promotionEnrollments=r.filter(x=>String(x.class_id)===String(c));$('promotionLearners').innerHTML=state.promotionEnrollments.map((x,i)=>`<label class="item"><input type="checkbox" class="promotion-learner" value="${x.learner_id}" checked> ${i+1}. ${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))} · ${esc(x.admission_no||'')}</label>`).join('')||'<div class="notice">No learners found.</div>';}catch(e){alert(e.message);}});safeOn('promoteSelected','click',async()=>{const ids=[...document.querySelectorAll('.promotion-learner:checked')].map(x=>x.value);const sy=$('promotionSourceYear').value,sc=$('promotionSourceClass').value,dy=$('promotionDestinationYear').value,dc=$('promotionDestinationClass').value;if(!ids.length||!sy||!sc||!dy||!dc)return alert('Select source/destination and at least one learner.');if(!confirm(`Promote ${ids.length} selected learner(s) to the destination class? Historical marks will remain in the source year.`))return;try{const r=await api(`/api/people/${sid}/promote`,{method:'POST',body:{learner_ids:ids,source_year_id:sy,source_class_id:sc,destination_year_id:dy,destination_class_id:dc}});$('promotionStatus').textContent=`Successfully promoted ${r.promoted} learner(s) into ${r.destination.class} ${r.destination.stream||''} for ${r.destination.year}.`;await load();}catch(e){alert(e.message);}});}

function wireAllCore(){wireSignOut();wireNavigation();wirePeopleForms();wireAcademicForms();wireAssignmentForms();wireTeacherAssignmentManager();wireAssessmentForms();wireMeritPdfActions();wireWorkspaceBackButtons();wireDynamicButtons();wireReportButtons();}
function markAssessmentKey(a){
 const type=String(a?.assessment_type||'').toUpperCase();
 const name=String(a?.name||'').trim().toLowerCase();
 return ['OPENER','MID_TERM','END_TERM'].includes(type) ? type : `${type}|${name}`;
}
function markAssessmentLabel(a){
 const type=String(a?.assessment_type||'').toUpperCase();
 const friendly={OPENER:'Opener',CAT:'CAT',CAT1:'CAT 1',CAT2:'CAT 2',MID_TERM:'Mid Term',END_TERM:'End Term'};
 return a?.canonical_name || (['OPENER','MID_TERM','END_TERM'].includes(type) ? (friendly[type]||type) : (a?.name && String(a.name).trim() ? a.name : (friendly[type]||type||'Assessment')));
}
function teacherAssignmentMatchesAssessment(a,assessments){
 if(!a)return false;
 const y=String($('markYear')?.value||''); if(y&&String(a.academic_year_id)!==y)return false;
 const t=String($('markTerm')?.value||''); if(t&&a.term_id&&String(a.term_id)!==t)return false;
 const key=state.selectedMarkAssessmentKey; if(!key)return true;
 return (assessments||[]).some(x=>markAssessmentKey(x)===key && (x.class_id==null||String(x.class_id)===String(a.class_id)) && (x.subject_id==null||String(x.subject_id)===String(a.subject_id)));
}
async function loadTeacherAssessmentChoices(){
 const y=$('markYear')?.value,t=$('markTerm')?.value;
 if(!y||!t)return;
 try{
   const raw=await api(`/api/assessments/${sid}/${y}/${t}`);
   const all=Array.isArray(raw)?raw:(Array.isArray(raw?.assessments)?raw.assessments:[]);
   // Closed assessments are hidden from entry selection so staff cannot
   // accidentally enter marks in a period that administrators have disabled.
   state.markAssessments=all.filter(x=>{
     const type=String(x.assessment_type||'').toUpperCase();
     const active=String(x.status||'OPEN').toUpperCase()==='OPEN';
     return active&&(type==='OPENER'||type==='MID_TERM'||type==='END_TERM'||type==='CAT'||type==='CAT1'||type==='CAT2');
   });
   const unique=[];
   const seen=new Set();
   state.markAssessments.forEach(x=>{
     const key=markAssessmentKey(x);
     if(!seen.has(key)){seen.add(key);unique.push(x);}
   });
   unique.sort((x,y)=>{
     const order={OPENER:1,CAT1:2,CAT2:2,CAT:2,MID_TERM:3,END_TERM:4};
     return (order[String(x.assessment_type).toUpperCase()]||5)-(order[String(y.assessment_type).toUpperCase()]||5)
       ||Number(x.assessment_order||0)-Number(y.assessment_order||0)
       ||String(x.name||'').localeCompare(String(y.name||''));
   });
   const previousAssessmentId=String($('markAssessment')?.value||'');
   const previousAssessmentKey=state.selectedMarkAssessmentKey||'';
   opts($('markAssessment'),unique,x=>markAssessmentLabel(x),'Select assessment…');
   if(previousAssessmentKey && unique.some(x=>markAssessmentKey(x)===previousAssessmentKey)){
     const chosen=unique.find(x=>markAssessmentKey(x)===state.selectedMarkAssessmentKey);
     $('markAssessment').value=chosen.id;
   }else if(previousAssessmentId && unique.some(x=>String(x.id)===previousAssessmentId)){
     const chosen=unique.find(x=>String(x.id)===previousAssessmentId);
     $('markAssessment').value=chosen.id;
     state.selectedMarkAssessmentKey=markAssessmentKey(chosen);
   }else{
     state.selectedMarkAssessmentKey='';
   }
   await loadTeacherClassChoices();
 }catch(e){
   state.markAssessments=[];
   opts($('markAssessment'),[] ,x=>x.name,'Select assessment…');
   $('teacherMsg').textContent=e.message;
 }
}
function renderTeacherAssignments(){
 const box=$('teacherAssignmentsMobile'); if(!box)return;
 const rows=(state.teacherAssignments||[]).filter(a=>a&&a.class_id&&a.subject_id);
 if(!rows.length){box.innerHTML='<div class="notice">No subject assignments were found for this teacher. Ask the administrator to assign the teacher to a class and subject.</div>';renderTeacherClassLists();return;}
 const unique=[...new Map(rows.map(a=>[`${a.class_id}|${a.subject_id}|${a.academic_year_id}|${a.term_id||''}`,a])).values()];
 box.innerHTML=unique.map(a=>`<button type="button" class="teacher-assignment-card" data-assignment-id="${a.id}"><span class="pill">MY SUBJECT</span><h3>${esc(a.subject_name||'Subject')}</h3><b>${esc(a.class_name||'Class')} ${esc(a.stream||'')}</b><div class="assignment-teacher">Teacher: ${esc([a.teacher_first_name,a.teacher_last_name].filter(Boolean).join(' ')||user.name||'Teacher')}</div><span class="btn primary enter-mark-btn">ENTER / VIEW MARKS</span></button>`).join('');
 renderTeacherClassLists();
}
function renderTeacherClassLists(){
 const box=$('teacherClassLists'); if(!box)return;
 const rows=(state.teacherAssignments||[]).filter(a=>a&&a.class_id&&a.subject_id);
 const groups=new Map();
 rows.forEach(a=>{const key=`${a.class_id}|${a.academic_year_id}|${a.term_id||''}`;if(!groups.has(key))groups.set(key,{...a,subjects:new Map()});groups.get(key).subjects.set(String(a.subject_id),a.subject_name||a.subject_code||'Subject');});
 if(!groups.size){box.innerHTML='';return;}
 box.innerHTML=`<div style="grid-column:1/-1"><h3>MY CLASS LISTS</h3><p class="muted small">These are the learner registers for classes where you teach a subject.</p></div>`+[...groups.values()].map(g=>`<div class="teacher-class-list-card"><h4>${esc(g.class_name||'Class')} ${esc(g.stream||'')}</h4><div class="muted small">${esc(g.level_name||'')} · ${esc(g.year_label||'')} · ${esc(g.term_name||'All terms')}</div><p class="small"><b>Subjects:</b> ${[...g.subjects.values()].map(esc).join(', ')}</p><div class="actions"><button type="button" class="btn teacher-portal-class-list" data-class-id="${g.class_id}">VIEW CLASS LIST</button><button type="button" class="btn secondary teacher-portal-class-list-pdf" data-class-id="${g.class_id}" data-year-id="${g.academic_year_id}">DOWNLOAD PDF</button></div></div>`).join('');
}
function renderTeacherPortalClassList(classId){
 const box=$('teacherClassListDetail');if(!box)return;
 const c=(state.classes||[]).find(x=>String(x.id)===String(classId));
 const allowed=(state.teacherAssignments||[]).some(a=>String(a.class_id)===String(classId)&&a.subject_id);
 if(!c||!allowed){box.style.display='none';return;}
 const rows=(state.learners||[]).filter(x=>String(x.class_id)===String(classId)).sort((a,b)=>`${a.first_name||''} ${a.middle_name||''} ${a.last_name||''}`.localeCompare(`${b.first_name||''} ${b.middle_name||''} ${b.last_name||''}`,undefined,{sensitivity:'base',numeric:true}));
 box.style.display='block';
 box.innerHTML=`<div class="section-title"><h3>${esc(c.name||'Class')} ${esc(c.stream||'')} · MY CLASS LIST</h3><button type="button" class="btn secondary" id="closeTeacherClassList">Close</button></div><div class="teacher-class-list-detail table-wrap"><table class="class-register-table"><thead><tr><th>#</th><th>ADM. NO.</th><th>ASSES. NO.</th><th>Learner (A–Z)</th><th>Status</th></tr></thead><tbody>${rows.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.admission_no||'')}</td><td>${esc(x.assessment_no||'')}</td><td><b>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</b></td><td>${esc(x.status||'ACTIVE')}</td></tr>`).join('')||'<tr><td colspan="5">No learners are currently enrolled in this class.</td></tr>'}</tbody></table></div>`;
 $('closeTeacherClassList').onclick=()=>{box.style.display='none';box.innerHTML='';};
}
async function openTeacherAssignment(id){
 const a=(state.teacherAssignments||[]).find(x=>String(x.id)===String(id)); if(!a)return;
 $('markAssignment').value=a.id; $('markClass').value=a.class_id; $('markSubject').value=a.subject_id;
 $('teacherAssignmentsMobile').style.display='none'; $('teacherEntryPanel').style.display='block';
 $('teacherSelectedAssignment').textContent=`${a.subject_name||'Subject'} · ${a.class_name||'Class'} ${a.stream||''}`;
 $('teacherSelectedTeacher').textContent=`Teacher: ${[a.teacher_first_name,a.teacher_last_name].filter(Boolean).join(' ')||user.name||'Teacher'}`;
 const key=state.selectedMarkAssessmentKey||'';
 await loadBulkRoster(a,key);
}
function closeTeacherAssignment(){
 $('teacherEntryPanel').style.display='none'; $('teacherAssignmentsMobile').style.display='grid'; $('bulkMarkRows').innerHTML='<tr><td colspan="5">Choose one of your assigned subjects to enter marks.</td></tr>'; $('markContext').textContent='Choose an assigned subject to begin.';
}
async function setupTeacher(){
 // Give administrators a direct, visible route to teacher/class/subject assignment
 // without requiring them to hunt through the People or 24-module navigation.
 if($('openTeacherAssignmentAdmin'))$('openTeacherAssignmentAdmin').style.display=isAdmin?'inline-flex':'none';
 // Never leave the teacher controls permanently disabled if a background request fails.
 if($('markAssessment'))$('markAssessment').disabled=false;
 try{
 let a;
 if(isAdmin){ a=state.assignments||[]; }
 else { const loginUserId=user.user_id||user.id||user.userId; const teacher=state.teachers.find(x=>String(x.user_id)===String(loginUserId)); if(!teacher){$('teacherMsg').textContent='No teacher profile is linked to this login.';setTeacherStepState();return;} a=(state.assignments||[]).filter(x=>String(x.teacher_id)===String(teacher.id)); }
 state.teacherAssignments=Array.isArray(a)?a:(Array.isArray(a?.assignments)?a.assignments:[]);
 if(!isAdmin&&!isLeadership)await setupAnalytics();
 // Teacher Mark Entry is deliberately a focused entry workspace. Assignment cards
 // and class-register panels are not rendered here; they belong to the dedicated
 // Assignments / Class Lists modules. The teacher selects Assessment -> Class -> Subject
 // and only then sees the learner mark sheet.
 if($('teacherAssignmentsMobile')){$('teacherAssignmentsMobile').innerHTML='';$('teacherAssignmentsMobile').style.display='none';}
 if($('teacherClassLists')){$('teacherClassLists').innerHTML='';$('teacherClassLists').style.display='none';}
 if($('teacherClassListDetail')){$('teacherClassListDetail').innerHTML='';$('teacherClassListDetail').style.display='none';}
 state.markAssessments=[];
 state.selectedMarkAssessmentKey='';
 opts($('markYear'),state.years,x=>x.year_label,'Select year…');
 if(state.years[0]){
   $('markYear').value=state.years[0].id;
   await terms($('markYear').value,$('markTerm'));
   $('markAcademicContext').textContent=`${$('markYear').selectedOptions[0]?.textContent||''} · ${$('markTerm').selectedOptions[0]?.textContent||''}`;
   await loadTeacherAssessmentChoices();
 }else{
   loadTeacherClassChoices();
 }
 }catch(e){
   console.error('Teacher mark-entry setup failed:',e);
   $('teacherMsg').textContent=`Mark Entry assessment loading failed: ${e.message||'Unknown error'}.`;
   // Keep the old sequential workflow usable even if the assessment request has
   // a transient error: class choices come directly from existing assignments.
   try{ await loadTeacherClassChoices(); }catch(x){ console.error('Teacher class fallback failed:',x); }
   setTeacherStepState();
 }
}
function setTeacherStepState(){
 const assessmentChosen=!!$('markAssessment')?.value;
 const classChosen=!!$('markClass')?.value;
 // Assessment must always remain tappable on phones. Class/Subject unlock in sequence.
 if($('markAssessment'))$('markAssessment').disabled=false;
 if($('markClass'))$('markClass').disabled=!assessmentChosen;
 if($('markSubject'))$('markSubject').disabled=!assessmentChosen||!classChosen;
 $('markAssessment')?.removeAttribute('aria-disabled');
}
async function loadTeacherClassChoices(){
 const y=$('markYear')?.value,t=$('markTerm')?.value;
 if(!y||!t)return;
 const previousClass=String($('markClass')?.value||'');
 const aa=(state.teacherAssignments||[]).filter(a=>
   String(a.academic_year_id)===String(y) &&
   (String(a.term_id)===String(t)||!a.term_id) &&
   a.class_id && a.subject_id
 );
 const classes=[...new Map(aa.filter(a=>a&&a.class_id).map(a=>[String(a.class_id),a])).values()].map(a=>({...a,id:a.class_id}));
 opts($('markClass'),classes,x=>`${x.class_name} ${x.stream||''}`.trim(),'Select class…');
 const restoredClass=previousClass&&classes.some(x=>String(x.id)===previousClass);
 if(restoredClass){
   // FIX: restoring the class value alone does not fire a 'change' event, so the
   // subject list (and roster) must be reloaded explicitly or the flow silently stalls.
   $('markClass').value=previousClass;
   setTeacherStepState();
   await loadTeacherSubjects();
   return;
 }
 opts($('markSubject'),[] ,x=>x.subject_name,'Select subject…');
 $('markAssignment').value='';
 $('bulkMarkRows').innerHTML='<tr><td colspan="5">Choose your class and subject to load learners.</td></tr>';
 $('markContext').textContent=state.selectedMarkAssessmentKey
   ? `${markAssessmentLabel((state.markAssessments||[]).find(x=>markAssessmentKey(x)===state.selectedMarkAssessmentKey)||{})} selected · now choose your class and subject.`
   : 'Choose an assessment to begin.';
 setTeacherStepState();
 if(classes.length===1){
   $('markClass').value=classes[0].class_id;
   await loadTeacherSubjects();
 }
}
async function loadTeacherSubjects(){
 const y=$('markYear').value,t=$('markTerm').value,c=$('markClass').value;
 if(!y||!t||!c)return;
 const previousSubject=String($('markSubject')?.value||'');
 const aa=(state.teacherAssignments||[]).filter(a=>
   String(a.academic_year_id)===String(y) &&
   (String(a.term_id)===String(t)||!a.term_id) &&
   String(a.class_id)===String(c) && a.subject_id
 );
 const unique=[...new Map(aa.filter(a=>a&&a.subject_id).map(a=>[String(a.subject_id),a])).values()].map(a=>({...a,id:a.subject_id}));
 opts($('markSubject'),unique,x=>x.subject_name,'Select subject…');
 const restoredSubject=previousSubject&&unique.some(x=>String(x.id)===previousSubject);
 if(restoredSubject){
   // FIX: same as above — restoring the value programmatically must be followed
   // by explicitly reloading the roster, since no 'change' event fires.
   $('markSubject').value=previousSubject;
   setTeacherStepState();
   await selectTeacherAssignment();
   return;
 }
 $('markAssignment').value='';
 setTeacherStepState();
 if(unique.length===1){
   $('markSubject').value=unique[0].subject_id;
   await selectTeacherAssignment();
 }
}
async function selectTeacherAssignment(){
 const y=$('markYear').value,t=$('markTerm').value,c=$('markClass').value,su=$('markSubject').value;
 // Resolve the teacher assignment from the selected year/term/class/subject first.
// Do not reject it because the assessment dropdown contains a legacy/global UUID.
// loadBulkRoster resolves the selected assessment to the exact class + subject.
const a=(state.teacherAssignments||[]).find(x=>
   String(x.academic_year_id)===String(y) &&
   (String(x.term_id)===String(t)||!x.term_id) &&
   String(x.class_id)===String(c) &&
   String(x.subject_id)===String(su)
 );
 if(!a)return;
 $('markAssignment').value=a.id;
 setTeacherStepState();
 await loadBulkRoster(a,state.selectedMarkAssessmentKey);
}
async function loadBulkRoster(assignment,preferredAssessmentKey=''){
  const sid=state.schoolId;
  try{
    const termId=$('markTerm')?.value||'';
    const r=await api(`/api/assessments/${sid}/assignment/${assignment.id}/roster${termId?'?term_id='+encodeURIComponent(termId):''}`);
    state.bulkRoster=r;

    // FIX: Loading the class/subject roster must NOT replace the assessment
    // selected in the main Year/Term/Assessment controls.
    const wantedKey=preferredAssessmentKey||state.selectedMarkAssessmentKey||'';
    let rosterAssessments=Array.isArray(r.assessments)?[...r.assessments]:[];
    const selectedId=String($('markAssessment')?.value||'');
    const selectedGlobal=(state.markAssessments||[]).find(x=>String(x.id)===selectedId);
    const matchesScope=(x)=>x && (!x.class_id || String(x.class_id)===String(assignment.class_id)) && (!x.subject_id || String(x.subject_id)===String(assignment.subject_id));
    const isExactScope=(x)=>x && String(x.class_id||'')===String(assignment.class_id) && String(x.subject_id||'')===String(assignment.subject_id);

    // IMPORTANT FOR EXISTING SCHOOLS: older databases may contain a generic
    // Opener/Mid Term/End Term row (class_id/subject_id NULL) alongside the
    // newer exact class+subject row. The generic row must NEVER win merely
    // because its UUID was selected first. Resolve the teacher's selection to
    // the exact class+subject assessment returned by the roster.
    const scopedByKey=wantedKey ? rosterAssessments.filter(x=>markAssessmentKey(x)===wantedKey && matchesScope(x)) : [];
    const exactByKey=scopedByKey.find(isExactScope);
    const exactSelected=selectedId ? rosterAssessments.find(x=>String(x.id)===selectedId && isExactScope(x)) : null;
    const selectedScoped=selectedId ? rosterAssessments.find(x=>String(x.id)===selectedId && matchesScope(x)) : null;
    const selectedIsGeneric=selectedGlobal && matchesScope(selectedGlobal) && !isExactScope(selectedGlobal);
    // Keep the roster intact. If a legacy/global assessment UUID was selected,
    // prefer the exact class+subject assessment by the same assessment type/key.
    // This prevents an existing school's assessment from disappearing from the UI.
    r.assessments=rosterAssessments;
    // Canonicalize the roster to one selectable assessment per standard type.
    // Existing databases can contain generic and subject-specific rows for the
    // same Opener/Mid Term/End Term. Keep the exact class+subject row when one exists.
    const canonical=[]; const canonicalKeys=new Set();
    for(const x of rosterAssessments){
      const key=markAssessmentKey(x);
      if(canonicalKeys.has(key))continue;
      const sameKey=rosterAssessments.filter(v=>markAssessmentKey(v)===key && matchesScope(v));
      const preferred=sameKey.find(isExactScope)||sameKey.find(v=>String(v.id)===String(selectedId))||sameKey[0]||x;
      canonical.push(preferred); canonicalKeys.add(key);
    }
    r.assessments=canonical;
    const matching=exactSelected || exactByKey || (selectedScoped && !selectedIsGeneric ? selectedScoped : null) || (wantedKey ? canonical.find(x=>markAssessmentKey(x)===wantedKey && matchesScope(x)) : null);
    const assessmentSelect=$('markAssessment');
    if(assessmentSelect){
      const keepId=matching?String(matching.id):String(selectedId||'');
      opts(assessmentSelect,canonical,x=>markAssessmentLabel(x),'Select assessment…');
      if(keepId && [...assessmentSelect.options].some(o=>String(o.value)===keepId))assessmentSelect.value=keepId;
    }
    if(matching){state.selectedMarkAssessmentKey=markAssessmentKey(matching);} 
else if(!selectedId && !wantedKey){
      const scoped=rosterAssessments.filter(matchesScope);
      const firstOpen=(scoped.length?scoped:rosterAssessments).find(x=>String(x.status||'OPEN').toUpperCase()==='OPEN');
      const fallback=firstOpen||(scoped.length?scoped[0]:rosterAssessments[0]);
      if(fallback){$('markAssessment').value=String(fallback.id);state.selectedMarkAssessmentKey=markAssessmentKey(fallback);}
    }

    renderBulkMarks();
  }catch(e){
    $('bulkMarkRows').innerHTML=`<tr><td colspan="5">${esc(e.message)}</td></tr>`;
  }
}
function updateMarkProgress(){
 const inputs=[...document.querySelectorAll('#bulkMarkRows .bulk-mark-input')];
 const entered=inputs.filter(x=>String(x.value).trim()!=='').length;
 const total=inputs.length;
 const pct=total?Math.round((entered/total)*100):0;
 const label=$('markProgress');if(label)label.textContent=`${entered} / ${total} entered`;
 const bar=$('markProgressBar');if(bar)bar.style.width=`${pct}%`;
}
function currentMarkAssessment(){
 const id=String($('markAssessment')?.value||'');
 return state.bulkRoster?.assessments?.find(a=>String(a.id)===id);
}
function renderMarkDeadline(){
 const a=currentMarkAssessment(),el=$('markDeadline'),inputs=document.querySelectorAll('.bulk-mark-input');
 if(!a){if(el)el.textContent='Not set';return;}
 const deadlinePassed=!!(a.deadline_at&&new Date(a.deadline_at)<=new Date());
 const statusClosed=String(a.status||'OPEN').toUpperCase()!=='OPEN';
 const locked=deadlinePassed||statusClosed;
 const reason=deadlinePassed?'Deadline has passed. Ask the administrator to extend/reopen it.':statusClosed?'Assessment is closed. Ask the administrator to reopen it.':'';
 if(el)el.innerHTML=(a.deadline_at?`${esc(new Date(a.deadline_at).toLocaleString())} · `:'No deadline set · ')+`<span class="${locked?'deadline-locked':'deadline-open'}">${locked?(deadlinePassed?'LOCKED BY DEADLINE':'CLOSED'):'OPEN'}</span>`;
 inputs.forEach(x=>x.disabled=locked);
 const ss=$('markSubmissionStatus');if(ss)ss.textContent=locked?reason:'Manual save mode';
 const save=$('saveAllMarks');if(save)save.disabled=locked;
}
function renderBulkMarks(){
 const r=state.bulkRoster;if(!r)return;
 const aid=String($('markAssessment').value||'');
 const rows=r.learners;
 const existing=new Map();
 rows.forEach(l=>{
   const e=(Array.isArray(l.marks)?l.marks:[]).find(m=>String(m.assessment_id)===aid);
   if(e)existing.set(String(l.learner_id),e);
 });
 $('bulkMarkRows').innerHTML=rows.map((l,i)=>{
   const e=existing.get(String(l.learner_id)),v=e&&e.mark!=null?Number(e.mark).toString():'';
   const max=r.assessments.find(a=>String(a.id)===aid)?.max_mark||100;
   const nm=[l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ');
   return `<tr data-learner-id="${l.learner_id}"><td>${i+1}</td><td><div class="learner-cell">${l.passport_photo_url?`<img class="passport-mini" src="${l.passport_photo_url}" alt="">`:`<span class="avatar">${(l.first_name||'?')[0]}${(l.last_name||'?')[0]}</span>`}<b>${esc(nm)}</b></div></td><td>${l.admission_no||'—'}</td><td><input class="bulk-mark-input" inputmode="decimal" type="number" step="0.01" min="0" max="${max}" value="${v}" aria-label="Enter mark for ${esc(nm)}" placeholder="Enter mark" autocomplete="off"></td><td class="save-status">${e?'Saved':'—'}</td></tr>`;
 }).join('')||'<tr><td colspan="5">No learners are enrolled in this class for the selected academic year.</td></tr>';
 updateMarkProgress();renderMarkDeadline();
}
let autoSaveTimers=new WeakMap();
let autoSaving=false;
function queueAutoSave(tr){
  if(!tr)return;
  const input=tr.querySelector('.bulk-mark-input');
  if(!input)return;
  const old=autoSaveTimers.get(tr); if(old)clearTimeout(old);
  const timer=setTimeout(async()=>{
    if(!input.value.trim())return;
    const st=tr.querySelector('.save-status'); if(st)st.textContent='Auto-saving…';
    autoSaving=true;
    const ok=await saveBulkMarks(tr,true);
    autoSaving=false;
    if(ok && st)st.textContent='Saved automatically';
    else if(st)st.textContent='Auto-save failed · use Save all marks';
  },900);
  autoSaveTimers.set(tr,timer);
}

async function saveBulkMarks(onlyRow=null,silent=false){
 const r=state.bulkRoster;
 if(!r || !r.assignment){
   $('teacherMsg').textContent='Please select the class and subject again. The teacher assignment could not be loaded.';
   return false;
 }
 const assignmentId=r.assignment.assignment_id||r.assignment.id;
 const aid=$('markAssessment').value;
 if(!aid)return alert('Select an assessment first.');
 if(!assignmentId){
   $('teacherMsg').textContent='The selected class/subject has no valid teacher assignment.';
   return false;
 }
 const selected=onlyRow?[onlyRow]:[...document.querySelectorAll('#bulkMarkRows tr[data-learner-id]')];
 const rows=selected.map(tr=>({learner_id:tr.dataset.learnerId,mark:tr.querySelector('.bulk-mark-input')?.value??''}));
 if(!rows.length){
   $('teacherMsg').textContent='No learner marks are available to save.';
   return false;
 }
 try{
   const out=await api(`/api/assessments/${sid}/marks/save`,{
     method:'POST',
     body:{assignment_id:assignmentId,assessment_id:aid,rows}
   });
   selected.forEach(tr=>{const st=tr.querySelector('.save-status');if(st)st.textContent='Saved';});
   updateMarkProgress();
   const savedNow=Number(out.saved||0),totalSaved=Number(out.total_saved||0);
   const details=$('markSaveDetails');
   const savedLearners=Array.isArray(out.saved_learners)?out.saved_learners:[];
   $('teacherMsg').textContent=`Marks saved successfully: ${savedNow} learner${savedNow===1?'':'s'} in ${r.assignment.subject_name||'the selected subject'} · ${r.assignment.class_name||'the selected class'} · ${totalSaved} non-blank mark${totalSaved===1?'':'s'} now recorded.`;
   // The learner names and marks are already visible in the mark sheet. Do not
   // repeat the same learner list above the table; keep only the compact save
   // confirmation.
   if(details)details.textContent='';
   // Cache cleanup must never turn a successful database save into a false
   // auto-save failure. It is only a performance cleanup step.
   try{clearProtectedPdfCache();}catch{}
   return true;
 }catch(e){if(!silent)$('teacherMsg').textContent=e.message;return false;}
}
async function submitTeacherMarks(){
 const r=state.bulkRoster,a=currentMarkAssessment();
 if(!r||!a)return alert('Select an assessment, class and subject first.');
 if(a.deadline_at&&new Date(a.deadline_at)<=new Date())return alert('The deadline has passed. Mark entry is locked.');
 if(!confirm('Submit this assessment as complete? You can still edit and save corrections until the administrator deadline.'))return;
 const saved=await saveBulkMarks();
 if(!saved)return;
 try{
   const out=await api(`/api/assessments/${sid}/${r.assignment.academic_year_id}/${r.assignment.term_id}/${a.id}/submit`,{method:'POST',body:{}});
   $('teacherMsg').textContent=out.message;
   await loadBulkRoster((state.teacherAssignments||[]).find(x=>String(x.id)===String(r.assignment.assignment_id)),markAssessmentKey(a));
 }catch(e){$('teacherMsg').textContent=e.message;}
}
$('markYear')?.addEventListener('change',async()=>{
 state.selectedMarkAssessmentKey='';
 await terms($('markYear').value,$('markTerm'));
 $('markAcademicContext').textContent=`${$('markYear').selectedOptions[0]?.textContent||''} · ${$('markTerm').selectedOptions[0]?.textContent||''}`;
 await loadTeacherAssessmentChoices();
});
$('markTerm')?.addEventListener('change',async()=>{
 state.selectedMarkAssessmentKey='';
 $('markAcademicContext').textContent=`${$('markYear').selectedOptions[0]?.textContent||''} · ${$('markTerm').selectedOptions[0]?.textContent||''}`;
 await loadTeacherAssessmentChoices();
});
$('markAssessment')?.addEventListener('change',async()=>{
 const value=String($('markAssessment').value||'');
 const global=(state.markAssessments||[]).find(x=>String(x.id)===value);
 const roster=(state.bulkRoster?.assessments||[]).find(x=>String(x.id)===value);
 state.selectedMarkAssessmentKey=markAssessmentKey(global||roster||{});
 const currentAssignmentId=String($('markAssignment')?.value||'');
 const currentAssignment=(state.teacherAssignments||[]).find(x=>String(x.id)===currentAssignmentId);
 if(currentAssignment){
   await loadBulkRoster(currentAssignment,state.selectedMarkAssessmentKey);
 }else{
   await loadTeacherClassChoices();
   const c=$('markClass')?.value,s=$('markSubject')?.value;
   if(c&&s)await selectTeacherAssignment();
 }
});
$('markClass')?.addEventListener('change',loadTeacherSubjects);
$('markSubject')?.addEventListener('change',selectTeacherAssignment);
$('teacherAssignmentsMobile')?.addEventListener('click',e=>{const b=e.target.closest('[data-assignment-id]');if(b)openTeacherAssignment(b.dataset.assignmentId);});
$('teacherClassLists')?.addEventListener('click',e=>{const b=e.target.closest('button[data-class-id]');if(!b)return;if(b.classList.contains('teacher-portal-class-list-pdf')){const yearId=b.dataset.yearId;if(!yearId)return alert('The academic year for this class register is unavailable.');const query=new URLSearchParams({academic_year_id:yearId});openProtectedPdf(`/api/people/${sid}/classes/${b.dataset.classId}/pdf?${query}`).catch(x=>alert(x.message));}else renderTeacherPortalClassList(b.dataset.classId);});
$('teacherBackAssignments')?.addEventListener('click',closeTeacherAssignment);
$('saveAllMarks')?.addEventListener('click',()=>saveBulkMarks());
$('markPdf')?.addEventListener('click',async()=>{
 const a=$('markAssignment').value,ass=$('markAssessment').value;
 if(!a||!ass)return alert('Select assessment, class and subject first.');
 // Open synchronously from the click event so the browser does not block the PDF popup.
 const popup=window.open('about:blank','_blank');
 if(!popup)return alert('Your browser blocked the PDF window. Please allow pop-ups for ZELIMU CBC and try again.');
 const b=$('markPdf');setBusy(b,true,'Saving marks and preparing PDF…');
 try{
   const saved=await saveBulkMarks();
   if(saved===false){try{popup.close();}catch{}return;}
   $('teacherMsg').textContent+=' Preparing the saved mark-sheet PDF…';
   await openProtectedPdf(`/api/assessments/${sid}/assignment/${a}/marks-pdf?assessment_id=${encodeURIComponent(ass)}`,popup);
   $('teacherMsg').textContent+=' PDF opened successfully. You can print or save it.';
 }catch(x){try{popup.close();}catch{}alert(x.message);$('teacherMsg').textContent=`Marks were saved, but the PDF could not be opened: ${x.message}`;}
 finally{setBusy(b,false);}
});
$('bulkMarkRows')?.addEventListener('input',e=>{
 updateMarkProgress();
 if(e.target.classList.contains('bulk-mark-input')){
   const tr=e.target.closest('tr');
   const st=tr?.querySelector('.save-status');if(st)st.textContent='Unsaved · auto-save pending';
   queueAutoSave(tr);
 }
});
$('bulkMarkRows')?.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.classList.contains('bulk-mark-input')){
   e.preventDefault();
   const tr=e.target.closest('tr[data-learner-id]');
   const next=tr?.nextElementSibling?.querySelector('.bulk-mark-input');
   if(next){next.focus();next.select();}
 }
});
safeOn('myClassTeacherList','click',e=>{const b=e.target.closest('button[data-class-id]');if(!b)return;const year=b.dataset.yearId,term=b.dataset.termId,cls=b.dataset.classId;if(b.classList.contains('class-report-quick')){if(!term)return alert('This assignment has no term selected.');openProtectedPdf(`/api/reports/${sid}/class/${cls}/${year}/${term}/pdf`).catch(x=>alert(x.message));}else{if(!term)return alert('This assignment has no term selected.');openProtectedPdf(`/api/merit/${sid}/pdf?academic_year_id=${year}&term_id=${term}&class_id=${cls}`).catch(x=>alert(x.message));}});$('identityForm').addEventListener('submit',async e=>{e.preventDefault();try{const out=await api(`/api/settings/${sid}/identity`,{method:'PUT',body:Object.fromEntries(new FormData(e.target))});const name=out.school_name||e.target.school_name.value; $('schoolTitle').textContent=`${name} · ${state.template_code||$('template').textContent||''}`; $('portalHeading').textContent=name; alert('School identity saved.');}catch(x){alert(x.message)}});$('identityForm').primary_color.addEventListener('input',()=>applySchoolTheme({primary_color:$('identityForm').primary_color.value,secondary_color:$('identityForm').secondary_color.value}));$('identityForm').secondary_color.addEventListener('input',()=>applySchoolTheme({primary_color:$('identityForm').primary_color.value,secondary_color:$('identityForm').secondary_color.value}));$('logoForm').addEventListener('submit',async e=>{e.preventDefault();try{await api(`/api/settings/${sid}/logo`,{method:'POST',body:new FormData(e.target)});e.target.reset();await load();}catch(x){alert(x.message)}});
$('stampForm').addEventListener('submit',async e=>{e.preventDefault();try{await api(`/api/documents/${sid}/stamp`,{method:'POST',body:new FormData(e.target)});alert('School stamp uploaded and date-effective.');e.target.reset();}catch(x){alert(x.message)}});
$('announcementForm').addEventListener('submit',async e=>{e.preventDefault();try{await api(`/api/documents/${sid}/announcements`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});alert('School announcement published.');e.target.reset();}catch(x){alert(x.message)}});
let parentCache=[],guardianRoster=[];
$('parents').innerHTML=`<div class="section-title"><div><h2>Parents &amp; Guardians</h2><p class="muted small">Choose an academic year and class first. Link, update or unlink a guardian for one learner without affecting other family links.</p></div><span class="pill">Class-first · consent-aware</span></div>
<div class="card-subsection"><div class="grid"><label>Academic year<select id="guardianYear"></select></label><label>Class / stream<select id="guardianClass"></select></label><label>Find learner<input id="guardianSearch" type="search" placeholder="Name or admission number"></label><label>Filter learners<select id="guardianFilter"><option value="">All learners</option><option value="no_guardian">No linked guardian</option><option value="no_phone">No guardian phone</option><option value="no_consent">No communication consent</option></select></label></div><button id="guardianRefresh" class="btn secondary" type="button">Load class roster</button></div>
<div class="guardian-workspace grid"><div><form id="parentForm" class="card-subsection"><h3 id="parentFormTitle">Add parent / guardian</h3><div class="grid"><label>First name<input name="first_name" required></label><label>Last name<input name="last_name" required></label><label>Relationship<input name="relationship" placeholder="Mother / Father / Guardian"></label><label>Primary phone<input name="phone" type="tel" inputmode="tel"></label><label>Alternate phone<input name="alt_phone" type="tel" inputmode="tel"></label><label>Email<input name="email" type="email"></label><label>Preferred language<input name="preferred_language" placeholder="e.g. English / Kiswahili"></label><label>Communication consent<input name="communication_consent" type="checkbox"></label><label>SMS enabled<input name="sms_enabled" type="checkbox"></label></div><p class="muted small">At least one phone number or email is required to match records and prevent duplicates. Consent and SMS start disabled unless explicitly selected.</p><button class="btn" type="submit" id="parentSubmit">Add guardian</button><button class="btn secondary" type="button" id="parentCancelEdit" style="display:none">Cancel edit</button></form>
<form id="parentLinkForm" class="card-subsection"><h3>Link existing guardian to selected learner</h3><label>Learner in selected class<select id="linkLearner" name="learner_id" required></select></label><label>Guardian<select id="linkParent" name="parent_guardian_id" required></select></label><label class="inline"><input name="is_primary" type="checkbox"> Set as primary guardian</label><button class="btn" type="submit">Link guardian</button></form>
<div class="card-subsection"><h3>School guardian directory</h3><div id="parentList"></div></div></div><div class="card-subsection"><h3>Selected class roster</h3><div id="guardianRoster" class="directory">Select an academic year and class to view learners.</div></div></div>`;
function resetParentForm(){const f=$('parentForm');delete f.dataset.parentId;f.reset();$('parentFormTitle').textContent='Add parent / guardian';$('parentSubmit').textContent='Add guardian';$('parentCancelEdit').style.display='none';}
function renderParentDirectory(){const box=$('parentList');if(!box)return;box.innerHTML=parentCache.map(x=>`<div class="item"><span><b>${esc(x.first_name)} ${esc(x.last_name)}</b><br><span class="muted small">${esc(x.relationship||'Guardian')} · ${esc(x.phone||'No phone')}${x.alt_phone?` · Alt: ${esc(x.alt_phone)}`:''} · ${Number(x.learner_count)||0} learner(s)${x.email?` · ${esc(x.email)}`:''} · consent ${x.communication_consent?'yes':'no'} · SMS ${x.sms_enabled?'on':'off'}</span></span><button type="button" class="btn mini secondary" data-parent-edit="${x.id}">EDIT</button></div>`).join('')||'No guardians registered yet.';}
function renderGuardianRoster(){const box=$('guardianRoster');if(!box)return;const q=String($('guardianSearch')?.value||'').trim().toLowerCase(),filter=$('guardianFilter')?.value||'';const rows=guardianRoster.filter(x=>{const name=[x.first_name,x.middle_name,x.last_name,x.admission_no].filter(Boolean).join(' ').toLowerCase();if(q&&!name.includes(q))return false;const active=(x.guardians||[]).filter(g=>g.is_active!==false),phones=active.some(g=>[g.phone,g.alt_phone].some(phone=>String(phone||'').trim())),consent=active.some(g=>g.communication_consent===true);if(filter==='no_guardian'&&active.length)return false;if(filter==='no_phone'&&phones)return false;if(filter==='no_consent'&&consent)return false;return true;});if(!rows.length){box.innerHTML='<div class="notice">No learners match this class and filter.</div>';return;}box.innerHTML=rows.map(x=>{const name=[x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '),gs=(x.guardians||[]).filter(g=>g.id);return `<article class="item guardian-learner" data-learner-id="${x.learner_id}"><div><b>${esc(name)}</b> · ${esc(x.admission_no||'No admission number')}<div class="muted small">${gs.length?gs.map(g=>`${esc(g.first_name)} ${esc(g.last_name)}${g.is_primary?' · Primary':''} · ${esc(g.phone||g.alt_phone||'No phone')} · consent ${g.communication_consent?'yes':'no'}${g.is_active===false?' · inactive':''} <button type="button" class="btn mini secondary" data-parent-edit="${g.id}">EDIT</button> <button type="button" class="btn mini danger" data-guardian-unlink="${g.id}" data-learner-id="${x.learner_id}">UNLINK</button>`).join('<br>'):'No guardian linked'}</div></div></article>`;}).join('');}
async function loadParents(){const p=await api(`/api/communications/${sid}/parents`);parentCache=p;renderParentDirectory();opts($('linkParent'),p.filter(x=>x.is_active!==false),x=>`${x.first_name} ${x.last_name} · ${x.phone||x.alt_phone||x.email||'No contact'}`,'Select guardian…');}
async function loadGuardianRoster(){const year=$('guardianYear')?.value,classId=$('guardianClass')?.value;if(!year||!classId){guardianRoster=[];$('guardianRoster').innerHTML='<div class="notice">Select an academic year and class to view learners.</div>';opts($('linkLearner'),[],'','Select class first…');return;}try{guardianRoster=await api(`/api/communications/${sid}/guardian-roster?academic_year_id=${encodeURIComponent(year)}&class_id=${encodeURIComponent(classId)}`);opts($('linkLearner'),guardianRoster,x=>`${x.first_name} ${x.middle_name||''} ${x.last_name} · ${x.admission_no||'No admission number'}`,'Select learner…');renderGuardianRoster();}catch(e){guardianRoster=[];$('guardianRoster').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}}
function startGuardianEdit(id){const x=parentCache.find(v=>String(v.id)===String(id));if(!x)return;const f=$('parentForm');f.dataset.parentId=x.id;for(const field of ['first_name','last_name','relationship','phone','alt_phone','email','preferred_language'])f.elements[field].value=x[field]||'';f.elements.communication_consent.checked=!!x.communication_consent;f.elements.sms_enabled.checked=!!x.sms_enabled;$('parentFormTitle').textContent='Edit parent / guardian';$('parentSubmit').textContent='Save changes';$('parentCancelEdit').style.display='inline-block';f.scrollIntoView({behavior:'smooth',block:'center'});}
$('parentCancelEdit').addEventListener('click',resetParentForm);
$('parentForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,id=f.dataset.parentId,body=Object.fromEntries(new FormData(f));body.communication_consent=f.elements.communication_consent.checked;body.sms_enabled=f.elements.sms_enabled.checked;try{let guardian=await api(`/api/communications/${sid}/parents${id?'/'+encodeURIComponent(id):''}`,{method:id?'PATCH':'POST',body});if(!id&&$('linkLearner').value){await api(`/api/communications/${sid}/link`,{method:'POST',body:{learner_id:$('linkLearner').value,parent_guardian_id:guardian.id,is_primary:guardianRoster.find(x=>String(x.learner_id)===$('linkLearner').value)?.guardian_count===0}});alert(guardian.duplicate?'Existing guardian found and linked to this learner.':'Guardian created and linked to this learner.');}else alert(id?'Parent/guardian updated.':guardian.duplicate?'Existing guardian found; no duplicate was created.':'Guardian saved.');resetParentForm();await Promise.all([loadParents(),loadGuardianRoster(),loadParentControls()]);}catch(x){alert(x.message)}});
$('parentList').addEventListener('click',e=>{const edit=e.target.closest('[data-parent-edit]');if(edit)startGuardianEdit(edit.dataset.parentEdit);});
$('guardianRoster').addEventListener('click',async e=>{const edit=e.target.closest('[data-parent-edit]');if(edit){startGuardianEdit(edit.dataset.parentEdit);return;}const unlink=e.target.closest('[data-guardian-unlink]');if(!unlink)return;const learner=guardianRoster.find(x=>String(x.learner_id)===unlink.dataset.learnerId);if(!confirm(`Unlink this guardian from ${learner?.first_name||'this learner'}? The guardian record and links to other learners will remain unchanged.`))return;try{await api(`/api/communications/${sid}/learner/${encodeURIComponent(unlink.dataset.learnerId)}/parents/${encodeURIComponent(unlink.dataset.guardianUnlink)}`,{method:'DELETE'});await Promise.all([loadGuardianRoster(),loadParents()]);}catch(err){alert(err.message);}});
$('parentLinkForm').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;try{await api(`/api/communications/${sid}/link`,{method:'POST',body:{learner_id:$('linkLearner').value,parent_guardian_id:$('linkParent').value,is_primary:form.elements.is_primary.checked}});form.reset();await Promise.all([loadGuardianRoster(),loadParents()]);}catch(x){alert(x.message)}});
$('guardianYear').addEventListener('change',()=>{opts($('guardianClass'),roleAllowedClasses(state.classes||[]),x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`,'Select class…');loadGuardianRoster();});
$('guardianClass').addEventListener('change',loadGuardianRoster);$('guardianSearch').addEventListener('input',renderGuardianRoster);$('guardianFilter').addEventListener('change',renderGuardianRoster);$('guardianRefresh').addEventListener('click',loadGuardianRoster);
loadParents().catch(e=>{$('parentList').textContent=e.message;});loadParentControls().catch(e=>{$('guardianRoster').textContent=e.message;});

$('userControlList')?.addEventListener('click',async e=>{
 const b=e.target.closest('button'); if(!b)return; const id=b.dataset.id;
 try{
  if(b.classList.contains('uc-save')){
   const role=document.querySelector(`.uc-role[data-id="${id}"]`).value;
   const active=document.querySelector(`.uc-active[data-id="${id}"]`).checked;
   const mark=document.querySelector(`.uc-mark[data-id="${id}"]`).checked;
   await api(`/api/people/${sid}/user-roles/${id}`,{method:'PATCH',body:{role,is_active:active,mark_entry_enabled:mark}});
   alert('User control updated. If the role changed, ask that user to sign out and sign in again.');
   await loadUserControl();
  }else if(b.classList.contains('uc-reset')){
   const pw=prompt('Enter a new password (minimum 10 characters), or leave blank to generate a temporary password:');
   if(pw===null)return;
   const r=await api(`/api/people/${sid}/user-roles/${id}/reset-password`,{method:'POST',body:{new_password:pw}});
   alert(`Password reset for ${r.email}.\n\nTemporary password: ${r.temporary_password}\n\nGive it to the user securely.`);
  }else if(b.classList.contains('uc-remove')){
   if(!confirm('Remove this school role? The account and teacher data will remain.'))return;
   await api(`/api/people/${sid}/user-roles/${id}`,{method:'DELETE'});
   await loadUserControl();
  }
 }catch(x){alert(x.message);}
});
async function setupAnalytics(){try{const year=$('anYear'),previousYear=year?.value;opts(year,state.years,x=>x.year_label);if(year)year.value=state.years.some(x=>String(x.id)===String(previousYear))?previousYear:(state.years[0]?.id||'');if(state.years[0]){await Promise.all(['mcTerm','pubTerm'].map(id=>terms(state.years[0].id,$(id))));await loadControlAssessments();}loadPublishAssessments();loadClassOverview();await loadPublicationHistory();}catch(e){console.error('Mark control centre could not be initialized:',e);const msg=$('publishMsg');if(msg){msg.style.display='block';msg.textContent=`Unable to initialize publishing controls: ${e.message}`;}}}
async function loadControlAssessments(refreshTerm=true){const y=$('mcYear').value;if(!y)return;const previousTerm=$('mcTerm').value;if(refreshTerm)await terms(y,$('mcTerm'));if(previousTerm&&[...$('mcTerm').options].some(o=>o.value===previousTerm))$('mcTerm').value=previousTerm;if(!$('mcTerm').value)return;const classId=String($('mcClass')?.value||'');const qs=classId?`?class_id=${encodeURIComponent(classId)}`:'';const all=await api(`/api/assessments/${sid}/${y}/${$('mcTerm').value}${qs}`);const a=Array.isArray(all)?all:[];const filtered=a.filter(x=>!classId||!x.class_id||String(x.class_id)===classId),groups=new Map();filtered.forEach(x=>{const key=configuredAssessmentIdentity(x);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);});const choices=[...groups.values()].map(rows=>rows.find(x=>classId&&String(x.class_id)===classId)||rows[0]);const previousAssessment=$('mcAssessment').value,previous=filtered.find(x=>String(x.id)===String(previousAssessment));opts($('mcAssessment'),choices,x=>`${configuredAssessmentLabel(x)} · ${x.assessment_type}`,'Select assessment…');const chosen=previous?choices.find(x=>configuredAssessmentIdentity(x)===configuredAssessmentIdentity(previous)):null;if(chosen)$('mcAssessment').value=chosen.id;else if(choices[0])$('mcAssessment').value=choices[0].id;const selected=choices.find(x=>String(x.id)===$('mcAssessment').value);if(selected)$('mcDeadline').value=selected.deadline_at?new Date(selected.deadline_at).toISOString().slice(0,16):'';else $('mcDeadline').value='';}
let classOverviewSelection=new Set();
let publicationClasses=[];
let selectedPublicationClass=null;
let selectedPublicationDetailId=null;
let selectedPublicationDetailClass=null;
let publishAssessmentGroups=new Map();
function publicationAssessmentType(assessment){
 const normalize=value=>String(value||'').trim().toUpperCase().replace(/[-\s]+/g,'_');
 const type=normalize(assessment.assessment_type);
 const known={OPENER:'OPENER',OPENING:'OPENER',MID_TERM:'MID_TERM',MIDTERM:'MID_TERM',END_TERM:'END_TERM',ENDTERM:'END_TERM'};
 if(known[type])return known[type];
 if(/(^|_)OPENER(_|$)/.test(type))return'OPENER';
 if(/(^|_)MID_?TERM(_|$)/.test(type))return'MID_TERM';
 if(/(^|_)END_?TERM(_|$)/.test(type))return'END_TERM';
 if(type&&!['CUSTOM','ASSESSMENT','EXAM'].includes(type))return'';
 const name=normalize(assessment.name);
 if(/(^|_)OPENER($|_)/.test(name))return'OPENER';
 if(/(^|_)MID_?TERM($|_)/.test(name))return'MID_TERM';
 if(/(^|_)END_?TERM($|_)/.test(name))return'END_TERM';
 return'';
}
function classOverviewStatus(c){
 if(!c.learners_with_results)return'No marks yet';
 if(Number(c.results_staged)>0)return'Awaiting controlled release';
 if(c.results_published>=c.learners_with_results)return'Fully published';
 if(c.results_published>0)return'Partially published';
 return'Ready to publish';
}
function updatePublishSelectedState(){
 const btn=$('publishSelectedClasses');
 if(!btn)return;
 const n=classOverviewSelection.size;
 btn.disabled=!n;
 btn.textContent=n?('Review results ('+n+' class'+(n>1?'es':'')+')'):'Review results before staging';
}
let publicationReviewContext=null;
function ensurePublicationReview(){
 let box=$('publicationReview');
 if(box)return box;
 box=document.createElement('div');box.id='publicationReview';box.className='card-subsection';box.hidden=true;
 $('classOverview')?.parentElement?.appendChild(box);
 box.addEventListener('change',e=>{
  if(e.target.matches('[data-publication-select-all]')){
   box.querySelectorAll('.publication-learner-select:not(:disabled)').forEach(input=>{input.checked=e.target.checked;});
   updatePublicationStageButton();
  }
  if(e.target.matches('.publication-learner-select,.publication-allow-incomplete'))updatePublicationStageButton();
 });
 box.addEventListener('click',async e=>{
  const stage=e.target.closest('[data-publication-stage]');
  if(stage){await stageSelectedPublication();return;}
  const cancel=e.target.closest('[data-publication-cancel]');
  if(cancel){box.hidden=true;publicationReviewContext=null;}
 });
 return box;
}
function updatePublicationStageButton(){
 const box=$('publicationReview'),button=box?.querySelector('[data-publication-stage]');
 if(!button)return;
 const count=box.querySelectorAll('.publication-learner-select:checked').length;
 button.disabled=!count;button.textContent=count?`Stage ${count} selected learner${count===1?'':'s'}`:'Select learners to stage';
}
function renderPublicationReview(preview,context){
 const box=ensurePublicationReview(),rows=preview.learners||[];
 publicationReviewContext=context;
 const ready=rows.filter(learner=>learner.result?.ready&&!learner.previously_published);
 box.hidden=false;
 const summary=preview.summary||{};
 const learnerRows=rows.map(learner=>{
  const name=[learner.first_name,learner.middle_name,learner.last_name].filter(Boolean).join(' ');
  const result=learner.result||{},incomplete=result.incomplete_subjects||[];
  const available=!result.ready?'Result unavailable':learner.previously_published?'Already staged or released':incomplete.length?`Incomplete · ${incomplete.length} subject(s) missing`:'Ready';
  const guardianSummary=(learner.parents||[]).length?(learner.parents||[]).map(parent=>`${esc(parent.name||'Guardian')} · ${parent.eligible?'consent and phone ready':parent.already_published?'already notified':'not eligible for SMS'}`).join('<br>'):'No guardian linked';
  const average=result.average==null?'—':Number(result.average).toFixed(2);
  const check=!!result.ready&&!learner.previously_published;
  return `<tr><td><input type="checkbox" class="publication-learner-select" value="${esc(learner.learner_id)}"${check?'':' disabled'}></td><td><b>${esc(name)}</b><br><span class="muted small">${esc(learner.admission_no||'No admission number')} · ${esc(learner.class_name||'')}</span></td><td>${esc(available)}${incomplete.length?`<br><span class="muted small">Missing: ${esc(incomplete.join(', '))}</span>`:''}${result.reason?`<br><span class="muted small">${esc(result.reason)}</span>`:''}</td><td>${esc(average)}${result.grade?` · ${esc(result.grade)}`:''}</td><td>${guardianSummary}</td></tr>`;
 }).join('');
 box.innerHTML=`<div class="section-title"><div><h3>Review results before staging</h3><p class="muted small">${esc(context.scopeLabel)} · ${rows.length} learner(s) · ${ready.length} ready · ${Number(summary.incomplete_results||0)} incomplete · ${Number(summary.results_unavailable||0)} unavailable. Nothing is released or sent at this step.</p></div><button type="button" class="btn secondary" data-publication-cancel>Close</button></div><div class="notice">Notification preview: “${esc(rows.find(x=>x.result?.ready)?.first_name||'Learner')} results are ready. Average ${esc(ready[0]?.result?.average==null?'—':Number(ready[0].result.average).toFixed(2))}${ready[0]?.result?.grade?`, grade ${esc(ready[0].result.grade)}`:''}. Log in to view the full report.” Recipients will be chosen individually after review and release.</div><div class="actions"><label><input type="checkbox" data-publication-select-all> Select all ready learners</label><button type="button" class="btn secondary" data-publication-cancel>Cancel review</button></div><div class="table-wrap"><table><thead><tr><th>Select</th><th>Learner</th><th>Result readiness</th><th>Average</th><th>Guardian contact / consent</th></tr></thead><tbody>${learnerRows||'<tr><td colspan="5">No learners are in this audience.</td></tr>'}</tbody></table></div>${context.assessmentId?'':'<div class="card-subsection"><label><input type="checkbox" class="publication-allow-incomplete"> Allow staging incomplete results only with a reason</label><label>Reason for incomplete-result override<textarea data-publication-override-reason maxlength="500" placeholder="Explain why this result must be staged despite missing subject results."></textarea></label></div>'}<div class="actions"><button type="button" class="btn primary" data-publication-stage disabled>Select learners to stage</button></div><div class="notice" data-publication-review-status role="status"></div>`;
 updatePublicationStageButton();box.scrollIntoView({behavior:'smooth',block:'center'});
}
async function stageSelectedPublication(){
 const box=$('publicationReview'),context=publicationReviewContext;
 if(!context||!box)return;
 const learnerIds=[...box.querySelectorAll('.publication-learner-select:checked')].map(input=>input.value);
 if(!learnerIds.length)return;
 const allowIncomplete=!!box.querySelector('.publication-allow-incomplete')?.checked;
 const overrideReason=String(box.querySelector('[data-publication-override-reason]')?.value||'').trim();
 const payload={academic_year_id:context.yearId,term_id:context.termId,class_ids:context.classIds,learner_ids:learnerIds,allow_incomplete:allowIncomplete,override_reason:overrideReason};
 if(context.assessmentId){payload.assessment_id=context.assessmentId;payload.assessment_ids=context.assessmentIds;}
 const button=box.querySelector('[data-publication-stage]'),status=box.querySelector('[data-publication-review-status]');
 setBusy(button,true,'Staging…');status.textContent='Saving immutable result snapshots as staged. No parent notifications will be sent.';
 try{
  const endpoint=context.assessmentId?'/publication-assessment':'/result-publications';
  const result=await api('/api/communications/'+encodeURIComponent(sid)+endpoint,{method:'POST',body:payload});
  status.textContent=`Staged ${result.published} learner result(s). No results have been released and no notifications have been sent.`;
  await loadPublicationHistory();await loadPublicationDetail(result.publication.id);await loadClassOverview();
 }catch(error){status.textContent=error.message;if(error.incomplete_learners?.length)status.textContent+=` Missing results: ${error.incomplete_learners.length} learner(s).`; }
 finally{setBusy(button,false);updatePublicationStageButton();}
}
async function loadPublishAssessments(){
 const sel=$('pubAssessment');if(!sel)return;
 const y=$('pubYear')?.value,t=$('pubTerm')?.value,keep=sel.value;
 publishAssessmentGroups=new Map();
 sel.innerHTML='<option value="">All assessments · full term report</option>';
 if(!y||!t)return;
 try{
  const rows=await api('/api/assessments/'+encodeURIComponent(sid)+'/'+encodeURIComponent(y)+'/'+encodeURIComponent(t));
  const grouped=new Map();
  for(const assessment of Array.isArray(rows)?rows:[]){
   const type=publicationAssessmentType(assessment);
   const rawType=String(assessment.assessment_type||'').trim().toUpperCase().replace(/[-\s]+/g,'_');
   const name=String(assessment.name||'').trim().toUpperCase().replace(/\s+/g,' ');
   const key=type||`${rawType}|${name}`;
   if(!grouped.has(key))grouped.set(key,[]);
   grouped.get(key).push(assessment);
  }
  const groups=[...grouped.values()];
  sel.innerHTML+=groups.map(items=>{
   const representative=items[0],ids=[...new Set(items.map(item=>String(item.id)))];
   const label=({OPENER:'Opener',MID_TERM:'Mid Term',END_TERM:'End Term'})[publicationAssessmentType(representative)]||configuredAssessmentLabel(representative);
   publishAssessmentGroups.set(String(representative.id),{ids,label});
   return '<option value="'+esc(representative.id)+'">'+esc(label)+'</option>';
  }).join('');
  if(keep&&[...sel.options].some(o=>o.value===keep))sel.value=keep;
 }catch(e){
  const msg=$('publishMsg');
  if(msg){msg.style.display='block';msg.textContent='Unable to load assessment choices: '+e.message;}
 }
}
async function loadClassOverview(){
 const yearId=$('pubYear')?.value,termId=$('pubTerm')?.value,holder=$('classOverview');
 if(!holder)return;
 classOverviewSelection.clear();updatePublishSelectedState();
 if(!yearId||!termId){holder.innerHTML='<div class="notice">Select an academic year and term to load classes.</div>';return;}
 holder.innerHTML='<div class="notice">Loading assessed classes…</div>';
 try{
  const assessmentId=$('pubAssessment')?.value||'';
  let url='/api/communications/'+encodeURIComponent(sid)+'/publication-class-overview?academic_year_id='+encodeURIComponent(yearId)+'&term_id='+encodeURIComponent(termId);
  if(assessmentId){
   const group=publishAssessmentGroups.get(assessmentId);
   url+='&assessment_id='+encodeURIComponent(assessmentId);
   if(group)url+='&assessment_ids='+encodeURIComponent(group.ids.join(','));
  }
  const r=await api(url);
  renderClassOverview(r.classes||[]);
 }catch(e){holder.innerHTML='<div class="notice" role="alert">Unable to load classes: '+esc(e.message)+'</div>';}
}
function renderClassOverview(classes){
 const holder=$('classOverview');
 if(!classes.length){holder.innerHTML='<div class="notice">No active classes found for this school.</div>';return;}
 const rows=classes.map(c=>{
  const status=classOverviewStatus(c),selectable=Number(c.learners_with_results)>0&&Number(c.results_published)+Number(c.results_staged)<Number(c.learners_with_results);
  return '<tr><td><input type="checkbox" class="class-select" data-class-id="'+esc(c.class_id)+'"'+(selectable?'':' disabled')+'></td><td><b>'+esc(c.class_name)+'</b> '+esc(c.stream||'')+'<br><span class="muted small">'+esc(c.level_name||'')+'</span></td><td>'+esc(c.learners||0)+'</td><td>'+esc(c.learners_with_results||0)+'</td><td>'+esc(c.results_published||0)+' released · '+esc(c.results_staged||0)+' staged</td><td>'+esc(c.eligible_parents||0)+'</td><td>'+esc(c.assessments_used||0)+'</td><td>'+esc(status)+'</td></tr>';
 }).join('');
 holder.innerHTML='<table><thead><tr><th></th><th>Class</th><th>Learners</th><th>With results</th><th>Results released / staged</th><th>Eligible parents</th><th>Assessments</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table>';
}
async function publishSelectedClasses(){
 const yearId=$('pubYear')?.value,termId=$('pubTerm')?.value,assessmentId=$('pubAssessment')?.value||'',classIds=[...classOverviewSelection],msg=$('publishMsg');
 if(!yearId||!termId||!classIds.length)return;
 const assessmentGroup=publishAssessmentGroups.get(assessmentId);
 const scopeLabel=assessmentGroup?.label||'full term report';
 const btn=$('publishSelectedClasses');btn.disabled=true;btn.textContent='Preparing review…';
 if(msg){msg.style.display='block';msg.textContent='Preparing the selected learner results for review. Nothing will be released or sent yet.';}
 try{
  const query=new URLSearchParams({academic_year_id:yearId,term_id:termId,class_ids:classIds.join(',')});
  if(assessmentId){query.set('assessment_id',assessmentId);query.set('assessment_ids',(assessmentGroup?.ids||[assessmentId]).join(','));}
  const preview=await api('/api/communications/'+encodeURIComponent(sid)+'/publication-preview?'+query);
  renderPublicationReview(preview,{yearId,termId,classIds,assessmentId,assessmentIds:assessmentGroup?.ids||[assessmentId],scopeLabel});
  if(msg)msg.textContent='Review selected learners and missing marks below. Results are not staged, released or sent yet.';
 }catch(e){if(msg){msg.style.display='block';msg.textContent=e.message;}}
 finally{updatePublishSelectedState();}
}
function renderPublicationSummary(s){const cards=[['Classes',s.classes],['Classes released',s.classes_published],['Classes staged',s.classes_staged],['Learners released',s.learners_published],['SMS sent',s.sms_sent],['SMS failed',s.sms_failed],['SMS pending',s.sms_queued]];$('publicationSummary').innerHTML=cards.map(([n,v])=>'<div class="item publication-stat"><span class="muted small">'+esc(n)+'</span><strong>'+esc(Number(v||0).toLocaleString())+'</strong></div>').join('');}
function renderSmsDeliveryStatus(delivery){const el=$('publicationDeliveryStatus');if(!el)return;if(delivery?.configured&&delivery.provider==='INFOBIP'&&delivery.trial_mode){el.textContent='Infobip trial ready: messages will go only to '+delivery.trial_recipient_count+' verified test number(s). Other guardians will be skipped.';el.className='notice';}else if(delivery?.configured){el.textContent='SMS provider ready: '+delivery.provider+'.';el.className='notice';}else if(delivery?.provider==='INFOBIP'){el.textContent=delivery.trial_mode?'Infobip trial is not ready. Set the HTTPS base URL, API key and verified trial recipient list on the server.':'Infobip is not fully configured. Check its HTTPS base URL and API key on the server.';el.className='notice';}else{el.textContent='SMS provider is not configured. Add provider settings on the server before sending.';el.className='notice';}}
function publicationStatusCount(item,status){return Number(item['sms_'+status.toLowerCase()]||0);}
function classMatchesPublicationStatus(item,status){return !status||publicationStatusCount(item,status)>0;}
function renderPublicationClasses(){
 const holder=$('publicationHistory'),filter=$('publicationStatusFilter')?.value||'';
 if(!publicationClasses.length){holder.innerHTML='<div class="publication-empty-state"><div><span class="publication-empty-kicker">No classes found</span><h4>No active classes are available</h4><p>Check that learners are enrolled in active classes, then refresh this view.</p></div></div>';return;}
 const classes=publicationClasses.filter(c=>!filter?true:(c.publications||[]).some(p=>classMatchesPublicationStatus(p,filter)));
 if(!classes.length){holder.innerHTML='<div class="notice">No classes have publications matching this SMS status. Choose “All statuses” to see every class.</div>';return;}
 const hasPublications=publicationClasses.some(c=>Number(c.publication_count)>0);
 const emptyState=!filter&&!hasPublications?'<div class="publication-empty-state"><div class="publication-empty-icon" aria-hidden="true">i</div><div class="publication-empty-copy"><span class="publication-empty-kicker">No publication history yet</span><h4>No results have been published for this period</h4><p>There '+(publicationClasses.length===1?'is 1 class':'are '+publicationClasses.length+' classes')+' listed below. Results appear here after you publish them.</p></div><button type="button" class="btn primary publication-start-publishing">Review assessed classes</button></div>':'';
 holder.innerHTML=emptyState+classes.map(c=>{
  const pending=Number(c.sms_queued||0)+Number(c.sms_sending||0),published=Number(c.released_publications||0)>0,staged=Number(c.staged_publications||0)>0;
  const status=staged?'Awaiting release':!published?'Not published':(Number(c.sms_failed||0)||pending?'Partially sent':'Released');
  const statusClass=staged||!published?'is-unpublished':(Number(c.sms_failed||0)||pending?'is-partial':'is-published');
  return '<button type="button" class="publication-class-card" data-class-folder="'+esc(c.class_id)+'"><span class="publication-class-heading"><b>'+esc(c.class_name)+(c.stream?' · '+esc(c.stream):'')+'</b><span class="publication-state '+statusClass+'">'+esc(status)+'</span></span><span class="muted small">'+esc(c.level_name||'')+'</span><span class="publication-class-meta">'+esc(c.learners||0)+' learners · '+esc(c.published_learners||0)+' released · '+esc(c.staged_learners||0)+' staged</span><span class="muted small">'+esc(c.sms_sent||0)+' SMS sent · '+esc(c.sms_failed||0)+' failed · '+esc(pending)+' pending · '+esc(c.publication_count||0)+' publication(s)</span><span class="publication-open-link">View class results →</span></button>';
 }).join('');
}
function renderClassPublications(classId){
 const holder=$('publicationHistory'),c=publicationClasses.find(item=>String(item.class_id)===String(classId));
 if(!c)return renderPublicationClasses();
 selectedPublicationClass=String(classId);
 const filter=$('publicationStatusFilter')?.value||'';
 const pubs=(c.publications||[]).filter(p=>classMatchesPublicationStatus(p,filter));
 const hasPublication=Number(c.publication_count)>0,hasStaged=Number(c.staged_publications)>0,hasReleased=Number(c.released_publications)>0,hasDeliveryIssues=Number(c.sms_failed)>0||Number(c.sms_queued)>0||Number(c.sms_sending)>0;
 const classState=hasStaged?'Awaiting controlled release':hasReleased?(hasDeliveryIssues?'Partially sent':'Released'):'Not published';
 const classStateClass=hasStaged||!hasReleased?'is-unpublished':hasDeliveryIssues?'is-partial':'is-published';
 const emptyHistory=Number(c.publication_count)>0?'<div class="notice">No publications for this class match the selected SMS status.</div>':'<div class="publication-empty-state publication-empty-state-compact"><div><span class="publication-empty-kicker">No publication history</span><p>Results for this class will appear here after they are published.</p></div><button type="button" class="btn primary publication-start-publishing">Review assessed classes</button></div>';
 holder.innerHTML='<div class="publication-drilldown"><button type="button" class="btn secondary publication-back">← All classes</button><div class="publication-class-detail-heading"><h3>'+esc(c.class_name)+(c.stream?' · '+esc(c.stream):'')+'</h3><span class="publication-state '+classStateClass+'">'+esc(classState)+'</span></div><p class="muted small">'+esc(c.level_name||'')+' · '+esc(c.learners||0)+' learners · '+esc(c.published_learners||0)+' published</p><h4>Publication history</h4>'+(pubs.length?pubs.map(p=>{
  const pending=Number(p.sms_queued||0)+Number(p.sms_sending||0),name=p.assessment_name||'Full term results',delivery=p.status==='STAGED'?'Awaiting controlled release':p.status==='WITHDRAWN'?'Withdrawn':Number(p.sms_failed)?'Delivery issues':pending?'In progress':Number(p.sms_sent)?'Released · notifications sent':'Released';
  const lifecycleClass=p.status==='STAGED'||p.status==='WITHDRAWN'?'is-unpublished':Number(p.sms_failed)||pending?'is-partial':'is-published';
  const lifecycle='<span class="publication-state '+lifecycleClass+'">'+esc(delivery)+'</span>';
  const notificationNote=p.status==='STAGED'?'Review and explicitly release before selecting any notification recipients.':p.status==='WITHDRAWN'?'Notifications are disabled for withdrawn results.':'Choose specific consenting guardians in publication details before sending.';
  return '<article class="publication-history-card"><div class="publication-history-head"><div><h4>'+esc(name)+'</h4><span class="muted small">'+(p.status==='STAGED'?'Staged ':'Created ')+esc(new Date(p.created_at).toLocaleString())+' · By '+esc(p.created_by_name||'Administrator')+(p.released_at?' · Released '+esc(new Date(p.released_at).toLocaleString()):'')+(p.archived_at?' · Archived':'')+'</span></div>'+lifecycle+'</div><p>'+esc(p.learner_count||0)+' learners · '+esc(p.sms_sent||0)+' SMS sent · '+esc(p.sms_failed||0)+' failed · '+esc(pending)+' pending · '+esc(p.sms_skipped||0)+' skipped</p><p class="muted small">'+esc(notificationNote)+'</p><div class="actions"><button class="btn secondary publication-view" data-publication-id="'+esc(p.id)+'" data-class-id="'+esc(c.class_id)+'" type="button">Review details and recipients</button><button class="btn secondary publication-archive" data-publication-id="'+esc(p.id)+'" data-archived="'+(p.archived_at?'true':'false')+'" type="button">'+(p.archived_at?'Restore':'Archive')+'</button>'+(p.status==='PUBLISHED'?'<button class="btn danger publication-withdraw" data-publication-id="'+esc(p.id)+'" type="button">Withdraw</button>':'')+'<button class="btn danger publication-delete" data-publication-id="'+esc(p.id)+'" type="button">Delete permanently</button></div></article>';
 }).join(''):emptyHistory)+'</div>';
}
function showManualSmsMessage(message,isError=false){
 const el=$('manualSmsMessage');if(!el)return;
 el.hidden=false;el.textContent=message;el.setAttribute('role',isError?'alert':'status');
}
async function loadManualSmsPublicationOptions(){
 const select=$('manualSmsPublication'),learnerSelect=$('manualSmsLearner');
 if(!select||!learnerSelect)return;
 const previous=select.value;
 const options=publicationClasses.flatMap(c=>(c.publications||[])
  .filter(p=>p.status==='PUBLISHED')
  .map(p=>({publication:p,className:[c.class_name,c.stream].filter(Boolean).join(' · ')})));
 if(!options.length){
  select.innerHTML='<option value="">No active publications</option>';select.disabled=true;
  learnerSelect.innerHTML='<option value="">No active publication selected</option>';learnerSelect.disabled=true;
  $('manualSmsSend').disabled=true;
  const hasWithdrawn=publicationClasses.some(c=>(c.publications||[]).some(p=>p.status==='WITHDRAWN'));
  showManualSmsMessage(hasWithdrawn?'No active publications are available. Withdrawn publications cannot send or retry SMS.':'No active publications are available for this period.');
  return;
 }
 select.innerHTML=options.map(({publication:p,className})=>'<option value="'+esc(p.id)+'">'+esc(className)+' · '+esc(p.assessment_name||'Full term results')+' · '+esc(new Date(p.created_at).toLocaleString())+'</option>').join('');
 select.disabled=false;
 select.value=options.some(({publication})=>String(publication.id)===previous)?previous:String(options[0].publication.id);
 await loadManualSmsLearners(select.value);
}
async function loadManualSmsLearners(publicationId){
 const select=$('manualSmsLearner'),send=$('manualSmsSend');
 if(!select||!send)return;
 const requestId=String(publicationId||''),previous=select.value;
 select.disabled=true;send.disabled=true;
 if(!requestId){select.innerHTML='<option value="">Select a publication first</option>';return;}
 select.innerHTML='<option value="">Loading learners…</option>';
 try{
  const d=await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(requestId));
  if(String($('manualSmsPublication')?.value||'')!==requestId)return;
  const records=d.records||[];
  if(!records.length){
   select.innerHTML='<option value="">No learners in this publication</option>';
   showManualSmsMessage('This publication has no learner results to send.');
   return;
  }
  select.innerHTML=records.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.learner_name)+' · '+esc(r.admission_no||'No admission number')+'</option>').join('');
  if(records.some(r=>String(r.id)===previous))select.value=previous;
  select.disabled=false;send.disabled=false;
  $('manualSmsMessage').hidden=true;
 }catch(e){
  if(String($('manualSmsPublication')?.value||'')!==requestId)return;
  select.innerHTML='<option value="">Unable to load learners</option>';
  showManualSmsMessage('Unable to load learners: '+e.message,true);
 }
}
async function loadPublicationHistory(){
 const y=$('pubYear').value,t=$('pubTerm').value,h=$('publicationHistory');
 if(!y||!t){publicationClasses=[];selectedPublicationClass=null;h.innerHTML='<div class="notice">Select an academic year and term to load classes.</div>';renderPublicationSummary({});await loadManualSmsPublicationOptions();return;}
 h.innerHTML='<div class="notice">Loading class publication history…</div>';
 try{
  const q=new URLSearchParams({academic_year_id:y,term_id:t}),assessmentId=$('pubAssessment')?.value;
  if(assessmentId)q.set('assessment_id',assessmentId);
  if($('includeArchivedPublications')?.checked)q.set('include_archived','true');
  const r=await api('/api/communications/'+encodeURIComponent(sid)+'/result-publication-classes?'+q);
  publicationClasses=r.classes||[];selectedPublicationClass=null;
  renderPublicationSummary(r.summary||{});renderSmsDeliveryStatus(r.sms_delivery);
  renderPublicationClasses();
  await loadManualSmsPublicationOptions();
 }catch(e){publicationClasses=[];h.innerHTML='<div class="notice" role="alert">Unable to load class publication history: '+esc(e.message)+'</div>';await loadManualSmsPublicationOptions();}
}
async function loadPublicationDetail(id,classId){
 selectedPublicationDetailId=String(id);selectedPublicationDetailClass=classId?String(classId):null;
 const h=$('publicationDetail');h.hidden=false;h.innerHTML='<div class="notice">Loading publication details…</div>';
 try{
  const d=await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(id));
  const records=(d.records||[]).filter(r=>!classId||String(r.class_id)===String(classId)),recordIds=new Set(records.map(r=>String(r.id))),messages=(d.notifications||[]).filter(m=>recordIds.has(String(m.result_publication_record_id)));
  const byRecord=new Map();
  for(const m of messages){const list=byRecord.get(m.result_publication_record_id)||[];list.push(m);byRecord.set(m.result_publication_record_id,list);}
  const classes=new Map();
  for(const r of records){const key=((r.class_name||'Unassigned')+' '+(r.stream||'')).trim();if(!classes.has(key))classes.set(key,[]);classes.get(key).push(r);}
  const isStaged=d.publication.status==='STAGED',isReleased=d.publication.status==='PUBLISHED';
  const defaultMessage=r=>{const report=r.result_snapshot||{},learner=report.learner_name||r.learner_name||'Learner';return report.assessment_name?`${report.school_name||'School'}: ${learner} ${report.assessment_name} results. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}%.`:`${report.school_name||'School'}: ${learner} ${report.term_name||'term'} results. Average ${report.overall_average==null?'—':Number(report.overall_average).toFixed(2)}, grade ${report.overall_grade||'—'}. Log in to view the full report.`;};
  const statusCell=r=>{
   const list=byRecord.get(r.id)||[];
   const notifications=list.map(m=>'<div class="publication-guardian-card"><b>'+esc(m.parent_name||'Parent / guardian')+'</b><span>'+esc(m.phone||'No phone recorded')+'</span><span class="publication-state">'+esc(m.status)+'</span>'+(m.sent_at?'<span class="muted small">Last attempt '+esc(new Date(m.sent_at).toLocaleString())+'</span>':'')+(m.failure_reason?'<span class="publication-failure">'+esc(m.failure_reason)+'</span>':'')+(m.attempts||[]).map(a=>`<span class="muted small">Attempt ${a.attempt_no} · ${esc(a.attempt_type)} · ${esc(a.status)}${a.resend_reason?` · ${esc(a.resend_reason)}`:''}</span>`).join('')+(m.status==='FAILED'?'<button type="button" class="btn mini secondary notification-retry" data-publication-id="'+esc(d.publication.id)+'" data-notification-id="'+esc(m.id)+'">Retry failed</button>':'')+(m.status==='SENT'?'<button type="button" class="btn mini secondary notification-resend" data-publication-id="'+esc(d.publication.id)+'" data-notification-id="'+esc(m.id)+'">Resend with reason</button>':'')+'</div>').join('');
   const recipients=(r.available_recipients||[]).map(parent=>{
    const already=parent.already_notified||list.some(message=>String(message.parent_guardian_id)===String(parent.parent_guardian_id));
    const canSelect=isReleased&&parent.eligible&&!already;
    const reason=already?'Already has a notification':!parent.is_active?'Guardian inactive':!parent.communication_consent?'No SMS consent':!parent.sms_enabled?'SMS disabled':!String(parent.phone||'').trim()?'No phone number':'';
    return `<label class="publication-guardian-card"><input type="checkbox" class="publication-recipient-select" data-record-id="${esc(r.id)}" data-parent-guardian-id="${esc(parent.parent_guardian_id)}"${canSelect?'':' disabled'}><b>${esc(parent.parent_name||'Parent / guardian')}</b><span>${esc(parent.phone||'No phone recorded')}</span><span>${canSelect?'Eligible · select to notify':esc(reason||'Unavailable')}</span></label>`;
   }).join('');
   return (notifications||'').concat(recipients||'<span class="muted small">No linked guardians available for selection.</span>');
  };
  const blocks=[...classes.entries()].map(([name,rows])=>{
   const counts={SENT:0,FAILED:0,PENDING:0};
   for(const r of rows)for(const m of (byRecord.get(r.id)||[])){if(m.status==='SENT')counts.SENT++;else if(m.status==='FAILED')counts.FAILED++;else if(!['SKIPPED'].includes(m.status))counts.PENDING++;}
   return '<h4>'+esc(name)+' · '+rows.length+' learner(s) <span class="muted small">SMS: '+counts.SENT+' sent · '+counts.FAILED+' failed · '+counts.PENDING+' pending</span></h4><div class="publication-learners">'+rows.map(r=>'<article class="publication-learner-card"><div class="publication-learner-heading"><div><b>'+esc(r.learner_name)+'</b><span class="muted small">Admission: '+esc(r.admission_no||'—')+'</span></div><span class="muted small">'+esc(r.result_snapshot?.overall_average==null?'—':Number(r.result_snapshot.overall_average).toFixed(2)+'%')+' · '+esc(r.result_snapshot?.overall_grade||'—')+'</span></div><details class="publication-message-preview"><summary>Preview notification</summary><p>'+esc(defaultMessage(r))+'</p></details><div class="publication-guardians">'+statusCell(r)+'</div></article>').join('')+'</div>';
  }).join('');
  const releaseButton=isStaged?'<button type="button" class="btn primary publication-release" data-publication-id="'+esc(d.publication.id)+'">Release results to parents</button>':'';
  const sendButton=isReleased?'<button type="button" class="btn primary publication-send" data-publication-id="'+esc(d.publication.id)+'" disabled>Send selected notifications</button>':'';
  const lifecycle=isStaged?'Staged · not visible to parents':isReleased?'Released to parents':'Withdrawn';
  h.innerHTML='<div class="section-title"><div><h3>'+esc(d.publication.assessment_id?(d.publication.assessment_name||'Assessment results'):'Full term results')+' · '+esc(lifecycle)+'</h3><span class="muted small">'+(isStaged?'Staged ':'Created ')+esc(new Date(d.publication.created_at).toLocaleString())+' · By '+esc(d.publication.created_by_name||'Administrator')+(d.publication.released_at?' · Released '+esc(new Date(d.publication.released_at).toLocaleString()):'')+'</span></div><span>'+records.length+' learner(s) · '+messages.length+' notification(s)</span></div>'+(d.publication.override_reason?'<div class="notice"><b>Incomplete-result override:</b> '+esc(d.publication.override_reason)+'</div>':'')+(isStaged?'<div class="notice">Review the immutable snapshots. Releasing makes these results available to parents; it does not send SMS.</div>':isReleased?'<div class="notice">Select individual eligible guardians below. SMS delivery is separate from results release, and each attempt is recorded.</div>':'<div class="notice">This publication is withdrawn; notifications are disabled.</div>')+'<div class="actions">'+releaseButton+sendButton+'</div>'+(blocks||'<div class="notice">No records found for this publication.</div>');
  h.onchange=e=>{if(e.target.matches('.publication-recipient-select')){const count=h.querySelectorAll('.publication-recipient-select:checked').length,send=h.querySelector('.publication-send');if(send){send.disabled=!count;send.textContent=count?`Send ${count} selected notification${count===1?'':'s'}`:'Send selected notifications';}}};
 }catch(e){h.innerHTML='<div class="notice" role="alert">Unable to load publication details: '+esc(e.message)+'</div>';}
}
async function releasePublication(id){
 if(!confirm('Release these reviewed result snapshots to parents? This will not send SMS, and the original snapshots cannot be overwritten.'))return;
 try{await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(id)+'/release',{method:'POST',body:{}});const classId=selectedPublicationDetailClass;showPublicationManagementMessage('Results released to parents. Select individual consenting guardians to send SMS.');await loadPublicationHistory();if(classId)renderClassPublications(classId);await loadPublicationDetail(id,classId);}catch(e){showPublicationManagementMessage(e.message,true);}
}
async function sendPublicationNotifications(id,retry,notificationId,resend=false){
 const action=notificationId?(resend?'resend this message with a reason':'retry this failed message'):'send selected notifications';
 let resendReason='';
 if(resend){resendReason=prompt('Why are you resending this notification?');if(resendReason===null)return;if(resendReason.trim().length<5)return showPublicationManagementMessage('Enter a resend reason of at least five characters.',true);}
 if(!confirm('Are you sure you want to '+action+'? Results remain released independently of SMS delivery.'))return;
 const classId=selectedPublicationClass,button=document.activeElement?.closest('button[data-publication-id]');
 setBusy(button,true,notificationId||retry?'Retrying…':'Sending…');
 showPublicationManagementMessage(notificationId?(resend?'Recording resend attempt…':'Retrying SMS delivery…'):'Sending selected SMS notifications…');
 try{
  const body={};if(notificationId){body.notification_id=notificationId;if(resend){body.resend=true;body.resend_reason=resendReason.trim();}else body.retry_failed_only=true;}
  else body.recipient_selections=[...$('publicationDetail').querySelectorAll('.publication-recipient-select:checked')].map(input=>({record_id:input.dataset.recordId,parent_guardian_id:input.dataset.parentGuardianId}));
  if(!notificationId&&!body.recipient_selections.length){showPublicationManagementMessage('Select at least one eligible guardian from the publication details.',true);return;}
  const r=await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(id)+'/notifications',{method:'POST',body});
  showPublicationManagementMessage('Notification attempt complete. Sent: '+r.sent+'; queued: '+r.queued+'; failed: '+r.failed+'; skipped: '+r.skipped+(r.attempt_no?`; attempt ${r.attempt_no}`:'.'));
  await loadPublicationHistory();if(classId)renderClassPublications(classId);await loadPublicationDetail(id,classId);
 }catch(e){showPublicationManagementMessage(e.message,true);}
 finally{setBusy(button,false);}
}
async function sendPublicationToNumber(){
 const button=$('manualSmsSend'),recordId=$('manualSmsLearner')?.value||'';
 const phone=$('manualSmsPhone')?.value||'',consentConfirmed=Boolean($('manualSmsConsent')?.checked);
 const publicationId=$('manualSmsPublication')?.value||'';
 if(!publicationId||!recordId||!phone.trim()||!consentConfirmed){showManualSmsMessage('Select a publication and learner, enter a parent phone number, and confirm SMS consent.',true);return;}
 if(!confirm('Send this learner’s results to '+phone.trim()+'?'))return;
 setBusy(button,true,'Sending…');
 showManualSmsMessage('Sending the selected learner’s results to the additional number…');
 try{
  const result=await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(publicationId)+'/notifications',{
   method:'POST',body:{record_id:recordId,recipient_phone:phone.trim(),consent_confirmed:consentConfirmed}
  });
  const outcome='Additional notification attempt complete. Sent: '+result.sent+'; queued: '+result.queued+'; failed: '+result.failed+'. '+result.message;
  await loadPublicationHistory();
  if(selectedPublicationDetailId===publicationId&&$('publicationDetail')&&!$('publicationDetail').hidden)
   await loadPublicationDetail(publicationId,selectedPublicationDetailClass);
  showManualSmsMessage(outcome);
 }catch(e){showManualSmsMessage(e.message,true);}
 finally{if(button.isConnected)setBusy(button,false);}
}
function showPublicationManagementMessage(message,isError=false){const el=$('publicationManagementMessage');if(!el)return;el.hidden=false;el.textContent=message;el.setAttribute('role',isError?'alert':'status');}
async function updatePublicationArchive(id,archived){
 if(!confirm(archived?'Archive this publication from the normal class view? All learner and sent-message history will be retained.':'Restore this publication to the normal class view?'))return;
 try{await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(id)+'/archive',{method:'PATCH',body:{archived}});const classId=selectedPublicationClass;showPublicationManagementMessage(archived?'Publication archived. Learner and SMS history remains available under Include archived.':'Publication restored to the class history.');await loadPublicationHistory();if(classId)renderClassPublications(classId);}catch(e){showPublicationManagementMessage(e.message,true);}
}
async function deletePublication(id){
 if(!confirm('Permanently delete this publication, all saved learner result snapshots, and all associated SMS history? This cannot be undone. SMS already delivered cannot be recalled.'))return;
 const classId=selectedPublicationClass;
 try{
  const result=await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(id),{method:'DELETE',body:{}});
  if(selectedPublicationDetailId===String(id)){
   selectedPublicationDetailId=null;selectedPublicationDetailClass=null;
   const detail=$('publicationDetail');detail.hidden=true;detail.innerHTML='';
  }
  await loadPublicationHistory();
  await loadClassOverview();
  if(classId)renderClassPublications(classId);
  showPublicationManagementMessage('Publication permanently deleted. Removed '+result.deleted_learners+' learner result(s) and '+result.deleted_notifications+' SMS record(s).');
 }catch(e){showPublicationManagementMessage(e.message,true);}
}
async function withdrawPublication(id){
 if(!confirm('Withdraw this publication? No further parent notifications can be sent or retried. Existing learner records and sent-message history remain, and delivered SMS cannot be recalled.'))return;
 try{await api('/api/communications/'+encodeURIComponent(sid)+'/result-publications/'+encodeURIComponent(id)+'/withdraw',{method:'POST',body:{}});const classId=selectedPublicationClass;showPublicationManagementMessage('Publication withdrawn. Existing learner and SMS history is retained; delivered messages cannot be recalled.');await loadPublicationHistory();if(classId)renderClassPublications(classId);}catch(e){showPublicationManagementMessage(e.message,true);}
}
function analyticsBars(title,rows,labelKey,valueKey){const a=(rows||[]).filter(x=>x[valueKey]!=null);if(!a.length)return `<div class="analytics-panel"><h3>${esc(title)}</h3><div class="notice">No data available for this selection.</div></div>`;const max=Math.max(...a.map(x=>Number(x[valueKey])||0),1);return `<div class="analytics-panel"><h3>${esc(title)}</h3>${a.slice(0,12).map((x,i)=>`<div class="analytics-bar-row premium"><span><b>${i+1}.</b> ${esc(String(x[labelKey]||'—'))}</span><div class="analytics-bar"><i style="width:${Math.max(2,Math.min(100,(Number(x[valueKey])||0)/max*100))}%"></i></div><b>${fmtMark(x[valueKey])}%</b></div>`).join('')}</div>`;}
function analyticsLineChart(title,seriesRows,xKey='term_name',xLabel='Term'){const rows=seriesRows||[];if(!rows.length)return `<div class="analytics-panel"><h3>${esc(title)}</h3><div class="notice">No trend data available.</div></div>`;const names=[...new Set(rows.map(r=>r.subject_name||r.class_name||r.teacher_name).filter(Boolean))].slice(0,12);const xs=[...new Map(rows.map(r=>[String(r[xKey]??r.term_no),r])).values()].sort((a,b)=>Number(a.term_no||0)-Number(b.term_no||0));const W=760,H=250,L=42,R=18,T=28,B=38;const palette=['#2563EB','#DC2626','#059669','#D97706','#7C3AED','#DB2777','#0891B2','#65A30D','#EA580C','#4F46E5','#0F766E','#9F1239'];const xp=i=>L+(W-L-R)*(i/Math.max(1,xs.length-1));const yp=v=>T+(H-T-B)*(1-Math.max(0,Math.min(100,Number(v)||0))/100);const grid=[0,25,50,75,100].map(v=>`<line x1="${L}" y1="${yp(v)}" x2="${W-R}" y2="${yp(v)}" stroke="#dbe3ea" stroke-width="1"/><text x="${L-6}" y="${yp(v)+4}" text-anchor="end" font-size="10" fill="#64748b">${v}</text>`).join('');const lines=names.map((name,si)=>{const pts=xs.map((x,i)=>{const row=rows.find(r=>String(r[xKey]??r.term_no)===String(x[xKey]??x.term_no)&&String(r.subject_name||r.class_name||r.teacher_name)===name);return row?.average==null?null:[xp(i),yp(row.average)]}).filter(Boolean);const path=pts.map((p,i)=>(i?'L':'M')+p[0]+' '+p[1]).join(' ');const dots=pts.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${palette[si%palette.length]}"/>`).join('');return `<path d="${path}" fill="none" stroke="${palette[si%palette.length]}" stroke-width="2.2"/>${dots}`}).join('');const legend=names.map((n,i)=>`<span style="display:inline-flex;align-items:center;margin:2px 10px 2px 0;font-size:11px"><i style="width:18px;height:3px;background:${palette[i%palette.length]};display:inline-block;margin-right:5px"></i>${esc(n)}</span>`).join('');const xlabels=xs.map((x,i)=>`<text x="${xp(i)}" y="${H-12}" text-anchor="middle" font-size="10" fill="#475569">${esc(String(x[xKey]??x.term_no))}</text>`).join('');return `<div class="analytics-panel"><h3>${esc(title)}</h3><div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" width="100%" height="250" role="img" aria-label="${esc(title)}">${grid}${xlabels}${lines}</svg></div><div style="padding:4px 8px 0">${legend}</div></div>`;}

const analyticsCache=new Map();
let lastAnalyticsExport=null;
function exportAnalyticsCsv(){
 if(!lastAnalyticsExport){alert('Run analytics first.');return;}
 const {data,context}=lastAnalyticsExport;
 const sections=[['Subject performance',data.subject_performance||data.subject_averages||[]],['Class performance',data.class_performance||data.class_averages||[]],['Term trends',data.term_trends||[]],['Grade distribution',Object.entries(data.proficiency_distribution||{}).map(([grade,count])=>({grade,count}))]];
 const q=v=>'"'+String(v??'').replaceAll('"','""').replace(/[\r\n]+/g,' ')+'"';
 const lines=[['ZELIMU CBC Analytics',context].map(q).join(',')];
 for(const [name,rows] of sections){lines.push('',q(name));if(!rows.length){lines.push(q('No data'));continue;}const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))].filter(k=>!/(password|token|secret|phone|email)/i.test(k));lines.push(keys.map(q).join(','));for(const row of rows)lines.push(keys.map(k=>q(row[k])).join(','));}
 const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='zelimu-academic-analytics.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.getElementById('exportAnalyticsCsv')?.addEventListener('click',exportAnalyticsCsv);

function runAnalytics(){const qs=new URLSearchParams({academic_year_id:$('anYear').value,term_id:$('anTerm').value});if($('anLevel').value)qs.set('level_id',$('anLevel').value);if($('anClass').value)qs.set('class_id',$('anClass').value);if($('anTeacher').value)qs.set('teacher_id',$('anTeacher').value);if(!$('anYear').value||!$('anTerm').value){$('analyticsBox').innerHTML='<div class="notice">Select academic year and term first.</div>';return;}const box=$('analyticsBox');const cacheKey=`${sid}|${qs}`;const cached=analyticsCache.get(cacheKey);if(cached&&Date.now()-cached.at<15000){renderAnalytics(cached.data);return;}box.innerHTML='<div class="notice">Analysing results…</div>';api(`/api/communications/${sid}/analytics?${qs}`).then(r=>{analyticsCache.set(cacheKey,{at:Date.now(),data:r});renderAnalytics(r);}).catch(e=>{box.innerHTML=`<div class="notice">${esc(e.message)}</div>`;});}

// Additional school analytics; deliberately independent of Merit & Ranking reports.
function renderEnhancedAcademicAnalytics(r){
 const table=(heads,rows,empty)=>`<div class="table-wrap"><table class="analytics-table"><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${heads.length}">${esc(empty)}</td></tr>`}</tbody></table></div>`;
 const top=(r.subject_top_learners||[]).map(group=>`<details class="analytics-panel"><summary><b>${esc(group.subject_name||'Learning area')}</b> — top learners</summary>${table(['Rank','Learner','Average','Grade'],(group.learners||[]).map(x=>`<tr><td>${Number(x.rank)||'—'}</td><td>${esc(x.learner_name||'')}</td><td>${Number.isFinite(Number(x.average))?fmtMark(x.average)+'%':'—'}</td><td>${esc(x.grade||'—')}</td></tr>`),'No marks for this learning area.')}</details>`).join('');
 const genders=r.gender_by_subject||[];
 const genderRows=genders.map(x=>`<tr><td>${esc(x.subject_name||'')}</td><td>${esc(x.gender||'Not recorded')}</td><td>${Number(x.learners)||0}</td><td>${fmtMark(x.average)}%</td></tr>`);
 const gradeRows=(r.subject_grade_distribution||[]).map(x=>`<tr><td>${esc(x.subject_name||'')}</td><td>${Number(x.total)||0}</td><td>${Object.entries(x.grades||{}).map(([grade,count])=>`${esc(grade)}: ${Number(count)||0}`).join(' · ')||'—'}</td></tr>`);
 return `<div class="analytics-panel"><h3>Learning area leaders</h3><p class="muted small">Top learners are calculated from recorded school marks; this does not change the Merit & Ranking module.</p>${top||'<div class="notice">No learning-area results available.</div>'}</div><div class="analytics-panel"><h3>Gender performance by learning area</h3>${table(['Learning area','Gender','Learners','Average'],genderRows,'No gender analysis available.')}</div><div class="analytics-panel"><h3>Grade distribution by learning area</h3><p class="muted small">Uses this school’s configured grading labels.</p>${table(['Learning area','Assessed','Grade counts'],gradeRows,'No grade distribution available.')}</div>`;
}
function renderAnalytics(r){lastAnalyticsExport={data:r,context:[document.getElementById('anYear')?.selectedOptions[0]?.textContent,document.getElementById('anTerm')?.selectedOptions[0]?.textContent].filter(Boolean).join(' / ')};const box=$('analyticsBox');const o=r.overall||{},completion=o.expected_mark_entries?Math.min(100,Math.round(Number(o.mark_entries||0)/Number(o.expected_mark_entries)*100)):0;const top=(r.learner_averages||[])[0];const best=(r.best_learners_across_classes||[]).slice(0,10);const dev=(r.deviations||[]).filter(x=>x.deviation!=null);const improvers=(r.top_improvers||[]).slice(0,8),decliners=(r.top_decliners||[]).slice(0,8);const prof=r.proficiency_distribution||{};const maxProf=Math.max(1,...Object.values(prof).map(Number));const termBars=(r.term_trends||[]).map(x=>`<div class="analytics-bar-row premium"><span>${esc(x.term_name)}</span><div class="analytics-bar"><i style="width:${Math.min(100,Number(x.average||0))}%"></i></div><b>${x.average==null?'—':fmtMark(x.average)+'%'}</b></div>`).join('')||'<div class="notice">No term trend data.</div>';const subjectTrend=(r.subject_trends||[]);const subjectNames=[...new Set(subjectTrend.map(x=>x.subject_name))];const subjectTrendRows=subjectNames.slice(0,20).map(name=>{const vals=subjectTrend.filter(x=>x.subject_name===name).sort((a,b)=>a.term_no-b.term_no);return `<div class="deviation-row"><span>${esc(name)}</span><b>${vals.length?fmtMark(vals[vals.length-1].average)+'%':'—'}</b><small>${vals.map(v=>`${esc(v.term_name)}: ${v.average==null?'—':fmtMark(v.average)+'%'}`).join(' · ')}</small></div>`}).join('');const classTrend=(r.class_trends||[]);const classNames=[...new Set(classTrend.map(x=>`${x.class_name} ${x.stream||''}`))];const classTrendRows=classNames.slice(0,20).map(name=>{const vals=classTrend.filter(x=>`${x.class_name} ${x.stream||''}`===name).sort((a,b)=>a.term_no-b.term_no);return `<div class="deviation-row"><span>${esc(name)}</span><b>${vals.length?fmtMark(vals[vals.length-1].average)+'%':'—'}</b><small>${vals.map(v=>`${esc(v.term_name)}: ${v.average==null?'—':fmtMark(v.average)+'%'}`).join(' · ')}</small></div>`}).join('');const trajectory=(r.learner_trajectories||[]).slice().sort((a,b)=>(b.change??-999)-(a.change??-999)).slice(0,12);box.innerHTML=`<div class="analytics-kpis"><div class="analytics-kpi"><span>Learners assessed</span><strong>${o.learners??0}</strong></div><div class="analytics-kpi"><span>School / class mean</span><strong>${o.mean_mark??'—'}%</strong></div><div class="analytics-kpi"><span>Median</span><strong>${o.median_mark??'—'}%</strong></div><div class="analytics-kpi"><span>Mark completion</span><strong>${completion}%</strong><small>${o.mark_entries??0} / ${o.expected_mark_entries??0}</small></div><div class="analytics-kpi"><span>Highest learner</span><strong>${top?esc(top.learner_name):'—'}</strong><small>${top?fmtMark(top.average)+'%':'—'}</small></div><div class="analytics-kpi"><span>Lowest subject</span><strong>${(r.subjects||[]).slice().sort((a,b)=>Number(a.average??999)-Number(b.average??999))[0]?esc((r.subjects||[]).slice().sort((a,b)=>Number(a.average??999)-Number(b.average??999))[0].name):'—'}</strong></div></div>${renderEnhancedAcademicAnalytics(r)}${analyticsBars('Subject performance',r.subjects,'name','average')}${analyticsBars('Class / stream comparison',r.streams,'class_name','average')}<div class="analytics-panel"><h3>Term-to-term school / class trend</h3>${termBars}</div>${analyticsLineChart('Subject trend by term',subjectTrend)}${analyticsLineChart('Class / stream trend by term',classTrend)}<div class="analytics-panel"><h3>Assessment comparison</h3>${(r.assessment_comparison||[]).map(a=>`<div class="assessment-chip"><span>${esc(a.name||a.assessment_type)}</span><b>${a.average==null?'—':fmtMark(a.average)+'%'}</b><small>${a.entries||0} entries</small></div>`).join('')||'<div class="notice">No assessments configured for this term.</div>'}</div><div class="analytics-panel"><h3>Target vs actual subject performance</h3>${(r.target_vs_achievement||[]).map(x=>`<div class="deviation-row"><span>${esc(x.subject_name)}</span><b class="${Number(x.variance)>=0?'positive':'negative'}">${x.variance==null?'—':(Number(x.variance)>=0?'+':'')+fmtMark(x.variance)+'%'}</b><small>Target ${x.target_mark==null?'—':fmtMark(x.target_mark)+'%'} · Actual ${x.achievement==null?'—':fmtMark(x.achievement)+'%'}</small></div>`).join('')||'<div class="notice">No subject targets configured.</div>'}</div><div class="analytics-panel"><h3>Performance deviation / improvement</h3>${dev.length?dev.map(x=>`<div class="deviation-row"><span>${esc(x.subject_name)}</span><b class="${Number(x.deviation)>=0?'positive':'negative'}">${Number(x.deviation)>=0?'+':''}${fmtMark(x.deviation)}%</b><small>Current ${fmtMark(x.current_average)}% · Previous ${fmtMark(x.previous_average)}%</small></div>`).join(''):'<div class="notice">No previous-term comparison is available.</div>'}</div><div class="analytics-panel"><h3>Top improvers</h3>${improvers.map(x=>`<div class="deviation-row"><span>${esc(x.learner_name)} · ${esc(x.class_name||'')}</span><b class="positive">+${fmtMark(x.change)}%</b><small>${(x.terms||[]).map(t=>`${esc(t.term_name)} ${t.average==null?'—':fmtMark(t.average)+'%'}`).join(' · ')}</small></div>`).join('')||'<div class="notice">No multi-term learner improvement data.</div>'}</div><div class="analytics-panel"><h3>Top declining learners</h3>${decliners.map(x=>`<div class="deviation-row"><span>${esc(x.learner_name)} · ${esc(x.class_name||'')}</span><b class="negative">${fmtMark(x.change)}%</b><small>${(x.terms||[]).map(t=>`${esc(t.term_name)} ${t.average==null?'—':fmtMark(t.average)+'%'}`).join(' · ')}</small></div>`).join('')||'<div class="notice">No multi-term learner decline data.</div>'}</div><div class="analytics-panel"><h3>Learner trajectories</h3><div class="table-wrap"><table class="analytics-table"><thead><tr><th>Learner</th><th>Class</th><th>T1</th><th>T2</th><th>T3</th><th>Change</th></tr></thead><tbody>${trajectory.map(x=>`<tr><td><b>${esc(x.learner_name)}</b></td><td>${esc(x.class_name||'')} ${esc(x.stream||'')}</td>${[1,2,3].map(n=>`<td>${x.terms.find(t=>Number(t.term_no)===n)?.average==null?'—':fmtMark(x.terms.find(t=>Number(t.term_no)===n).average)+'%'}</td>`).join('')}<td>${x.change==null?'—':(Number(x.change)>=0?'+':'')+fmtMark(x.change)+'%'}</td></tr>`).join('')||'<tr><td colspan="6">No trajectory data.</td></tr>'}</tbody></table></div></div><div class="analytics-panel"><h3>Best learners across classes</h3><div class="table-wrap"><table class="analytics-table"><thead><tr><th>#</th><th>Learner</th><th>Class</th><th>Average</th></tr></thead><tbody>${best.map((x,i)=>`<tr><td>${i+1}</td><td><b>${esc(x.learner_name)}</b></td><td>${esc(x.class_name||'—')} ${esc(x.stream||'')}</td><td><strong>${fmtMark(x.average)}%</strong></td></tr>`).join('')||'<tr><td colspan="4">No learner averages available.</td></tr>'}</tbody></table></div></div><div class="analytics-panel"><h3>Teacher / subject performance</h3><div class="teacher-assignment-list">${(r.teacher_performance||[]).map(x=>`<div><span>${esc(x.teacher_name||'Not assigned')} · ${esc(x.subject_name||'')} · ${esc(x.class_name||'')}</span><b>${x.average==null?'—':fmtMark(x.average)+'%'}${x.target_mark==null?'':` · Target ${fmtMark(x.target_mark)}%`}</b></div>`).join('')||'<div class="notice">No teacher-mapped performance data.</div>'}</div></div><div class="analytics-panel"><h3>Competency distribution</h3>${Object.entries(prof).map(([g,n])=>`<div class="analytics-bar-row premium"><span>${esc(g)}</span><div class="analytics-bar"><i class="grade-bar-${String(g).toLowerCase()}" style="width:${Math.min(100,Number(n)/maxProf*100)}%"></i></div><b>${n}</b></div>`).join('')}</div><div class="analytics-panel"><h3>Gender performance comparison</h3>${(r.gender||[]).map(x=>`<div class="deviation-row"><span>${esc(x.gender)}</span><b>${x.average==null?'—':fmtMark(x.average)+'%'}</b><small>${x.learners||0} learner(s)</small></div>`).join('')||'<div class="notice">No gender data recorded.</div>'}</div>`;}

$('mcYear').addEventListener('change',()=>loadControlAssessments(true));$('mcTerm').addEventListener('change',()=>loadControlAssessments(false));$('mcClass').addEventListener('change',()=>loadControlAssessments(false));$('mcAssessment').addEventListener('change',async()=>{const classId=String($('mcClass').value||'');const qs=classId?`?class_id=${encodeURIComponent(classId)}`:'';const a=await api(`/api/assessments/${sid}/${$('mcYear').value}/${$('mcTerm').value}${qs}`);const x=(Array.isArray(a)?a:[]).find(v=>String(v.id)===String($('mcAssessment').value));$('mcDeadline').value=x?.deadline_at?new Date(x.deadline_at).toISOString().slice(0,16):'';});$('saveDeadline').addEventListener('click',async()=>{if(!$('mcYear').value||!$('mcTerm').value||!$('mcClass').value||!$('mcAssessment').value){$('deadlineMsg').textContent='Select academic year, term, class and assessment first.';return;}const raw=$('mcDeadline').value;if(!raw){$('deadlineMsg').textContent='Choose a date and time before saving the deadline.';return;}const d=new Date(raw);if(Number.isNaN(d.getTime())){$('deadlineMsg').textContent='The selected deadline is invalid. Choose the date and time again.';return;}try{const r=await api(`/api/assessments/${sid}/${$('mcYear').value}/${$('mcTerm').value}/${$('mcAssessment').value}`,{method:'PATCH',body:{deadline_at:d.toISOString(),status:'OPEN',class_id:$('mcClass').value}});$('deadlineMsg').textContent=r.deadline_at?`Deadline saved successfully for ${r.updated_count||1} assessment(s) across the selected class: ${new Date(r.deadline_at).toLocaleString()}. Mark entry is OPEN.`:'Deadline was not saved; please try again.';await loadControlAssessments(false);}catch(e){$('deadlineMsg').textContent=e.message}});$('closeAssessment').addEventListener('click',async()=>{if(!$('mcYear').value||!$('mcTerm').value||!$('mcAssessment').value){$('deadlineMsg').textContent='Select an academic year, term and assessment first.';return;}try{await api(`/api/assessments/${sid}/${$('mcYear').value}/${$('mcTerm').value}/${$('mcAssessment').value}`,{method:'PATCH',body:{status:'CLOSED'}});$('deadlineMsg').textContent='Mark entry closed for this assessment.';}catch(e){$('deadlineMsg').textContent=e.message}});$('pubYear').addEventListener('change',async()=>{try{await terms($('pubYear').value,$('pubTerm'));}catch(e){const m=$('publishMsg');if(m){m.style.display='block';m.textContent=e.message;}}await loadPublishAssessments();await loadClassOverview();await loadPublicationHistory();});
$('pubTerm').addEventListener('change',async()=>{await loadPublishAssessments();await loadClassOverview();await loadPublicationHistory();});
 $('pubAssessment')&&$('pubAssessment').addEventListener('change',async()=>{await loadClassOverview();await loadPublicationHistory();});$('refreshClassOverview')?.addEventListener('click',loadClassOverview);
$('selectReadyClasses')?.addEventListener('click',()=>{document.querySelectorAll('#classOverview input.class-select:not(:disabled)').forEach(cb=>{cb.checked=true;classOverviewSelection.add(cb.dataset.classId);});updatePublishSelectedState();});
$('clearClassSelection')?.addEventListener('click',()=>{document.querySelectorAll('#classOverview input.class-select').forEach(cb=>{cb.checked=false;});classOverviewSelection.clear();updatePublishSelectedState();});
$('classOverview')?.addEventListener('change',e=>{const cb=e.target.closest('input.class-select');if(!cb)return;if(cb.checked)classOverviewSelection.add(cb.dataset.classId);else classOverviewSelection.delete(cb.dataset.classId);updatePublishSelectedState();});
function invalidatePublicationReview(){const review=$('publicationReview');if(review)review.hidden=true;publicationReviewContext=null;}
['pubYear','pubTerm','pubAssessment'].forEach(id=>$(id)?.addEventListener('change',invalidatePublicationReview));
$('classOverview')?.addEventListener('change',e=>{if(e.target.matches('input.class-select'))invalidatePublicationReview();});
$('publicationHistory').addEventListener('click',e=>{if(!e.target.closest('.publication-start-publishing'))return;const controls=$('publicationPublishControls');if(!controls)return;controls.open=true;controls.scrollIntoView({behavior:'smooth',block:'center'});});
$('publicationDetail').addEventListener('click',async e=>{const btn=e.target.closest('button[data-publication-id]');if(!btn)return;const id=btn.dataset.publicationId;if(btn.classList.contains('publication-release'))await releasePublication(id);else if(btn.classList.contains('publication-send'))await sendPublicationNotifications(id,false);else if(btn.classList.contains('notification-retry'))await sendPublicationNotifications(id,true,btn.dataset.notificationId);else if(btn.classList.contains('notification-resend'))await sendPublicationNotifications(id,false,btn.dataset.notificationId,true);});
$('manualSmsPublication')?.addEventListener('change',e=>loadManualSmsLearners(e.target.value));$('manualSmsSend')?.addEventListener('click',sendPublicationToNumber);
$('publishSelectedClasses')?.addEventListener('click',publishSelectedClasses);$('refreshPublicationHistory').addEventListener('click',loadPublicationHistory);$('publicationStatusFilter')?.addEventListener('change',()=>selectedPublicationClass?renderClassPublications(selectedPublicationClass):renderPublicationClasses());$('includeArchivedPublications')?.addEventListener('change',async()=>{const classId=selectedPublicationClass;await loadPublicationHistory();if(classId)renderClassPublications(classId);});$('publicationHistory').addEventListener('click',async e=>{const back=e.target.closest('.publication-back');if(back){selectedPublicationClass=null;renderPublicationClasses();return;}const folder=e.target.closest('[data-class-folder]');if(folder){renderClassPublications(folder.dataset.classFolder);return;}const btn=e.target.closest('button[data-publication-id]');if(!btn)return;const id=btn.dataset.publicationId;if(btn.classList.contains('publication-view'))await loadPublicationDetail(id,btn.dataset.classId);else if(btn.classList.contains('notification-retry'))await sendPublicationNotifications(id,true,btn.dataset.notificationId);else if(btn.classList.contains('publication-send'))await sendPublicationNotifications(id,false);else if(btn.classList.contains('publication-retry'))await sendPublicationNotifications(id,true);else if(btn.classList.contains('publication-archive'))await updatePublicationArchive(id,btn.dataset.archived!=='true');else if(btn.classList.contains('publication-withdraw'))await withdrawPublication(id);else if(btn.classList.contains('publication-delete'))await deletePublication(id);});$('anYear').addEventListener('change',async()=>{await terms($('anYear').value,$('anTerm'));});safeOn('mYear','change',async()=>{await terms($('mYear').value,$('mTerm'));await loadMeritAssessments();});safeOn('mTerm','change',loadMeritAssessments);safeOn('mClass','change',loadMeritAssessments);$('loadAnalytics').addEventListener('click',runAnalytics);

async function loadBilling(){try{const b=await api(`/api/billing/${sid}/summary`);const sub=b.subscription;const inv=b.invoices||[];const outstanding=inv.reduce((a,x)=>a+Math.max(0,Number(x.amount||0)-Number(x.amount_paid||0)),0);$('billPlan').textContent=sub?`${sub.plan_name_snapshot||'Custom'} · ${sub.billing_cycle}`:'Not assigned';$('billDue').textContent=sub?.next_due_on||'—';$('billStatus').textContent=sub?.status||'No subscription';$('billOutstanding').textContent=`${sub?.currency||'KES'} ${outstanding.toFixed(2)}`;const activeNotice=(b.notifications||[])[0];if(activeNotice){$('billingNotice').style.display='block';$('billingNotice').innerHTML=`<b>🔔 ${esc(activeNotice.title)}</b><br>${esc(activeNotice.message)} <button class="btn secondary billing-read" data-id="${activeNotice.id}" type="button">Mark read</button>`;}$('billingInvoices').innerHTML=inv.map(x=>`<div class="item"><b>${esc(x.invoice_no)}</b> · ${esc(x.computed_status||x.status)} · ${esc(x.currency)} ${Number(x.amount).toFixed(2)} · due ${esc(x.due_on)} ${x.amount_paid?`· paid ${Number(x.amount_paid).toFixed(2)}`:''}</div>`).join('')||'No invoices yet.';$('billingMethods').innerHTML=(b.methods||[]).map(x=>`<div class="item"><b>${esc(x.name)}</b><br><span class="muted small">${esc(x.instructions||'Payment instructions will be provided by ZELIMU CBC.')}</span></div>`).join('')||'No payment methods configured.';const unpaid=inv.filter(x=>!['PAID','WAIVED','CANCELLED'].includes(x.computed_status||x.status));if(isAdmin&&unpaid.length&&b.methods?.length){$('billingPaymentBox').style.display='block';opts($('billingInvoice'),unpaid,x=>`${x.invoice_no} · ${x.currency} ${Number(x.amount-x.amount_paid).toFixed(2)}`);opts($('billingMethod'),b.methods,x=>x.name);$('billingAmount').value=unpaid[0]?Math.max(0,Number(unpaid[0].amount)-Number(unpaid[0].amount_paid)).toFixed(2):'';$('billingInvoice').onchange=()=>{const x=unpaid.find(v=>v.id===$('billingInvoice').value);if(x)$('billingAmount').value=Math.max(0,Number(x.amount)-Number(x.amount_paid)).toFixed(2)}}}catch(e){if(isAdmin||isLeadership)console.warn('Billing unavailable:',e.message)}}
$('billingPaymentForm')?.addEventListener('submit',async e=>{e.preventDefault();try{await api(`/api/billing/${sid}/invoices/${$('billingInvoice').value}/payment-request`,{method:'POST',body:{payment_method_id:$('billingMethod').value,amount:Number($('billingAmount').value),payment_date:$('billingDate').value||null,reference:$('billingReference').value}});$('billingPaymentMessage').textContent='Payment submitted for verification.';await loadBilling();}catch(x){$('billingPaymentMessage').textContent=x.message}});
$('billingNotice')?.addEventListener('click',async e=>{const b=e.target.closest('.billing-read');if(!b)return;try{await api(`/api/billing/${sid}/notifications/${b.dataset.id}/read`,{method:'PATCH'});await loadBilling()}catch{}});

loadBilling();
(async()=>{try{const a=await api(`/api/documents/${sid}/announcements`);const m=a.filter(x=>x.is_scrolling).map(x=>x.message).join('   ✦   ');if(m){$('announcementBanner').style.display='block';$('announcementBanner').innerHTML=`<marquee scrollamount="4">✨ ${m} ✨</marquee>`;}}catch{}})();
async function renderResourcesModule(){
 const box=$('pm24Data');
 box.innerHTML=`<div class="analytics-panel"><h3>Teacher Resource Library</h3><p class="muted">Schemes, notes, revision papers and teacher guides — organised by subject, class and year.</p><div id="pmResourcePmList" class="directory"></div></div>`;
 try{const rows=await api(`/api/resources/${sid}`);$('pmResourcePmList').innerHTML=rows.map(x=>`<div class="item"><span><b>${esc(x.title)}</b><br><span class="muted small">${esc(String(x.resource_type||'').replaceAll('_',' '))} · ${esc(x.description||'')}</span></span><button class="btn secondary resource-open" type="button" data-resource-id="${x.id}">OPEN RESOURCE</button></div>`).join('')||'<div class="notice">No resources uploaded yet.</div>';}catch(e){$('pmResourcePmList').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}
}
function resourceTypeLabel(t){return ({SCHEME_OF_WORK:'SCHEMES OF WORK',NOTES:'NOTES',REVISION_PAPER:'REVISION PAPERS',TEACHER_GUIDE:'TEACHER GUIDES',OTHER:'OTHER',PDF:'PDF'})[String(t||'').toUpperCase()]||String(t||'RESOURCE').replaceAll('_',' ')}
function resourceMatches(x){const type=$('resourceFilterType')?.value||'',sub=$('resourceFilterSubject')?.value||'',cls=$('resourceFilterClass')?.value||'',yr=$('resourceFilterYear')?.value||'';return (!type||String(x.resource_type)===type)&&(!sub||String(x.subject_id)===sub)&&(!cls||String(x.class_id)===cls)&&(!yr||String(x.academic_year_id)===yr)}
function renderResources(rows){const box=$('resourceList');if(!box)return;const filtered=rows.filter(resourceMatches);if(!filtered.length){box.innerHTML='<div class="notice">No resources match the selected category, subject, class and year.</div>';return;}const groups=new Map();filtered.forEach(x=>{const key=`${x.resource_type}|${x.subject_id||'general'}|${x.class_id||'general'}|${x.academic_year_id||'all'}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);});box.innerHTML=[...groups.values()].map(items=>{const x=items[0];const subject=x.subject_name||'General';const cls=x.class_name?`${x.class_name}${x.stream?' '+x.stream:''}`:'All classes';const yr=x.year_label||'All years';return `<div class="resource-category"><div class="resource-category-head"><div><h3>${esc(resourceTypeLabel(x.resource_type))}</h3><span class="muted small">${esc(subject)} · ${esc(cls)} · ${esc(yr)}</span></div><span class="pill">${items.length} document${items.length===1?'':'s'}</span></div>${items.map(r=>`<div class="item resource-row"><span><b>${esc(r.title)}</b><br><span class="muted small">${esc(r.description||r.original_name||'PDF document')}</span></span><button class="btn secondary resource-open" type="button" data-resource-id="${r.id}">OPEN RESOURCE</button></div>`).join('')}</div>`;}).join('')}
async function loadResources(){const box=$('resourceList');if(!box)return;try{const rows=await api(`/api/resources/${sid}`);state.resources=rows;renderResources(rows);}catch(e){box.innerHTML=`<div class="notice">${esc(e.message)}</div>`;}}

async function loadParentControls(){opts($('sigTeacher'),state.teachers||[],x=>`${x.first_name} ${x.last_name}`);const years=state.years||[],classes=roleAllowedClasses(state.classes||[]),yearSelect=$('guardianYear'),classSelect=$('guardianClass');if(!yearSelect||!classSelect)return;const previousYear=yearSelect.value,previousClass=classSelect.value;opts(yearSelect,years,x=>x.year_label,'Select academic year…');yearSelect.value=years.some(x=>String(x.id)===String(previousYear))?previousYear:(years[0]?.id||'');opts(classSelect,classes,x=>`${x.name} ${x.stream||''} · ${x.level_name||''}`,'Select class…');classSelect.value=classes.some(x=>String(x.id)===String(previousClass))?previousClass:(classes[0]?.id||'');await loadGuardianRoster();}
safeOn('resourceList','click',e=>{const b=e.target.closest('.resource-open');if(!b)return;openProtectedPdf(`/api/resources/${sid}/${b.dataset.resourceId}/file`).catch(x=>alert(x.message));});
safeOn('pm24Data','click',e=>{const b=e.target.closest('.resource-open');if(!b)return;openProtectedPdf(`/api/resources/${sid}/${b.dataset.resourceId}/file`).catch(x=>alert(x.message));});
safeOn('resourceForm','submit',async e=>{e.preventDefault();try{const fd=new FormData(e.target);const r=await fetch(`/api/resources/${sid}`,{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('token')},body:fd});const d=await r.json();if(!r.ok)throw Error(d.error||'Upload failed');e.target.reset();await loadResources();alert('Resource uploaded successfully and catalogued.');}catch(x){alert(x.message)}});['resourceFilterType','resourceFilterSubject','resourceFilterClass','resourceFilterYear'].forEach(id=>safeOn(id,'change',()=>renderResources(state.resources||[])));
$('teacherSignatureForm').addEventListener('submit',async e=>{e.preventDefault();try{const f=new FormData(e.target),tid=f.get('teacher_id');f.delete('teacher_id');await api(`/api/documents/${sid}/teacher/${tid}/signature`,{method:'POST',body:f});alert('Teacher signature uploaded.');e.target.reset();}catch(x){alert(x.message)}});
$('parentLinkForm').addEventListener('submit',async e=>{e.preventDefault();try{await api(`/api/communications/${sid}/link`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});alert('Parent linked to learner.');}catch(x){alert(x.message)}});
const PM24={1:['PLATFORM OWNER & SCHOOL ENROLLMENT','Schools · templates · status','owner'],2:['SCHOOL ADMINISTRATION SETUP','School administrator account','userControl'],3:['STAFF & USER ENROLLMENT','Staff accounts · roles · permissions','people'],4:['LEARNER ENROLLMENT','Learners · classes · movement','classLists'],5:['PARENT & GUARDIAN MANAGEMENT','Guardian records · learner links','parents'],6:['ACADEMIC MANAGEMENT','Years · terms · classes · subjects','academic'],7:['ASSESSMENT MANAGEMENT','Term assessment structure','assess'],8:['MARK ENTRY','School-wide authority + teacher entry','teacherMarking'],9:['MARKS MANAGEMENT','Saved marks · correction · progress','results'],10:['ACADEMIC PERFORMANCE','Performance intelligence','analytics'],11:['REPORT CARDS','Official learner reports','reports'],12:['MERIT & PERFORMANCE ANALYSIS','Merit · subject teachers · rankings','merit'],13:['ATTENDANCE','Daily attendance','attendance'],14:['DISCIPLINE','Cases · actions · follow-up','discipline'],15:['COMMUNICATION','Parent messaging · class SMS','announcements'],16:['OFFICIAL SCHOOL ASSETS','School stamp · authorised signatures','documents'],17:['PLATFORM SUBSCRIPTION BILLING','ZELIMU platform plan · invoices · payments','billing'],18:['INVENTORY & ASSETS','Assets · stock · valuation','inventory'],19:['TIMETABLE','Classes · subjects · teachers · rooms','timetable'],20:['EXAMINATION CONTROL','Deadlines · submission · publication','markControl'],21:['SCHOOL ADMINISTRATION','School configuration','identity'],22:['PLATFORM CONTROL CENTRE','Multi-school platform','owner'],23:['IMPORT & EXPORT','Controlled data movement','export'],24:['AUDIT & SECURITY','Traceability · access · events','audit'],25:['TEACHER RESOURCE LIBRARY','Shared teaching resources','resources'],26:['CLASS LISTS','Learner registers by class','classLists'],27:['TEACHER ASSIGNMENT, ACCOUNTS & ROLES','Assignments · accounts · roles','assign'],28:['SCHOOL FEES & RECEIPTS','Fee structures · learner charges · payments · receipts','schoolFinance']};
const PM24DATA={13:'attendance',14:'discipline',18:'inventory',19:'timetable',23:'export',24:'audit'};
async function renderQuickResourceWorkspace(){
 const box=$('pm24Data');
 box.innerHTML=`<div class="analytics-panel"><div class="section-title"><div><h3>TEACHER RESOURCE LIBRARY</h3><p class="muted small">Upload once. Teachers open the approved resources from the portal.</p></div><span class="pill">PDF · WORD · EXCEL · POWERPOINT</span></div><div id="quickResourceUpload"></div><div id="quickResourceList" class="directory"><div class="notice">Loading resources…</div></div></div>`;
 const canUpload=isAdmin;
 if(canUpload)$('quickResourceUpload').innerHTML=`<form id="quickResourceForm" enctype="multipart/form-data" class="grid"><label>Title<input name="title" required></label><label>Type<select name="resource_type"><option value="PDF">PDF</option><option value="SCHEME_OF_WORK">Scheme of Work</option><option value="REVISION_PAPER">Revision Paper</option><option value="TEACHER_GUIDE">Teacher Guide</option><option value="OTHER">Other</option></select></label><label>Description<input name="description"></label><label>Resource file<input name="file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain" required></label><button class="btn primary" type="submit">UPLOAD RESOURCE</button></form>`;
 const loadR=async()=>{try{const rows=await api(`/api/resources/${sid}`);$('quickResourceList').innerHTML=rows.map(r=>`<div class="item"><b>${esc(r.title)}</b><span class="pill">${esc(r.resource_type)}</span><div class="muted small">${esc(r.description||'')} · ${esc(r.original_name||'')}</div><div class="actions"><button class="btn" type="button" data-resource-id="${r.id}">OPEN PDF</button></div></div>`).join('')||'<div class="notice">No teacher resources have been uploaded yet.</div>';}catch(e){$('quickResourceList').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}};
 $('quickResourceUpload')?.querySelector('form')?.addEventListener('submit',async e=>{e.preventDefault();try{await api(`/api/resources/${sid}`,{method:'POST',body:new FormData(e.target)});e.target.reset();await loadR();alert('Resource uploaded successfully.');}catch(x){alert(x.message);}});
 $('quickResourceList').onclick=e=>{const b=e.target.closest('[data-resource-id]');if(!b)return;openProtectedPdf(`/api/resources/${sid}/${b.dataset.resourceId}/file`).catch(x=>alert(x.message));};await loadR();
}
async function renderQuickClassListWorkspace(){
 const box=$('pm24Data');const classes=roleAllowedClasses(state.classes||[]);box.innerHTML=`<div class="analytics-panel"><div class="section-title"><div><h3>CLASS LISTS</h3><p class="muted small">Open a class register, add/remove learners where authorised, or print/save the register as PDF.</p></div><span class="pill">${classes.length} authorised class${classes.length===1?'':'es'}</span></div><div id="quickClassCards" class="class-list-grid"></div><div id="quickClassDetail"></div></div>`;
 const cards=$('quickClassCards');cards.innerHTML=classes.map(c=>`<div class="class-list-tile"><h3>${esc(c.name||'Class')} ${esc(c.stream||'')}</h3><div class="muted small">${esc(c.level_name||'')}</div><div class="class-count">${Number(c.learner_count||0)}</div><div class="muted small">learner(s)</div><div class="actions"><button class="btn" data-qclass="${c.id}">OPEN LIST</button><button class="btn secondary" data-qpdf="${c.id}">PRINT / SAVE PDF</button></div></div>`).join('')||'<div class="notice">No classes are assigned to this account.</div>';
 cards.onclick=async e=>{const open=e.target.closest('[data-qclass]'),pdf=e.target.closest('[data-qpdf]');if(pdf){const yearId=$('learnerFilterYear')?.value||state.years?.[0]?.id;if(!yearId)return alert('Create or select an academic year before downloading a class register.');const query=new URLSearchParams({academic_year_id:yearId});openProtectedPdf(`/api/people/${sid}/classes/${pdf.dataset.qpdf}/pdf?${query}`).catch(x=>alert(x.message));return;}if(open){try{const rows=(state.learners||[]).filter(r=>String(r.class_id)===String(open.dataset.qclass));$('quickClassDetail').innerHTML=`<div class="card-subsection"><div class="section-title"><h3>CLASS REGISTER</h3></div><div class="table-wrap"><table><thead><tr><th>#</th><th>ADM. NO.</th><th>ASSES. NO.</th><th>LEARNER</th><th>STATUS</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.admission_no||'')}</td><td>${esc(r.assessment_no||'')}</td><td>${esc([r.first_name,r.middle_name,r.last_name].filter(Boolean).join(' '))}</td><td>${esc(r.status||'ACTIVE')}</td></tr>`).join('')||'<tr><td colspan="5">No learners.</td></tr>'}</tbody></table></div></div>`;}catch(x){alert(x.message);}}};
}
async function renderTeacherControlWorkspace(){
 const box=$('pm24Data');const teachers=state.teachers||[],classes=state.classes||[],subjects=state.subjects||[],years=state.years||[];
 box.innerHTML=`<div class="analytics-panel"><div class="section-title"><div><h3>TEACHER ASSIGNMENT, ACCOUNTS &amp; ROLES</h3><p class="muted small">One teacher record can have one login and can retain subject assignments while serving as Class Teacher.</p></div><span class="pill">Administration</span></div><div class="grid"><form id="qTeacherAccount"><h4>1. Link / create teacher account</h4><label>Teacher<select name="teacher_id" required>${teachers.map(t=>`<option value="${t.id}">${esc((t.staff_no||'')+' · '+t.first_name+' '+t.last_name)}</option>`).join('')}</select></label><label>Login email<input name="email" type="email" required></label><label>Password<input name="password" type="password" minlength="10" required></label><label>Role<select name="role"><option>TEACHER</option><option>CLASS_TEACHER</option><option>SENIOR_TEACHER</option><option>HEADTEACHER</option><option>DEPUTY_HEADTEACHER</option></select></label><button class="btn primary">SAVE ACCOUNT &amp; ROLE</button></form><form id="qTeacherAssignment"><h4>2. Assign subject + class</h4><label>Teacher<select name="teacher_id" required>${teachers.map(t=>`<option value="${t.id}">${esc((t.staff_no||'')+' · '+t.first_name+' '+t.last_name)}</option>`).join('')}</select></label><label>Subject<select name="subject_id" required>${subjects.map(x=>`<option value="${x.id}">${esc(x.code+' · '+x.name)}</option>`).join('')}</select></label><label>Class<select name="class_id" required>${classes.map(x=>`<option value="${x.id}">${esc(x.name+' '+(x.stream||''))}</option>`).join('')}</select></label><label>Academic year<select name="academic_year_id" required>${years.map(x=>`<option value="${x.id}">${esc(x.year_label)}</option>`).join('')}</select></label><button class="btn primary">ASSIGN SUBJECT &amp; CLASS</button></form></div><div class="card-subsection"><h4>3. Assign Class Teacher</h4><form id="qClassTeacher" class="grid"><label>Teacher<select name="teacher_id" required>${teachers.map(t=>`<option value="${t.id}">${esc((t.staff_no||'')+' · '+t.first_name+' '+t.last_name)}</option>`).join('')}</select></label><label>Class<select name="class_id" required>${classes.map(x=>`<option value="${x.id}">${esc(x.name+' '+(x.stream||''))}</option>`).join('')}</select></label><label>Academic year<select name="academic_year_id" required>${years.map(x=>`<option value="${x.id}">${esc(x.year_label)}</option>`).join('')}</select></label><button class="btn primary">MAKE CLASS TEACHER</button></form></div><div id="qTeacherControlList" class="table-wrap"><div class="notice">Loading teacher accounts and assignments…</div></div></div>`;
 const reload=async()=>{try{const [as,users]=await Promise.all([api(`/api/people/${sid}/assignments`),api(`/api/people/${sid}/teachers`)]);$('qTeacherControlList').innerHTML=`<table><thead><tr><th>Teacher</th><th>Login</th><th>Role</th><th>Mark Entry</th><th>Assignments</th></tr></thead><tbody>${users.map(t=>{const a=as.filter(x=>String(x.teacher_id)===String(t.id));return `<tr><td>${esc((t.staff_no||'')+' · '+t.first_name+' '+t.last_name)}</td><td>${esc(t.email||'Not linked')}</td><td>${esc(t.account_roles||'NO LOGIN ROLE')}</td><td>${t.mark_entry_enabled===false?'OFF':'ON'}</td><td>${a.length}</td></tr>`}).join('')||'<tr><td colspan="5">No teachers.</td></tr>'}</tbody></table>`;}catch(e){$('qTeacherControlList').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}};
 $('qTeacherAccount').onsubmit=async e=>{e.preventDefault();try{await api(`/api/people/${sid}/teacher-accounts`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});await reload();alert('Teacher account and role saved.');}catch(x){alert(x.message);}};
 $('qTeacherAssignment').onsubmit=async e=>{e.preventDefault();try{await api(`/api/people/${sid}/assignments`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});await reload();alert('Subject/class assignment saved.');}catch(x){alert(x.message);}};
 $('qClassTeacher').onsubmit=async e=>{e.preventDefault();try{await api(`/api/people/${sid}/class-teachers`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});await reload();alert('Class Teacher assigned. The existing subject assignments were retained and mark entry was enabled.');}catch(x){alert(x.message);}};await reload();
}
async function renderCommunicationModule(){
 const box=$('pm24Data');
 box.classList.add('cm-workspace');
 box.innerHTML=`
  <section class="analytics-panel cm-compose-panel" aria-label="Compose parent message">
   <div class="cm-panel-heading"><h3>Compose message</h3><span class="pill">School SMS</span></div>
   <p class="muted small">${isClassTeacher?'Send messages only to parents in your assigned class, or publish that class’s term results.':'Send a message to a class, learner or guardian. Results publishing is in Examination Control.'}</p>
   ${isClassTeacher?'':'<button class="btn secondary" id="cmManualSmsOpen" type="button" aria-controls="cmManualPhone">SEND SMS TO ANY NUMBER</button>'}
   <p id="cmTermStatus" class="muted small" role="status" aria-live="polite"></p>
   <div class="cm-context-grid"><label>Academic year<select id="cmYear"></select></label><label>Term<select id="cmTerm"></select></label></div>
   <p id="cmParentStatus" class="muted small" role="status" aria-live="polite"></p>
   <div class="cm-recipient-grid">
    <label>Recipient<select id="cmRecipient"><option value="class">All linked parents in class</option><option value="learner">Parents of one learner</option>${isClassTeacher?'':'<option value="parent">One parent / guardian</option><option value="manual">Enter phone number manually</option>'}</select></label>
    <label data-cm-target="class">Class<select id="cmMessageClass"></select></label>
    <label data-cm-target="learner" hidden>Learner<select id="cmLearner"></select></label>
    <label data-cm-target="parent" hidden>Parent<select id="cmParent"></select></label>
    <label data-cm-target="manual" hidden>Phone number<input id="cmManualPhone" type="tel" autocomplete="tel" maxlength="30" placeholder="0712345678 or +254712345678"></label>
   </div>
   <label class="cm-consent-field" data-cm-target="manual" hidden><input id="cmManualConsent" type="checkbox"> I confirm this recipient has agreed to receive SMS messages.</label>
   <label class="cm-message-field">Message<textarea id="cmMessage" rows="4" placeholder="Type your school message…"></textarea></label>
   <div class="actions"><button class="btn primary" id="cmSend" type="button">SEND SMS</button>${isClassTeacher?'<button class="btn secondary" id="cmPublishResults" type="button">PUBLISH CLASS RESULTS TO PARENTS</button>':''}</div>
   <div id="cmSendMsg" class="notice" role="status" aria-live="polite"></div>
  </section>
  <section class="analytics-panel cm-history-panel" aria-label="Recent communication history">
   <div class="cm-panel-heading"><div><h3>Recent communication history</h3><p class="muted small">Open a class to review its recent parent messages.</p></div><button class="btn secondary" id="cmRefreshHistory" type="button">Refresh</button></div>
   <div id="cmHistoryStatus" class="muted small" role="status" aria-live="polite"></div>
   <div id="cmHistory" aria-live="polite">Loading…</div>
  </section>`;
 const classTeacherAssignments=isClassTeacher?(state.classTeacherAssignments||[]):[];
 const messageYears=isClassTeacher
  ?[...new Map(classTeacherAssignments.map(x=>[String(x.academic_year_id),{id:x.academic_year_id,year_label:x.year_label}])).values()]
  :state.years;
 opts($('cmYear'),messageYears,x=>x.year_label,'Select academic year');
 const loadMessageClasses=()=>{
  const yearId=String($('cmYear').value||''),previous=String($('cmMessageClass').value||'');
  const classes=isClassTeacher
   ?classTeacherAssignments.filter(x=>String(x.academic_year_id)===yearId).map(x=>({id:x.class_id,name:x.class_name,stream:x.stream}))
   :state.classes;
  const unique=[...new Map(classes.map(x=>[String(x.id),x])).values()];
  opts($('cmMessageClass'),unique,x=>`${x.name} ${x.stream||''}`,'Select class');
  if(previous&&unique.some(x=>String(x.id)===previous))$('cmMessageClass').value=previous;
  else if(unique.length===1)$('cmMessageClass').value=unique[0].id;
 };
 loadMessageClasses();
 opts($('cmLearner'),[],x=>`${x.first_name||''} ${x.last_name||''}`,'Select learner');
 if(messageYears.length)$('cmYear').value=(messageYears.some(x=>String(x.id)===String(state.academicPeriod?.yearId))?state.academicPeriod?.yearId:messageYears[0].id);
 loadMessageClasses();

 const loadTerms=async()=>{
  const yearId=$('cmYear').value;
  if(!yearId){opts($('cmTerm'),[],()=>{},'Select term');return;}
  try{
   await terms(yearId,$('cmTerm'));
   $('cmTermStatus').textContent='';
  }catch(e){
   opts($('cmTerm'),[],()=>{},'Terms unavailable');
   $('cmTermStatus').textContent=`Unable to load academic terms: ${e.message}`;
  }
 };
 const loadParents=async()=>{
  if(!isAdmin)return;
  try{
   const parents=await api(`/api/communications/${sid}/parents`);
   opts($('cmParent'),parents,x=>`${x.first_name||''} ${x.last_name||''} · ${x.phone||'No phone'} · ${x.sms_enabled?'SMS ON':'SMS OFF'} · ${x.communication_consent?'Consent ON':'Consent OFF'}`,'Select parent / guardian');
   $('cmParentStatus').textContent='';
  }catch(e){
   opts($('cmParent'),[],()=>{},'Unable to load parents');
   $('cmParentStatus').textContent=`Unable to load parents: ${e.message}`;
  }
 };
 const loadClassLearners=async()=>{
  const classId=$('cmMessageClass').value,yearId=$('cmYear').value,termId=$('cmTerm').value;
  if(!classId||!yearId||!termId){opts($('cmLearner'),[],()=>{},'Select class and term first');return;}
  try{
   const learners=await api(`/api/reports/${sid}/class/${classId}/${yearId}/${termId}/learners`);
   opts($('cmLearner'),learners,x=>`${x.first_name||''} ${x.last_name||''} · ${x.admission_no||''}`,'Select learner');
  }catch(e){
   if(isClassTeacher)opts($('cmLearner'),[],()=>{},'Unable to load assigned learners');
   else opts($('cmLearner'),state.learners.filter(x=>String(x.class_id)===String(classId)),x=>`${x.first_name||''} ${x.last_name||''} · ${x.admission_no||''}`,'Select learner');
  }
 };
 const loadHistory=async()=>{
  try{
   const history=await api(`/api/communications/${sid}/history`),groups=new Map();
   history.slice(0,100).forEach(message=>{
    const key=message.class_id||'unassigned';
    if(!groups.has(key))groups.set(key,{label:message.class_name?`${message.class_name}${message.stream?' · '+message.stream:''}`:'Other / individual messages',rows:[]});
    groups.get(key).rows.push(message);
   });
   $('cmHistory').innerHTML=[...groups.values()].map(group=>`<details class="record-class-group"><summary>${esc(group.label)}<span>${group.rows.length} message(s)</span></summary><div class="table-wrap"><table><thead><tr><th>Date</th><th>Parent / recipient</th><th>Type</th><th>Status</th><th>Message</th>${isAdmin?'<th>Action</th>':''}</tr></thead><tbody>${group.rows.map(message=>`<tr><td data-label="Date">${esc(new Date(message.created_at).toLocaleString())}</td><td data-label="Recipient">${esc([message.parent_first_name,message.parent_last_name].filter(Boolean).join(' ')||'Manual recipient')}<br>${esc(message.phone||message.recipient_phone||'')}</td><td data-label="Type">${esc(message.message_type)}</td><td data-label="Status">${esc(message.status)}</td><td data-label="Message">${esc(message.body)}</td>${isAdmin?`<td data-label="Action"><button class="btn mini danger" type="button" data-cm-delete="${esc(message.id)}">Delete permanently</button></td>`:''}</tr>`).join('')}</tbody></table></div></details>`).join('')||'<div class="notice">No messages recorded.</div>';
  }catch(e){$('cmHistory').innerHTML=`<div class="notice" role="alert">${esc(e.message)}</div>`;}
 };
 const updateRecipientFields=async()=>{
  const recipient=$('cmRecipient').value;
  document.querySelectorAll('#pm24Data [data-cm-target]').forEach(label=>{label.hidden=label.dataset.cmTarget!==recipient;});
  $('cmMessageClass').disabled=recipient==='parent';
  $('cmLearner').disabled=recipient!=='learner';
  $('cmParent').disabled=recipient!=='parent';
  if(recipient==='learner')await loadClassLearners();
  if(recipient==='parent')await loadParents();
 };
 $('cmYear').onchange=async()=>{await loadTerms();loadMessageClasses();await loadClassLearners();};
 $('cmMessageClass').onchange=loadClassLearners;
 if($('cmManualSmsOpen'))$('cmManualSmsOpen').onclick=async()=>{
  $('cmRecipient').value='manual';
  await updateRecipientFields();
  $('cmManualPhone').focus();
 };
 $('cmRefreshHistory').onclick=loadHistory;
 $('cmHistory').onclick=async event=>{
  const button=event.target.closest('[data-cm-delete]');
  if(!button)return;
  const id=button.dataset.cmDelete;
  if(!confirm('Permanently delete this communication history entry? This cannot be undone. An SMS already sent cannot be recalled.'))return;
  setBusy(button,true,'Deleting…');
  try{
   const result=await api(`/api/communications/${encodeURIComponent(sid)}/history/${encodeURIComponent(id)}`,{method:'DELETE'});
   $('cmHistoryStatus').textContent=result.message;
   await loadHistory();
  }catch(e){$('cmHistoryStatus').textContent=e.message;}
  finally{setBusy(button,false);}
 };
 $('cmSend').onclick=async()=>{
  const recipient=$('cmRecipient').value,message=$('cmMessage').value.trim(),button=$('cmSend'),status=$('cmSendMsg');
  if(!message)return alert('Enter a message.');
  const body={message,message_type:'SCHOOL_MESSAGE',academic_year_id:$('cmYear').value,term_id:$('cmTerm').value};
  if(recipient==='class'){if(!$('cmMessageClass').value)return alert('Select a class.');body.class_id=$('cmMessageClass').value;}
  else if(recipient==='learner'){if(!$('cmMessageClass').value||!$('cmLearner').value)return alert('Select a class and learner.');body.class_id=$('cmMessageClass').value;body.learner_id=$('cmLearner').value;}
  else if(recipient==='parent'){if(!$('cmParent').value)return alert('Select a parent / guardian.');body.parent_guardian_ids=[$('cmParent').value];}
  else{
   if(!$('cmManualPhone').value.trim())return alert('Enter a phone number.');
   if(!$('cmManualConsent').checked)return alert('Confirm that the recipient has agreed to receive SMS messages.');
   body.recipient_phone=$('cmManualPhone').value.trim();
   body.consent_confirmed=true;
  }
  setBusy(button,true,'Sending…');status.textContent='Sending SMS…';
  try{
   const result=await api(`/api/communications/${sid}/send`,{method:'POST',body});
   status.textContent=`Message processed: ${result.sent||0} sent, ${result.queued||0} queued, ${result.failed||0} failed, ${result.skipped||0} duplicate skipped.`;
   $('cmMessage').value='';
   if(recipient==='manual'){$('cmManualPhone').value='';$('cmManualConsent').checked=false;}
   await loadHistory();
  }catch(e){status.textContent=e.message;}
  finally{setBusy(button,false);}
 };
 if($('cmPublishResults'))$('cmPublishResults').onclick=()=>{
  const status=$('cmSendMsg');
  status.textContent='Direct class publishing is disabled. A school administrator must preview, stage and explicitly release results in the Results Publishing Centre before selecting guardian notifications.';
  if(isAdmin||isLeadership)$('openResultsPublishing')?.click();
 };
 $('cmRecipient').onchange=updateRecipientFields;
 await Promise.all([loadTerms(),loadParents(),loadHistory()]);
 if(state.academicPeriod?.yearId===$('cmYear').value&&$('cmTerm').options.length>1)$('cmTerm').value=state.academicPeriod.termId;
 if(!$('cmTerm').value&&$('cmYear').value){
  const periodTerms=state.terms[$('cmYear').value]||[];
  if(periodTerms.length)$('cmTerm').value=periodTerms[0].id;
 }
 await updateRecipientFields();
}
async function renderSchoolFinanceModule(){
 const box=$('pm24Data');
 box.innerHTML=`<div class="analytics-panel"><div class="section-title"><div><h3>SCHOOL FEES & RECEIPTS</h3><p class="muted small">Create fee structures, assign class fees to active learners, record payments and issue receipts. This is separate from platform subscription billing.</p></div><span class="pill">KES · School Finance</span></div><div id="sfSummary" class="analytics-kpis"><div class="notice">Loading finance records…</div></div><div id="sfRefreshStatus" class="muted small" role="status" aria-live="polite"></div>
 <div class="card-subsection"><h4>1. Create / edit a fee item</h4><p class="muted small">Create one named item per structure (for example Prep, Tuition, Meals or Transport), with its own amount. Add and assign multiple items to build a class/year/term schedule. Editing never rewrites issued learner charges.</p><form id="sfStructureForm" class="sf-form-grid"><input type="hidden" name="structure_id"><label>Fee item name<input name="name" maxlength="120" required placeholder="e.g. Tuition"></label><label>Academic year<select name="academic_year_id"><option value="">All academic years</option>${(state.years||[]).map(x=>`<option value="${x.id}">${esc(x.year_label)}</option>`).join('')}</select></label><label>Term<select name="term_id"><option value="">All terms</option></select></label><label>Class / stream<select name="class_id" required><option value="">Select class</option>${(state.classes||[]).map(x=>`<option value="${x.id}">${esc(`${x.name||''}${x.stream?' · '+x.stream:''}`)}</option>`).join('')}</select></label><label>Fee category<input name="fee_category" maxlength="100" placeholder="Tuition / Transport / Meals"></label><label>Learner category<input name="learner_category" maxlength="100" placeholder="All / Boarding / Sponsored"></label><label>Compulsory<select name="is_compulsory"><option value="true">Compulsory</option><option value="false">Optional</option></select></label><label>Applicability<select name="applicability"><option value="ALL">All learners</option><option value="DAY">Day learners</option><option value="BOARDING">Boarding learners</option></select></label><label>Amount (KES)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Due date<input name="due_on" type="date"></label><label style="grid-column:1/-1">Printed instructions / additional information<textarea name="print_notes" rows="3" maxlength="2000" placeholder="Payment instructions, term notes, what to bring, or other information for families"></textarea></label><input type="hidden" name="currency" value="KES"><div class="sf-form-actions"><button class="btn primary" id="sfStructureSave" type="submit">CREATE FEE ITEM</button><button class="btn secondary" id="sfStructureCancel" type="button" hidden>Cancel edit</button></div></form><div id="sfStructureMsg" class="muted small" role="status"></div></div>
 <div class="card-subsection"><h4>2. Assign fee to class</h4><p class="muted small">Creates one charge per active learner in the structure's class. Repeating this action will not duplicate the same structure charge.</p><label>Fee structure<select id="sfAssignStructure"><option value="">Load fee structures first</option></select></label><button class="btn secondary" id="sfAssignBtn" type="button">ASSIGN TO ALL ACTIVE LEARNERS</button><div id="sfAssignMsg" class="muted small" role="status"></div></div>
 <div class="card-subsection sf-payment-card"><h4>3. Record learner payment</h4><p class="muted small">Select a class first so the learner list stays short and easy to search. Blank references are generated automatically; manual allocations let you split one payment across the selected fee items.</p><form id="sfPaymentForm" class="sf-payment-form"><label>Class<select id="sfPaymentClass" required><option value="">Select class</option>${(state.classes||[]).map(c=>`<option value="${c.id}">${esc(`${c.name||''}${c.stream?' · '+c.stream:''}`)}</option>`).join('')}<option value="__unassigned__">No class / unassigned</option></select></label><label>Learner<select name="learner_id" id="sfPaymentLearner" required disabled><option value="">Select class first</option></select></label><label>Payer name<input name="payer_name" maxlength="200" placeholder="Parent / sponsor / person paying"></label><label>Relationship to learner<input name="payer_relationship" maxlength="100" placeholder="Parent, guardian, sponsor…"></label><label>Academic year<select name="academic_year_id"><option value="">Not specified</option>${(state.years||[]).map(x=>`<option value="${x.id}">${esc(x.year_label)}</option>`).join('')}</select></label><label>Term<select name="term_id"><option value="">Not specified</option></select></label><label>Amount received<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment allocation<select name="allocation_mode" id="sfPaymentAllocationMode"><option value="AUTO">Automatic (oldest due first)</option><option value="MANUAL">Choose fee items</option></select></label><div id="sfManualAllocations" hidden style="grid-column:1/-1"></div><label>Payment method<select name="payment_method"><option value="CASH">Cash</option><option value="MPESA">M-Pesa (manual recording)</option><option value="BANK">Bank transfer</option><option value="CHEQUE">Cheque</option><option value="OTHER">Other</option></select></label><label>Transaction code (optional)<input name="reference" maxlength="120" placeholder="Leave blank — reference is created automatically"></label><label>Payment date<input name="payment_date" type="date" value="${new Date().toISOString().slice(0,10)}"></label><label>Notes<input name="notes" maxlength="500"></label><button class="btn primary" type="submit">RECORD PAYMENT &amp; ISSUE RECEIPT</button></form><div id="sfPaymentMsg" class="muted small" role="status"></div></div>
 ${isFinance?`<div class="card-subsection"><h4>4. Record a fee-item bursary or discount</h4><p class="muted small">Apply a credit to one outstanding fee item. The amount is capped at that item’s remaining balance and recorded in the learner’s statement.</p><form id="sfDiscountForm" class="sf-payment-form"><label>Class<select id="sfDiscountClass"><option value="">Select class</option>${(state.classes||[]).map(c=>`<option value="${c.id}">${esc(`${c.name||''}${c.stream?' · '+c.stream:''}`)}</option>`).join('')}<option value="__unassigned__">No class / unassigned</option></select></label><label>Learner<select id="sfDiscountLearner" required disabled><option value="">Select class first</option></select></label><label>Fee item<select name="charge_id" id="sfDiscountItem" required disabled><option value="">Select learner first</option></select></label><label>Credit type<select name="adjustment_type"><option value="BURSARY">Bursary</option><option value="DISCOUNT">Discount</option></select></label><label>Amount (KES)<input name="amount" id="sfDiscountAmount" type="number" min="0.01" step="0.01" required></label><label>Reason<input name="reason" minlength="4" maxlength="500" required placeholder="Required for the audit trail"></label><button class="btn primary" type="submit">APPLY ITEM CREDIT</button></form><div id="sfDiscountMsg" class="muted small" role="status"></div></div>`:''}
 <div class="card-subsection"><div class="section-title"><h3>Fee structures</h3><button class="btn secondary" type="button" id="sfRefresh">REFRESH</button></div><div id="sfStructures" class="table-wrap"><div class="notice">Loading…</div></div></div>
 <div class="card-subsection"><h3>Outstanding learner charges</h3><p class="muted small">Unpaid charges can be voided with an audited reason; charges with payments or applied credits are retained and cannot be removed.</p><div id="sfCharges" class="table-wrap"><div class="notice">Loading…</div></div></div>
 <div class="card-subsection"><h3>Learner account balances</h3><p class="muted small">Balance = opening balance + charges and approved debits − confirmed payments and approved credits. Reversed receipts are excluded; prepaid credit remains on account.</p><div class="grid"><label>Bulk class<select id="sfBulkClass"><option value="">All classes</option>${(state.classes||[]).map(c=>`<option value="${c.id}">${esc(`${c.name||''}${c.stream?' · '+c.stream:''}`)}</option>`).join('')}</select></label><label>Balance filter<select id="sfBulkBalance"><option value="ALL">All accounts</option><option value="OUTSTANDING">Outstanding</option><option value="CLEARED">Cleared</option><option value="CREDIT">Credit balance</option></select></label><button class="btn secondary" type="button" id="sfBulkStatements">GENERATE COMBINED PDF</button></div><div id="sfLearnerBalances" class="table-wrap"><div class="notice">Loading…</div></div></div>
 <div class="card-subsection"><h3>Receipts &amp; credit notes</h3><p class="muted small">Receipts cannot be edited. Correct an erroneous receipt by issuing a full credit note with a reason.</p><div id="sfPayments" class="table-wrap"><div class="notice">Loading…</div></div></div></div>`;
 box.insertAdjacentHTML('beforeend',`<div class="card-subsection"><div class="section-title"><div><h3>Expenditure register</h3><p class="muted small">Record expenses, submit them for approval, and preserve a complete status history. Only paid expenses count as cash outflow.</p></div>${isAdmin?'<button type="button" class="btn secondary" id="sfAddExpenseCategory">ADD CATEGORY</button>':''}</div><div id="sfExpenseSummary" class="analytics-kpis"><div class="notice">Loading expenditure summary…</div></div><form id="sfExpenseForm" class="sf-payment-form"><label>Category<select name="category_id" id="sfExpenseCategory" required><option value="">Loading categories…</option></select></label><label>Description<input name="description" maxlength="500" required></label><label>Amount (KES)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment method<select name="payment_method"><option value="CASH">Cash</option><option value="MPESA">M-Pesa</option><option value="BANK">Bank deposit</option><option value="CHEQUE">Cheque</option><option value="OTHER">Other</option></select></label><label>Reference<input name="payment_reference" maxlength="120"></label><label>Supplier / recipient<input name="supplier" maxlength="200"></label><label>Transaction date<input name="transaction_date" type="date" value="${new Date().toISOString().slice(0,10)}" required></label><button class="btn primary" type="submit">RECORD EXPENSE</button></form><div id="sfExpenseMsg" role="status" class="muted small"></div><div class="grid"><label>From<input type="date" id="sfExpenseFrom"></label><label>To<input type="date" id="sfExpenseTo"></label><label>Status<select id="sfExpenseStatus"><option value="">All statuses</option><option>RECORDED</option><option>SUBMITTED</option><option>APPROVED</option><option>REJECTED</option><option>PAID</option><option>CANCELLED</option></select></label><button class="btn secondary" id="sfExpenseFilter" type="button">FILTER EXPENSES</button></div><div id="sfExpenseList" class="table-wrap"><div class="notice">Loading expenses…</div></div></div>`);
 box.insertAdjacentHTML('beforeend','<div class="card-subsection"><div class="section-title"><div><h3>Financial cash-flow report</h3><p class="muted small">Confirmed receipts less approved expenses marked paid. Reversed receipts are excluded.</p></div><div class="actions"><button type="button" class="btn secondary" id="sfCashFlowRun">RUN REPORT</button><button type="button" class="btn secondary" id="sfCashFlowCsv" disabled>EXPORT CSV</button></div></div><div id="sfCashFlowSummary" class="notice">Choose a date range and run the report.</div><div id="sfCashFlowReport" class="table-wrap"></div></div>');
 const fmt=v=>Number(v||0).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2});
 let financeLoaded=false;
 const reload=async()=>{
  const refreshStatus=$('sfRefreshStatus');
  if(refreshStatus){refreshStatus.textContent=financeLoaded?'Refreshing finance records…':'Loading finance records…';refreshStatus.setAttribute('role','status');}
  if(!financeLoaded)for(const id of ['sfStructures','sfCharges','sfLearnerBalances','sfPayments'])$(id).innerHTML='<div class="notice">Loading finance records…</div>';
  try{
   const d=await api(`/api/finance/${sid}/overview`);window.__zelimuFinancePayments=d.payments||[];window.__zelimuFeeStructures=d.structures||[];const sum=d.summary||{};
   $('sfSummary').innerHTML=[['Total charges',`KES ${fmt(sum.charged)}`],['Net payments received',`KES ${fmt(sum.collected)}`],['Collected today',`KES ${fmt(sum.collected_today)}`],['Collected this month',`KES ${fmt(sum.collected_this_month)}`],['Outstanding balance',`KES ${fmt(sum.outstanding)}`],['Prepaid credit',`KES ${fmt(sum.prepaid_credit)}`],['Fee structures',(d.structures||[]).filter(x=>x.is_active).length]].map(x=>`<div class="analytics-kpi"><span>${esc(x[0])}</span><strong>${esc(String(x[1]))}</strong></div>`).join('');
   $('sfAssignStructure').innerHTML='<option value="">Select fee structure</option>'+(d.structures||[]).filter(x=>x.is_active).map(x=>`<option value="${x.id}">${esc(x.name)} · ${esc(x.class_name?x.class_name+' '+(x.stream||''):'No class')} · ${esc(x.currency)} ${fmt(x.amount)}</option>`).join('');
   $('sfStructures').innerHTML=`<table><thead><tr><th>Fee</th><th>Year</th><th>Class / stream</th><th>Amount</th><th>Due date</th><th>Status</th><th>Actions</th></tr></thead><tbody>${(d.structures||[]).map(x=>`<tr class="${x.is_active?'':'sf-archived'}"><td>${esc(x.name)}${x.print_notes?'<br><small>Has printed instructions</small>':''}</td><td>${esc(x.year_label||'—')}</td><td>${esc((x.class_name||'All classes')+' '+(x.stream||''))}</td><td>${esc(x.currency)} ${fmt(x.amount)}</td><td>${esc(String(x.due_on||'').slice(0,10)||'—')}</td><td>${x.is_active?'Active':'Archived'}</td><td><div class="sf-row-actions"><button type="button" class="btn secondary sfPrintStructure" data-structure-id="${x.id}">PRINT</button>${isFinance?`${x.is_active?`<button type="button" class="btn secondary sfEditStructure" data-structure-id="${x.id}">EDIT</button>`:`<button type="button" class="btn secondary sfRestoreStructure" data-structure-id="${x.id}">RESTORE</button>`}<button type="button" class="btn danger sfRemoveStructure" data-structure-id="${x.id}">REMOVE</button>`:''}</div></td></tr>`).join('')||'<tr><td colspan="7">No fee structures created yet.</td></tr>'}</tbody></table>`;
   const groupByClass=rows=>{const groups=new Map();rows.forEach(row=>{const key=row.class_id||'unassigned';if(!groups.has(key))groups.set(key,{label:row.class_name?`${row.class_name}${row.stream?' · '+row.stream:''}`:'Other / unassigned',rows:[]});groups.get(key).rows.push(row);});return [...groups.values()];};
   const outstanding=(d.charges||[]).filter(x=>Number(x.balance)>0.009);
   $('sfCharges').innerHTML=groupByClass(outstanding).map(group=>{const due=group.rows.reduce((total,x)=>total+Number(x.balance||0),0);return `<details class="record-class-group"><summary>${esc(group.label)}<span>${group.rows.length} outstanding charge(s) · KES ${fmt(due)} owed</span></summary><div class="table-wrap"><table><thead><tr><th>Admission</th><th>Learner</th><th>Fee item</th><th>Paid</th><th>Balance</th><th>Due</th>${isFinance?'<th>Action</th>':''}</tr></thead><tbody>${group.rows.map(x=>`<tr><td>${esc(x.admission_no||'')}</td><td>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</td><td>${esc(x.description||'Fee item')}</td><td>${fmt(x.amount_paid)}</td><td><b>${fmt(x.balance)}</b></td><td>${esc(x.due_on||'—')}</td>${isFinance?`<td>${Number(x.amount_paid)<=0.009&&Number(x.item_credits)<=0.009&&Number(x.item_debits)<=0.009?`<button type="button" class="btn danger sfVoidCharge" data-charge-id="${x.id}">VOID</button>`:'Payment or credit applied'}</td>`:''}</tr>`).join('')}</tbody></table></div></details>`;}).join('')||'<div class="notice">No outstanding learner charges.</div>';
   $('sfLearnerBalances').innerHTML=groupByClass(d.balances||[]).map(group=>{const owed=group.rows.reduce((total,x)=>total+Math.max(0,Number(x.balance)||0),0);return `<details class="record-class-group"><summary>${esc(group.label)}<span>${group.rows.length} account(s) · KES ${fmt(owed)} owed</span></summary><div class="table-wrap"><table><thead><tr><th>Admission</th><th>Learner</th><th>Charges / debits</th><th>Payments</th><th>Approved credits</th><th>Balance / credit</th><th>Statement</th></tr></thead><tbody>${group.rows.map(x=>`<tr><td>${esc(x.admission_no||'')}</td><td>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</td><td>KES ${fmt(x.total_charged)}</td><td>KES ${fmt(x.total_paid)}</td><td>KES ${fmt(x.total_credits)}</td><td><b>${Number(x.balance)<0?'Credit: ':Number(x.balance)>0?'Owed: ':''}KES ${fmt(Math.abs(Number(x.balance)||0))}</b></td><td><button type="button" class="btn secondary sfPrintStatement" data-learner-id="${x.learner_id}">PRINT STATEMENT</button></td></tr>`).join('')}</tbody></table></div></details>`;}).join('')||'<div class="notice">No active learner accounts.</div>';
   const paymentGroups=new Map();(d.payments||[]).forEach(payment=>{const key=payment.class_id||'unassigned';if(!paymentGroups.has(key))paymentGroups.set(key,{label:payment.class_name?`${payment.class_name}${payment.stream?' · '+payment.stream:''}`:'Other / unassigned',rows:[]});paymentGroups.get(key).rows.push(payment);});
   $('sfPayments').innerHTML=[...paymentGroups.values()].map(group=>{const collected=group.rows.filter(x=>!x.reversed).reduce((total,x)=>total+Number(x.amount||0),0);return `<details class="record-class-group"><summary>${esc(group.label)}<span>${group.rows.length} record(s) · KES ${fmt(collected)} received</span></summary><div class="table-wrap"><table><thead><tr><th>Receipt / credit note</th><th>Date</th><th>Admission</th><th>Learner</th><th>Method</th><th>Reference</th><th>Amount</th><th>Status / action</th></tr></thead><tbody>${group.rows.map(x=>`<tr><td><b>${esc(x.receipt_no)}</b>${x.reversed?`<br><small>${esc(x.credit_note_no||'')}</small>`:''}</td><td>${esc(String(x.payment_date||'').slice(0,10))}</td><td>${esc(x.admission_no||'')}</td><td>${esc([x.first_name,x.middle_name,x.last_name].filter(Boolean).join(' '))}</td><td>${esc(x.payment_method)}</td><td>${esc(x.reference||'—')}</td><td>${esc(x.currency)} ${fmt(x.amount)}</td><td>${x.reversed?`<b>Reversed</b><br><small>${esc(x.reversal_reason||'')}</small><br><button type="button" class="btn secondary sfPrintReceipt" data-payment-id="${x.id}">PRINT ORIGINAL RECEIPT</button>`:`Active<br><button type="button" class="btn secondary sfPrintReceipt" data-payment-id="${x.id}">PRINT RECEIPT</button>${isAdmin||isBursar?` <button type="button" class="btn danger sfReversePayment" data-payment-id="${x.id}">ISSUE CREDIT NOTE</button>`:''}`}</td></tr>`).join('')}</tbody></table></div></details>`;}).join('')||'<div class="notice">No payments recorded yet.</div>';
   if(isBursar){
    (d.structures||[]).forEach(x=>{const row=[...$('sfStructures').querySelectorAll('tbody tr')].find(r=>r.querySelector('[data-structure-id]')?.dataset.structureId===String(x.id));const cell=row?.lastElementChild?.firstElementChild;if(!cell)return;const action=document.createElement('button');action.type='button';action.className='btn secondary '+(x.is_active?'sfEditStructure':'sfRestoreStructure');action.dataset.structureId=x.id;action.textContent=x.is_active?'EDIT':'RESTORE';cell.append(action);const remove=document.createElement('button');remove.type='button';remove.className='btn danger sfRemoveStructure';remove.dataset.structureId=x.id;remove.textContent='REMOVE';cell.append(remove);});
   }
   financeLoaded=true;if(refreshStatus){refreshStatus.textContent='';refreshStatus.setAttribute('role','status');}
  }catch(e){
   if(!financeLoaded)['sfSummary','sfStructures','sfCharges','sfLearnerBalances','sfPayments'].forEach(id=>$(id).innerHTML=`<div class="notice" role="alert">${esc(e.message)}</div>`);
   if(refreshStatus){refreshStatus.textContent='Finance data refresh failed: '+e.message;refreshStatus.setAttribute('role','alert');}
  }
 };
 const structureForm=$('sfStructureForm'),structureId=structureForm.elements.namedItem('structure_id'),structureSave=$('sfStructureSave'),structureCancel=$('sfStructureCancel');
 const loadTermsInto=async(yearId,select,emptyLabel='Not specified')=>{
  if(!select)return;
  if(!yearId){select.innerHTML=`<option value="">${emptyLabel}</option>`;return [];}
  return terms(yearId,select,true,emptyLabel);
 };
 structureForm.elements.namedItem('academic_year_id').addEventListener('change',async e=>{try{await loadTermsInto(e.target.value,structureForm.elements.namedItem('term_id'),'All terms');}catch(error){$('sfStructureMsg').textContent=error.message;}});
 const paymentYear=$('sfPaymentForm')?.elements.namedItem('academic_year_id');
 paymentYear?.addEventListener('change',async e=>{try{await loadTermsInto(e.target.value,$('sfPaymentForm').elements.namedItem('term_id'));}catch(error){$('sfPaymentMsg').textContent=error.message;}});
 const clearStructureEdit=()=>{structureForm.reset();structureId.value='';structureForm.elements.namedItem('academic_year_id').disabled=false;structureForm.elements.namedItem('term_id').disabled=false;structureForm.elements.namedItem('class_id').disabled=false;structureSave.textContent='CREATE FEE STRUCTURE';structureCancel.hidden=true;};
 structureCancel.onclick=clearStructureEdit;
 structureForm.addEventListener('submit',async e=>{
  e.preventDefault();
  const msg=$('sfStructureMsg');
  msg.textContent=structureId.value?'Saving fee structure changes…':'Saving fee structure…';
  structureSave.disabled=true;
  try{
   const values=Object.fromEntries(new FormData(e.target)),id=values.structure_id;
   const payload={
    name:values.name,
    amount:values.amount,
    due_on:values.due_on,
    print_notes:values.print_notes,
    learner_category:values.learner_category,
    fee_category:values.fee_category,
    is_compulsory:values.is_compulsory==='true',
    applicability:values.applicability
   };
   if(!id)Object.assign(payload,{academic_year_id:values.academic_year_id,term_id:values.term_id,class_id:values.class_id,currency:'KES'});
   await api(id?`/api/finance/${sid}/structures/${encodeURIComponent(id)}`:`/api/finance/${sid}/structures`,{method:id?'PATCH':'POST',body:payload});
   msg.textContent=id?'Fee structure updated. Existing learner charges remain unchanged.':'Fee structure saved.';
   clearStructureEdit();await reload();
  }catch(x){msg.textContent=x.message;}
  finally{structureSave.disabled=false;}
 });
 $('sfStructures').addEventListener('click',async e=>{
  const button=e.target.closest('button[data-structure-id]');if(!button)return;
  const id=button.dataset.structureId,structure=(window.__zelimuFeeStructures||[]).find(x=>String(x.id)===String(id));if(!structure)return;
  if(button.classList.contains('sfPrintStructure')){openProtectedPdf(`/api/school-documents/${encodeURIComponent(sid)}/fee-structures/${encodeURIComponent(id)}/pdf`).catch(error=>alert(error.message));return;}
  if(button.classList.contains('sfEditStructure')){
   structureId.value=structure.id;
   structureForm.elements.namedItem('name').value=structure.name||'';
   structureForm.elements.namedItem('academic_year_id').value=structure.academic_year_id||'';
   structureForm.elements.namedItem('class_id').value=structure.class_id||'';
   structureForm.elements.namedItem('amount').value=structure.amount;
   structureForm.elements.namedItem('due_on').value=String(structure.due_on||'').slice(0,10);
   structureForm.elements.namedItem('print_notes').value=structure.print_notes||'';
   structureForm.elements.namedItem('fee_category').value=structure.fee_category||'';
   structureForm.elements.namedItem('learner_category').value=structure.learner_category||'';
   structureForm.elements.namedItem('is_compulsory').value=structure.is_compulsory===false?'false':'true';
   structureForm.elements.namedItem('applicability').value=structure.applicability||'ALL';
   loadTermsInto(structure.academic_year_id,structureForm.elements.namedItem('term_id')).then(()=>{structureForm.elements.namedItem('term_id').value=structure.term_id||'';});
   structureForm.elements.namedItem('academic_year_id').disabled=true;
   structureForm.elements.namedItem('term_id').disabled=true;
   structureForm.elements.namedItem('class_id').disabled=true;
   structureSave.textContent='SAVE CHANGES';structureCancel.hidden=false;
   $('sfStructureMsg').textContent='Changes apply to future assignments; previously issued learner charges remain unchanged.';
   structureForm.scrollIntoView({behavior:'smooth',block:'center'});return;
  }
  if(button.classList.contains('sfRestoreStructure')){
   setBusy(button,true,'Restoring…');try{await api(`/api/finance/${sid}/structures/${encodeURIComponent(id)}`,{method:'PATCH',body:{is_active:true}});$('sfStructureMsg').textContent='Fee structure restored for future assignments.';await reload();}catch(error){alert(error.message);}finally{if(button.isConnected)setBusy(button,false);}return;
  }
  if(button.classList.contains('sfRemoveStructure')){
   if(!confirm(`Remove "${structure.name}"? Unassigned structures are permanently deleted. Structures already used for learner charges are archived instead so financial history stays intact.`))return;
   setBusy(button,true,'Removing…');try{const result=await api(`/api/finance/${sid}/structures/${encodeURIComponent(id)}`,{method:'DELETE'});const row=button.closest('tr');if(result.action==='ARCHIVED'){row?.classList.add('sf-archived');if(row?.cells[5])row.cells[5].textContent='Archived';}else row?.remove();$('sfStructureMsg').textContent=result.action==='ARCHIVED'?`Fee structure archived; ${result.existing_charges} existing learner charge(s) were preserved.`:'Unused fee structure permanently removed.';if(structureId.value===id)clearStructureEdit();await reload();}catch(error){alert(error.message);}finally{if(button.isConnected)setBusy(button,false);}return;
  }
 });
 $('sfAssignBtn').onclick=async()=>{const id=$('sfAssignStructure').value,button=$('sfAssignBtn');if(!id)return $('sfAssignMsg').textContent='Select a fee structure first.';$('sfAssignMsg').textContent='Assigning charges…';setBusy(button,true,'Assigning…');try{const r=await api(`/api/finance/${sid}/structures/${id}/assign`,{method:'POST',body:{}});$('sfAssignMsg').textContent=`Assigned to ${r.assigned} learner(s); ${r.already_assigned} were already assigned.`;await reload();}catch(e){$('sfAssignMsg').textContent=e.message;}finally{setBusy(button,false);}};
 const loadPaymentLearners=()=>{const classId=$('sfPaymentClass').value,selected=classId==='__unassigned__'?(state.learners||[]).filter(l=>!l.class_id):(state.learners||[]).filter(l=>String(l.class_id)===String(classId));const learners=selected.filter(l=>l.is_active!==false&&String(l.status||'ACTIVE')!=='INACTIVE');opts($('sfPaymentLearner'),classId?learners:[],l=>`${l.admission_no||''} · ${[l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ')}`,'Select learner');$('sfPaymentLearner').disabled=!classId;$('sfManualAllocations').hidden=true;$('sfManualAllocations').innerHTML='';};
 const loadDiscountLearners=()=>{const classId=$('sfDiscountClass')?.value;if(!$('sfDiscountLearner'))return;const selected=classId==='__unassigned__'?(state.learners||[]).filter(l=>!l.class_id):(state.learners||[]).filter(l=>String(l.class_id)===String(classId));const learners=selected.filter(l=>l.is_active!==false&&String(l.status||'ACTIVE')!=='INACTIVE');opts($('sfDiscountLearner'),classId?learners:[],l=>`${l.admission_no||''} · ${[l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ')}`,'Select learner');$('sfDiscountLearner').disabled=!classId;opts($('sfDiscountItem'),[],()=>'', 'Select learner first');$('sfDiscountItem').disabled=true;};
 const loadFeeItems=async learnerId=>learnerId?api(`/api/finance/${sid}/learners/${encodeURIComponent(learnerId)}/fee-items`):[];
 const renderPaymentFeeItems=items=>{const box=$('sfManualAllocations');box.hidden=false;box.innerHTML=items.length?`<p class="muted small">Enter any amount for each item; leave unused items blank. Any remainder stays as account credit.</p><div class="sf-form-grid">${items.map(item=>`<label>${esc(item.description||item.fee_category||'Fee item')} · outstanding KES ${fmt(item.balance)}<input class="sfItemAllocation" data-charge-id="${item.id}" type="number" min="0" max="${Number(item.balance)}" step="0.01" placeholder="0.00"></label>`).join('')}</div>`:'<p class="muted small">No outstanding fee items. The full payment will remain as account credit.</p>';};
 $('sfPaymentLearner').addEventListener('change',async()=>{const box=$('sfManualAllocations');box.innerHTML='<div class="notice">Loading outstanding fee items…</div>';try{const items=await loadFeeItems($('sfPaymentLearner').value);renderPaymentFeeItems(items);}catch(error){box.hidden=false;box.innerHTML=`<div class="notice" role="alert">${esc(error.message)}</div>`;}});
 $('sfPaymentAllocationMode').addEventListener('change',()=>{$('sfManualAllocations').hidden=$('sfPaymentAllocationMode').value!=='MANUAL';});
 $('sfDiscountClass')?.addEventListener('change',loadDiscountLearners);
 $('sfDiscountLearner')?.addEventListener('change',async()=>{const select=$('sfDiscountItem'),learnerId=$('sfDiscountLearner').value;select.disabled=true;select.innerHTML='<option value="">Loading fee items…</option>';try{const items=await loadFeeItems(learnerId);select.innerHTML='<option value="">Select fee item</option>'+items.map(item=>`<option value="${item.id}" data-balance="${Number(item.balance)}">${esc(item.description||item.fee_category||'Fee item')} · KES ${fmt(item.balance)}</option>`).join('');select.disabled=!items.length;}catch(error){select.innerHTML=`<option value="">${esc(error.message)}</option>`;}});
 $('sfDiscountItem')?.addEventListener('change',()=>{const option=$('sfDiscountItem').selectedOptions[0],amount=$('sfDiscountAmount');amount.max=option?.dataset.balance||'';});
 $('sfPaymentClass').addEventListener('change',loadPaymentLearners);
 $('sfPaymentClass').addEventListener('change',loadPaymentLearners);
 $('sfPaymentForm').addEventListener('submit',async e=>{e.preventDefault();const msg=$('sfPaymentMsg'),button=e.submitter||e.currentTarget.querySelector('button[type="submit"]');if(button?.disabled)return;msg.textContent='Recording payment and preparing parent receipt…';setBusy(button,true,'Recording…');try{const b=Object.fromEntries(new FormData(e.target)),classId=$('sfPaymentClass').value;if(b.allocation_mode==='MANUAL')b.allocations=[...e.currentTarget.querySelectorAll('.sfItemAllocation')].filter(input=>Number(input.value)>0).map(input=>({charge_id:input.dataset.chargeId,amount:Number(input.value)}));const r=await api(`/api/finance/${sid}/payments`,{method:'POST',body:b}),n=r.notifications||{};msg.textContent=`Receipt ${r.payment.receipt_no} saved. Allocated: KES ${fmt(r.allocated)}; unallocated credit: KES ${fmt(r.unallocated)}. Parent receipt/statement SMS: ${n.sent||0} sent, ${n.queued||0} queued, ${n.failed||0} failed${n.skipped?'; no linked guardian with SMS consent and a phone number':''}${n.error?`; ${n.error}`:''}.`;e.target.reset();$('sfPaymentClass').value=classId;loadPaymentLearners();e.target.payment_date.value=new Date().toISOString().slice(0,10);await reload();}catch(x){msg.textContent=x.message;}finally{setBusy(button,false);}});
 $('sfDiscountForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=e.submitter,msg=$('sfDiscountMsg');setBusy(button,true,'Applying…');msg.textContent='Recording fee-item credit…';try{const body=Object.fromEntries(new FormData(form));body.learner_id=$('sfDiscountLearner').value;body.direction='CREDIT';await api(`/api/finance/${sid}/adjustments`,{method:'POST',body});msg.textContent='Fee-item credit recorded in the learner statement.';const classId=$('sfDiscountClass').value;form.reset();$('sfDiscountClass').value=classId;loadDiscountLearners();await reload();}catch(error){msg.textContent=error.message;}finally{setBusy(button,false);}});
 $('sfCharges').addEventListener('click',async e=>{const button=e.target.closest('.sfVoidCharge');if(!button)return;const reason=prompt('Enter the reason for voiding this unpaid fee item (minimum 4 characters):');if(reason===null)return;if(reason.trim().length<4){alert('Enter a reason with at least 4 characters.');return;}if(!confirm('Void this unpaid fee item? It will remain visible in the learner statement as a reversal.'))return;setBusy(button,true,'Voiding…');try{await api(`/api/finance/${sid}/charges/${encodeURIComponent(button.dataset.chargeId)}/void`,{method:'POST',body:{reason:reason.trim()}});$('sfPaymentMsg').textContent='Fee item voided and recorded in the audit trail.';await reload();}catch(error){alert(error.message);}finally{if(button.isConnected)setBusy(button,false);}});
 $('sfLearnerBalances').addEventListener('click',e=>{const b=e.target.closest('.sfPrintStatement');if(!b)return;openProtectedPdf(`/api/school-documents/${encodeURIComponent(sid)}/fee-statements/${encodeURIComponent(b.dataset.learnerId)}/pdf`).catch(error=>alert(error.message));});
 $('sfBulkStatements')?.addEventListener('click',()=>{const qs=new URLSearchParams({balance:$('sfBulkBalance')?.value||'ALL'});const classId=$('sfBulkClass')?.value;if(classId)qs.set('class_id',classId);openProtectedPdf(`/api/school-documents/${encodeURIComponent(sid)}/fee-statements/bulk/pdf?${qs}`).catch(error=>alert(error.message));});
 $('sfPayments').addEventListener('click',async e=>{const reverse=e.target.closest('.sfReversePayment');if(reverse){const payment=(window.__zelimuFinancePayments||[]).find(x=>String(x.id)===String(reverse.dataset.paymentId));if(!payment)return;const reason=prompt(`Issue a full credit note reversing receipt ${payment.receipt_no} for KES ${fmt(payment.amount)}. Enter the reason:`);if(reason===null)return;if(reason.trim().length<4){alert('Enter a reversal reason with at least 4 characters.');return;}if(!confirm(`Confirm credit note for receipt ${payment.receipt_no}? The receipt itself will remain unchanged.`))return;setBusy(reverse,true,'Reversing…');try{const result=await api(`/api/finance/${sid}/payments/${encodeURIComponent(payment.id)}/reversals`,{method:'POST',body:{reason:reason.trim()}});$('sfPaymentMsg').textContent=`Credit note ${result.reversal.credit_note_no} issued. Original receipt retained.`;await reload();}catch(error){alert(error.message||'Unable to issue credit note.');}finally{if(reverse.isConnected)setBusy(reverse,false);}return;}const b=e.target.closest('.sfPrintReceipt');if(!b)return;const chosen=prompt('Receipt format: A5, A6, or THERMAL','A5');if(chosen===null)return;const format=['A5','A6','THERMAL'].includes(chosen.trim().toUpperCase())?chosen.trim().toUpperCase():'A5';openProtectedPdf(`/api/school-documents/${encodeURIComponent(sid)}/receipts/${encodeURIComponent(b.dataset.paymentId)}/pdf?format=${encodeURIComponent(format)}`).catch(error=>alert(error.message));return;const p=(window.__zelimuFinancePayments||[]).find(x=>String(x.id)===String(b.dataset.paymentId));if(!p)return;const learner=[p.first_name,p.middle_name,p.last_name].filter(Boolean).join(' ');const receiptWindow=window.open('','_blank','width=760,height=800');if(!receiptWindow){alert('Allow pop-ups to print the receipt.');return;}receiptWindow.document.write(`<!doctype html><html><head><title>Receipt ${esc(p.receipt_no)}</title><meta charset="utf-8"><style>body{font:15px Arial,sans-serif;max-width:680px;margin:32px auto;color:#111}h1,h2{text-align:center}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{border:1px solid #bbb;padding:10px;text-align:left}.total{font-size:20px;font-weight:bold;text-align:right;margin-top:22px}.muted{text-align:center;color:#555}@media print{button{display:none}}</style>
<link rel="stylesheet" href="/css/zelimu-sidebar-v4.css?v=5">
<link rel="stylesheet" href="/css/zelimu-sidebar-clean-v5.css?v=1">
<link rel="stylesheet" href="/css/zelimu-sidebar-uniform-green.css?v=1">
<link rel="stylesheet" href="/css/zelimu-header-branding.css?v=2">
</head><body><h1>${esc($('schoolTitle')?.textContent||'ZELIMU CBC')}</h1><h2>OFFICIAL SCHOOL FEE RECEIPT</h2><p class="muted">Receipt No: <b>${esc(p.receipt_no)}</b></p><table><tbody><tr><th>Payment date</th><td>${esc(String(p.payment_date||'').slice(0,10))}</td></tr><tr><th>Learner</th><td>${esc(learner)}</td></tr><tr><th>Admission number</th><td>${esc(p.admission_no||'')}</td></tr><tr><th>Payment method</th><td>${esc(p.payment_method||'')}</td></tr><tr><th>Reference</th><td>${esc(p.reference||'—')}</td></tr><tr><th>Notes</th><td>${esc(p.notes||'—')}</td></tr></tbody></table><div class="total">Amount received: ${esc(p.currency)} ${fmt(p.amount)}</div><p class="muted">Generated by ZELIMU CBC School Finance</p><button onclick="window.print()">Print receipt</button>
</body></html>`);receiptWindow.document.close();});
 const loadExpenses=async()=>{
  const list=$('sfExpenseList'),query=new URLSearchParams();
  if($('sfExpenseFrom').value)query.set('from',$('sfExpenseFrom').value);
  if($('sfExpenseTo').value)query.set('to',$('sfExpenseTo').value);
  if($('sfExpenseStatus').value)query.set('status',$('sfExpenseStatus').value);
  list.innerHTML='<div class="notice">Refreshing expenses…</div>';
  try{
   const [rows,summary,categories]=await Promise.all([
    api(`/api/finance/${sid}/expenses?${query}`),
    api(`/api/finance/${sid}/expenses/summary${query.has('from')||query.has('to')?'?'+new URLSearchParams([...query].filter(([key])=>key==='from'||key==='to')):''}`),
    api(`/api/finance/${sid}/expense-categories`)
   ]);
   const select=$('sfExpenseCategory'),chosen=select.value;
   select.innerHTML='<option value="">Select category</option>'+categories.filter(x=>x.is_active).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');
   if(categories.some(x=>x.is_active&&String(x.id)===String(chosen)))select.value=chosen;
   $('sfExpenseSummary').innerHTML=[['Paid expenses',`KES ${fmt(summary.paid_total)}`],['Pending approval / payment',`KES ${fmt(summary.pending_total)}`],['Today paid',`KES ${fmt(summary.today_paid)}`],['This month paid',`KES ${fmt(summary.month_paid)}`]].map(x=>`<div class="analytics-kpi"><span>${esc(x[0])}</span><strong>${esc(x[1])}</strong></div>`).join('');
   $('sfExpenseList').innerHTML=`<table><thead><tr><th>Expense</th><th>Date</th><th>Category / description</th><th>Supplier</th><th>Method / reference</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.expense_no)}</b><br><small>${esc([x.recorder_first_name,x.recorder_last_name].filter(Boolean).join(' '))}</small></td><td>${esc(String(x.transaction_date).slice(0,10))}</td><td>${esc(x.category_name)}<br>${esc(x.description)}</td><td>${esc(x.supplier||'—')}</td><td>${esc(x.payment_method)}<br>${esc(x.payment_reference||'—')}</td><td>KES ${fmt(x.amount)}</td><td>${esc(x.status)}${x.approval_note?`<br><small>${esc(x.approval_note)}</small>`:''}</td><td><div class="sf-row-actions">${['RECORDED','REJECTED'].includes(x.status)?`<button type="button" class="btn secondary sfExpenseSubmit" data-id="${x.id}">SUBMIT</button>`:''}${x.status==='SUBMITTED'&&(isAdmin||user.role==='HEADTEACHER')?`<button type="button" class="btn secondary sfExpenseApprove" data-id="${x.id}">APPROVE</button><button type="button" class="btn danger sfExpenseReject" data-id="${x.id}">REJECT</button>`:''}${x.status==='APPROVED'&&isFinance?`<button type="button" class="btn primary sfExpensePaid" data-id="${x.id}">MARK PAID</button>`:''}${['RECORDED','SUBMITTED','REJECTED','APPROVED'].includes(x.status)&&isAdmin?`<button type="button" class="btn danger sfExpenseCancel" data-id="${x.id}">CANCEL</button>`:''}</div></td></tr>`).join('')||'<tr><td colspan="8">No expenses match these filters.</td></tr>'}</tbody></table>`;
  }catch(error){list.innerHTML=`<div class="notice" role="alert">${esc(error.message)}</div>`;$('sfExpenseMsg').textContent=error.message;}
 };
 $('sfExpenseForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;$('sfExpenseMsg').textContent='Recording expense…';setBusy(button,true,'Recording…');try{await api(`/api/finance/${sid}/expenses`,{method:'POST',body:Object.fromEntries(new FormData(e.currentTarget))});e.currentTarget.reset();e.currentTarget.elements.transaction_date.value=new Date().toISOString().slice(0,10);$('sfExpenseMsg').textContent='Expense recorded. Submit it for approval when ready.';await loadExpenses();}catch(error){$('sfExpenseMsg').textContent=error.message;}finally{setBusy(button,false);}});
 $('sfExpenseFilter').onclick=loadExpenses;
 $('sfExpenseList').addEventListener('click',async e=>{const button=e.target.closest('button[data-id]');if(!button)return;let url='',body={};
  if(button.classList.contains('sfExpenseSubmit'))url='submit';
  else if(button.classList.contains('sfExpenseApprove')){url='decision';body={decision:'APPROVED'};}
  else if(button.classList.contains('sfExpenseReject')){const note=prompt('Reason for rejecting this expense:');if(note===null)return;if(note.trim().length<4){alert('Enter a rejection reason with at least four characters.');return;}url='decision';body={decision:'REJECTED',note:note.trim()};}
  else if(button.classList.contains('sfExpensePaid')){if(!confirm('Confirm that this approved expense has been paid?'))return;url='paid';}
  else if(button.classList.contains('sfExpenseCancel')){const reason=prompt('Reason for cancelling this expense:');if(reason===null)return;if(reason.trim().length<4){alert('Enter a cancellation reason with at least four characters.');return;}url='cancel';body={reason:reason.trim()};}
  else return;
  setBusy(button,true,'Saving…');try{await api(`/api/finance/${sid}/expenses/${encodeURIComponent(button.dataset.id)}/${url}`,{method:'POST',body});$('sfExpenseMsg').textContent='Expense status updated.';await loadExpenses();}catch(error){$('sfExpenseMsg').textContent=error.message;}finally{if(button.isConnected)setBusy(button,false);}
 });
 $('sfAddExpenseCategory')?.addEventListener('click',async()=>{const name=prompt('New expense category name:');if(name===null)return;if(!name.trim())return alert('Category name is required.');const button=$('sfAddExpenseCategory');setBusy(button,true,'Saving…');try{await api(`/api/finance/${sid}/expense-categories`,{method:'POST',body:{name:name.trim()}});await loadExpenses();}catch(error){alert(error.message);}finally{setBusy(button,false);}});
 let cashFlowData=[];
 $('sfCashFlowRun').onclick=async()=>{const button=$('sfCashFlowRun'),summary=$('sfCashFlowSummary'),table=$('sfCashFlowReport'),query=new URLSearchParams();if($('sfExpenseFrom').value)query.set('from',$('sfExpenseFrom').value);if($('sfExpenseTo').value)query.set('to',$('sfExpenseTo').value);setBusy(button,true,'Generating…');summary.textContent='Calculating confirmed collections and paid expenses…';try{const report=await api(`/api/finance/${sid}/reports/cash-flow?${query}`);cashFlowData=report.rows||[];const totals=report.totals||{};summary.innerHTML=`Income: <b>KES ${fmt(totals.income)}</b> · Expenditure: <b>KES ${fmt(totals.expenditure)}</b> · Net cash flow: <b>KES ${fmt(totals.net_cash_flow)}</b>`;table.innerHTML=`<table><thead><tr><th>Date</th><th>Confirmed collections</th><th>Paid expenses</th><th>Net cash flow</th></tr></thead><tbody>${cashFlowData.map(row=>`<tr><td>${esc(String(row.report_date).slice(0,10))}</td><td>KES ${fmt(row.income)}</td><td>KES ${fmt(row.expenditure)}</td><td><b>KES ${fmt(row.net_cash_flow)}</b></td></tr>`).join('')||'<tr><td colspan="4">No cash-flow records match these dates.</td></tr>'}</tbody></table>`;$('sfCashFlowCsv').disabled=!cashFlowData.length;}catch(error){summary.textContent='Unable to generate report: '+error.message;summary.setAttribute('role','alert');}finally{setBusy(button,false);}};
 $('sfCashFlowCsv').onclick=()=>{if(!cashFlowData.length)return;const fields=[['report_date','Date'],['income','Confirmed collections (KES)'],['expenditure','Paid expenses (KES)'],['net_cash_flow','Net cash flow (KES)']],cell=value=>'"'+String(value??'').replace(/"/g,'""')+'"',csv=[fields.map(x=>cell(x[1])).join(','),...cashFlowData.map(row=>fields.map(x=>cell(row[x[0]])).join(','))].join('\r\n'),blob=new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='school-cash-flow.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('sfRefresh').onclick=async()=>{const button=$('sfRefresh');setBusy(button,true,'Refreshing…');try{await Promise.all([reload(),loadExpenses()]);}finally{setBusy(button,false);}};await Promise.all([reload(),loadExpenses()]);
}

// ZELIMU module navigation bridge.
// Reuse the existing section controller and its role checks.
window.showSection = showSection;


// ZELIMU STAFF UI V1
async function zelimuLoadStaff(){
 const host=document.getElementById('zelimuStaffDirectory');if(!host)return;
 host.textContent='Loading staff records...';
 try{
  const rows=await api(`/api/people/${sid}/staff`);
  host.replaceChildren();
  if(!rows.length){host.textContent='No non-teaching staff registered yet.';return;}
  for(const r of rows){const el=document.createElement('div');el.className='card';el.style.marginBottom='8px';el.textContent=`${r.staff_no} · ${r.first_name} ${r.last_name} · ${r.designation}${r.department?' · '+r.department:''}${r.is_active===false?' · Inactive':''}`;host.appendChild(el);}
 }catch(e){host.textContent=e.message||'Unable to load staff.';}
}
if(!window.__zelimuStaffSubmitWired){
 window.__zelimuStaffSubmitWired=true;
 document.addEventListener('submit',async e=>{
  if(e.target?.id!=='zelimuStaffForm')return;
  e.preventDefault();const form=e.target,btn=form.querySelector('button[type=submit]');
  if(btn)btn.disabled=true;
  try{await api(`/api/people/${sid}/staff`,{method:'POST',body:Object.fromEntries(new FormData(form))});form.reset();await zelimuLoadStaff();alert('Non-teaching staff registered successfully.');}
  catch(err){alert(err.message||'Staff registration failed.');}
  finally{if(btn)btn.disabled=false;}
 },true);
}
// ZELIMU STAFF MANAGEMENT V2
let zelimuStaffRecordsV2=[];
function zelimuStaffTabV2(tab){
 const hub=document.getElementById('zelimuStaffHubV2'),t=document.getElementById('teacherForm'),n=document.getElementById('zelimuStaffArea');
 if(!hub)return;hub.style.display='block';
 if(t)t.style.display=tab==='teacher'?'':'none';
 if(n)n.style.display=tab==='nonteaching'?'':'none';
 const panel=document.getElementById('zelimuStaffManagePanelV2');if(panel)panel.style.display=['directory','profiles','employment'].includes(tab)?'block':'none';
 hub.dataset.tab=tab;
 hub.querySelectorAll('[data-staff-tab]').forEach(x=>{x.setAttribute('aria-pressed',String(x.dataset.staffTab===tab));});
 const oldDirectory=document.getElementById('teacherSearch')?.closest('.portal-toolbar');if(oldDirectory)oldDirectory.style.display='none';
 if(tab==='nonteaching')zelimuLoadStaff();
 if(['directory','profiles','employment'].includes(tab))zelimuStaffLoadV2();
}
async function zelimuStaffLoadV2(){
 const el=document.getElementById('zelimuStaffResultsV2');if(!el)return;el.textContent='Loading staff...';
 try{zelimuStaffRecordsV2=await api(`/api/people/${sid}/staff-management`);zelimuStaffRenderV2();}
 catch(e){el.textContent=e.message||'Unable to load staff. Apply migration 031.';}
}
function zelimuStaffRenderV2(){
 const el=document.getElementById('zelimuStaffResultsV2');if(!el)return;el.replaceChildren();
 const q=(document.getElementById('zelimuStaffSearchV2')?.value||'').toLowerCase(),filter=document.getElementById('zelimuStaffFilterV2')?.value||'';
 const rows=zelimuStaffRecordsV2.filter(x=>(!filter||x.staff_type===filter)&&[x.staff_no,x.first_name,x.last_name,x.designation,x.department].join(' ').toLowerCase().includes(q));
 if(!rows.length){el.textContent='No matching staff records.';return;}
 for(const x of rows){const line=document.createElement('div');line.className='card';line.style.marginBottom='8px';
 const title=document.createElement('span');title.textContent=`${x.staff_no} · ${x.first_name} ${x.last_name} · ${x.designation||'Teacher'} · ${x.is_active?'Active':'Inactive'}`;
 const btn=document.createElement('button');btn.type='button';btn.className='btn secondary';btn.textContent='View / Edit';btn.style.marginLeft='12px';
 btn.addEventListener('click',()=>zelimuStaffEditOpenV2(x));line.append(title,btn);
  if(x.staff_type==='TEACHER'&&x.is_active!==false&&['SCHOOL_ADMIN','ADMIN'].includes(user.role)){
   const exit=document.createElement('button');exit.type='button';exit.className='btn danger zelimu-staff-exit-v2';
   exit.textContent='Transfer / Exit';exit.style.marginLeft='8px';
   exit.addEventListener('click',()=>zelimuStaffExitOpenV2(x,line,exit));line.appendChild(exit);
  }
  el.appendChild(line);}
}
function zelimuStaffExitOpenV2(teacher,container,trigger){
 const current=container.querySelector('.zelimu-staff-exit-form-v2');
 if(current){current.remove();trigger.setAttribute('aria-expanded','false');return;}
 const form=document.createElement('form');form.className='card-subsection zelimu-staff-exit-form-v2';
 const title=document.createElement('h4');title.textContent=`Transfer / exit ${teacher.first_name} ${teacher.last_name}`;
 const grid=document.createElement('div');grid.className='grid';
 const actionLabel=document.createElement('label');actionLabel.textContent='Reason for exit';
 const action=document.createElement('select');action.name='action';action.required=true;
 for(const [value,label] of [['','Select reason'],['TRANSFER_OUT','Transferred'],['RESIGNED','Resigned'],['RETIRED','Retired'],['CONTRACT_ENDED','Contract ended'],['OTHER','Other']]){
  const option=document.createElement('option');option.value=value;option.textContent=label;action.appendChild(option);
 }
 actionLabel.appendChild(action);
 const dateLabel=document.createElement('label');dateLabel.textContent='Effective date';
 const date=document.createElement('input');date.type='date';date.name='effective_date';date.required=true;date.value=new Date().toISOString().slice(0,10);dateLabel.appendChild(date);
 const destinationLabel=document.createElement('label');destinationLabel.textContent='Destination school (required for transfer)';
 const destination=document.createElement('input');destination.name='destination_note';destination.maxLength=200;destinationLabel.appendChild(destination);
 const reasonLabel=document.createElement('label');reasonLabel.textContent='Reason / notes';
 const reason=document.createElement('textarea');reason.name='reason';reason.maxLength=1000;reason.required=true;reasonLabel.appendChild(reason);
 const confirmLabel=document.createElement('label');const confirm=document.createElement('input');confirm.type='checkbox';confirm.name='confirmed';confirm.value='true';
 confirmLabel.append(confirm,document.createTextNode(' I confirm this teacher transfer / exit as an authorised administrator.'));
 const status=document.createElement('p');status.className='muted small';status.setAttribute('role','status');
 const actions=document.createElement('div');actions.className='actions';
 const submit=document.createElement('button');submit.type='submit';submit.className='btn danger';submit.textContent='Confirm transfer / exit';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='btn secondary';cancel.textContent='Cancel';
 cancel.addEventListener('click',()=>{form.remove();trigger.setAttribute('aria-expanded','false');});
 action.addEventListener('change',()=>{destination.required=action.value==='TRANSFER_OUT';destinationLabel.hidden=action.value!=='TRANSFER_OUT';});
 destinationLabel.hidden=true;
 actions.append(submit,cancel);grid.append(actionLabel,dateLabel,destinationLabel,reasonLabel,confirmLabel);
 form.append(title,grid,actions,status);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!confirm.checked)return status.textContent='Confirm the transfer / exit before continuing.';
  if(action.value==='TRANSFER_OUT'&&!destination.value.trim())return status.textContent='Enter the destination school.';
  if(!window.confirm(`Confirm ${teacher.first_name} ${teacher.last_name} as ${action.options[action.selectedIndex].text.toLowerCase()} effective ${date.value}? Their school assignments and this school access will end; records are retained.`))return;
  submit.disabled=true;status.textContent='Recording transfer / exit…';
  try{
   const result=await api(`/api/people/${sid}/staff-management/teacher/${encodeURIComponent(teacher.id)}/exit`,{
    method:'POST',body:{action:action.value,effective_date:date.value,destination_note:destination.value.trim(),reason:reason.value.trim(),confirmed:true}
   });
   status.textContent=result.message||'Transfer / exit recorded.';
   await zelimuStaffLoadV2();await load();
  }catch(error){status.textContent=error.message||'Unable to record transfer / exit.';submit.disabled=false;}
 });
 container.appendChild(form);trigger.setAttribute('aria-expanded','true');form.scrollIntoView({block:'nearest'});
}
function zelimuStaffEditOpenV2(x){
 const form=document.getElementById('zelimuStaffEditV2');if(!form)return;form.style.display='block';
 for(const k of ['id','staff_type','first_name','last_name','email','phone','designation','department','employment_type','employment_date','tsc_number','qualifications','notes','is_active']){
  const field=form.elements.namedItem(k);if(field)field.value=k==='is_active'?String(x.is_active!==false):k==='employment_date'?String(x[k]||'').slice(0,10):x[k]||'';
 }
 form.querySelectorAll('.zelimu-teacher-only-v2').forEach(el=>el.style.display=x.staff_type==='TEACHER'?'':'none');
 document.getElementById('zelimuStaffEditTitleV2').textContent=`Staff Profile · ${x.staff_no}`;form.scrollIntoView({block:'nearest'});
}
if(!window.__zelimuStaffV2Wired){window.__zelimuStaffV2Wired=true;
 document.addEventListener('click',e=>{const b=e.target.closest('[data-staff-tab]');if(b)zelimuStaffTabV2(b.dataset.staffTab);if(e.target.id==='zelimuStaffCancelV2')document.getElementById('zelimuStaffEditV2').style.display='none';});
 document.addEventListener('input',e=>{if(e.target.id==='zelimuStaffSearchV2')zelimuStaffRenderV2();});
 document.addEventListener('change',e=>{if(e.target.id==='zelimuStaffFilterV2')zelimuStaffRenderV2();});
 document.addEventListener('submit',async e=>{if(e.target.id!=='zelimuStaffEditV2')return;e.preventDefault();
 const f=e.target,body=Object.fromEntries(new FormData(f));const type=body.staff_type==='TEACHER'?'teacher':'non-teaching',id=body.id;
 body.is_active=body.is_active==='true';delete body.id;delete body.staff_type;
 const btn=f.querySelector('[type=submit]');btn.disabled=true;
 try{await api(`/api/people/${sid}/staff-management/${type}/${id}`,{method:'PATCH',body});f.style.display='none';await zelimuStaffLoadV2();alert('Staff profile updated.');}
 catch(err){alert(err.message||'Unable to save staff profile.');}finally{btn.disabled=false;}
 },true);
}
function zelimuOpenPeopleMode(mode,skipFreshness=false){
 const section=document.getElementById('people');
 if(!section)return;
 showSection('people',skipFreshness);

 const teacher=mode==='teacher';
 const admission=mode==='admission';
 const learnerEntry=mode==='learner-entry';
 const tForm=document.getElementById('teacherForm');
 const lForm=document.getElementById('learnerForm');

 const staffArea=document.getElementById('zelimuStaffArea');
 if(staffArea)staffArea.style.display=teacher?'':'none';
 if(teacher){zelimuStaffTabV2('teacher');}else{const hub=document.getElementById('zelimuStaffHubV2');if(hub)hub.style.display='none';}
 if(tForm)tForm.style.display=teacher?'':'none';
 if(lForm)lForm.style.display=admission||learnerEntry?'':'none';

 const tDirectory=document.getElementById('teacherSearch')?.closest('.portal-toolbar');
 const lDirectory=document.getElementById('learnerSearch')?.closest('.portal-toolbar');

 if(tDirectory)tDirectory.style.display=teacher?'':'none';
 if(lDirectory)lDirectory.style.display=teacher||admission?'none':'';

 const title=section.querySelector('.section-title h2');
 const pill=section.querySelector('.section-title .pill');

 if(title)title.textContent=teacher?'Teacher & Staff Registration':admission?'Admissions · New Learner':'Learner Enrollment & Promotion';
 if(pill)pill.textContent=teacher?'Teacher registration · directory':admission?'Register once · existing school classes':'Learner directory · class movement · promotion';

 const classLists=document.getElementById('peopleOpenClassLists');
 const assignments=document.getElementById('peopleOpenAssignments');

 if(classLists)classLists.style.display=teacher||admission?'none':'';
 if(assignments)assignments.style.display=teacher?'':'none';


 /* ZELIMU ADMINISTRATION WORKSPACE LINKS V2 */
 const actions=section.querySelector('.section-title .actions');
 if(actions){
   const misplaced=document.getElementById('peopleOpenAssignments');
   if(misplaced)misplaced.style.display='none';

   let promote=document.getElementById('zelimuOpenPromotion');
   if(!promote){
     promote=document.createElement('button');
     promote.id='zelimuOpenPromotion';
     promote.type='button';
     promote.className='btn primary';
     promote.textContent='PROMOTE LEARNERS';
     promote.addEventListener('click',()=>{
       zelimuOpenPeopleMode('learner');
       const panel=document.querySelector('#people .promotion-panel');
       if(panel)panel.scrollIntoView({block:'start'});
     });
     actions.appendChild(promote);
   }
   promote.style.display=teacher||admission?'none':'';
 }

 const academic=document.getElementById('academic');
 const academicActions=academic?.querySelector('.section-title');
 if(academicActions && !document.getElementById('zelimuAcademicAssignments')){
   const assignment=document.createElement('button');
   assignment.id='zelimuAcademicAssignments';
   assignment.type='button';
   assignment.className='btn secondary';
   assignment.textContent='TEACHER SUBJECTS & ASSIGNMENTS';
   assignment.addEventListener('click',()=>showSection('assign'));
   academicActions.appendChild(assignment);
 }

 /* ZELIMU PROMOTION INSIDE ADMINISTRATION V3 */
 const promotionPanel=document.querySelector('.promotion-panel');
 if(promotionPanel){
   if(promotionPanel.parentElement!==section){
     section.appendChild(promotionPanel);
   }
   promotionPanel.style.display=teacher||admission?'none':'';
 }
 section.scrollIntoView({block:'start'});
}
function zelimuEnsureAdmissionsWorkspace(){
 let workspace=document.getElementById('zelimuAdmissionsWorkspaceV2');
 if(workspace){
  const form=document.getElementById('learnerForm'),host=workspace.querySelector('#zelimuAdmissionsFormHostV2');
  if(form&&host&&form.parentNode!==host){
   if(!zelimuLearnerFormHomeMarker&&form.parentNode){zelimuLearnerFormHomeMarker=document.createComment('learnerFormHome');form.parentNode.insertBefore(zelimuLearnerFormHomeMarker,form);}
   host.appendChild(form);
  }
  return workspace;
 }
 const people=document.getElementById('people');
 const form=document.getElementById('learnerForm');
 if(!people||!form)return null;
 workspace=document.createElement('section');
 workspace.id='zelimuAdmissionsWorkspaceV2';
 workspace.className='nav-managed-section card admin-only';
 workspace.innerHTML='<div class="section-title"><div><h2>Admissions · New Learner</h2><span class="pill">Register once · existing school classes</span></div></div><p class="muted small">Register a new learner using the school’s existing academic year and class records. Existing learners remain in Learner Enrollment &amp; Promotion.</p><div id="zelimuAdmissionsFormHostV2"></div>';
 people.parentNode.insertBefore(workspace,people.nextSibling);
 if(!zelimuLearnerFormHomeMarker&&form.parentNode){zelimuLearnerFormHomeMarker=document.createComment('learnerFormHome');form.parentNode.insertBefore(zelimuLearnerFormHomeMarker,form);}
 workspace.querySelector('#zelimuAdmissionsFormHostV2').appendChild(form);
 const appPanel=document.createElement('div');appPanel.className='card-subsection';appPanel.innerHTML=`<h3>Admission applications</h3><p class="muted small">Save an unfinished application without enrolling a learner. Submit it for review, then confirm using the existing admission form.</p><div class="actions"><button type="button" class="btn secondary" id="admSaveDraft">SAVE DRAFT</button><button type="button" class="btn secondary" id="admSubmitReview">SUBMIT FOR REVIEW</button><button type="button" class="btn secondary" id="admRefresh">REFRESH APPLICATIONS</button></div><p id="admAppMessage" role="status"></p><div id="admApplications" class="directory"></div>`;workspace.appendChild(appPanel);
 appPanel.querySelector('#admSaveDraft').onclick=()=>zelimuSaveAdmissionApplication(false);
 appPanel.querySelector('#admSubmitReview').onclick=()=>zelimuSaveAdmissionApplication(true);
 appPanel.querySelector('#admRefresh').onclick=zelimuLoadAdmissionApplications;

 // Extend the original registration form; its existing submit handler and learner API are retained.
 if(!form.querySelector('#zelimuAdmissionsExtendedV3')){
 const extra=document.createElement('div');extra.id='zelimuAdmissionsExtendedV3';
 extra.innerHTML=`<style>#zelimuAdmissionsExtendedV3{grid-column:1/-1}#zelimuAdmissionsExtendedV3 fieldset{border:1px solid #cddfd6;border-radius:12px;padding:14px;margin:12px 0}#zelimuAdmissionsExtendedV3 legend{font-weight:800;color:#17613e}#zelimuAdmissionsExtendedV3 .admissions-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px}#zelimuAdmissionsExtendedV3 label{display:flex;flex-direction:column;gap:5px;font-weight:600}#zelimuAdmissionsExtendedV3 input,#zelimuAdmissionsExtendedV3 select,#zelimuAdmissionsExtendedV3 textarea{width:100%;min-height:38px}#zelimuAdmissionsExtendedV3 .admissions-note{font-size:.9rem;color:#4a6256}</style>
 <fieldset><legend>01 · Learner identification & admission</legend><div class="admissions-fields">
 <label>Date of birth<input type="date" name="date_of_birth"></label><label>Admission date<input type="date" name="admission_date"></label><label>Admission type<select name="admission_type"><option value="NEW">New admission</option><option value="TRANSFER">Transfer</option><option value="READMISSION">Readmission</option></select></label><label>Previous school<input name="previous_school" maxlength="180"></label></div></fieldset>
 <fieldset><legend>02 · Parent or guardian</legend><p class="admissions-note">Existing guardians with the same name and phone are linked instead of re-created. SMS consent is optional.</p><div class="admissions-fields">
 <label>First name<input name="guardian_first_name" maxlength="120"></label><label>Last name<input name="guardian_last_name" maxlength="120"></label><label>Relationship<select name="guardian_relationship"><option value="">Select</option><option>Mother</option><option>Father</option><option>Guardian</option><option>Other</option></select></label><label>Phone<input name="guardian_phone" type="tel" maxlength="30"></label><label>Alternative phone<input name="guardian_alt_phone" type="tel" maxlength="30"></label><label>Email<input name="guardian_email" type="email"></label><label>Occupation<input name="guardian_occupation" maxlength="120"></label></div><label><input type="checkbox" name="guardian_consent" value="true"> Guardian has consented to school communications / SMS</label></fieldset>
 <fieldset><legend>03 · Home & emergency contacts</legend><div class="admissions-fields"><label>County<input name="county" maxlength="100"></label><label>Sub-county<input name="sub_county" maxlength="100"></label><label>Residential address<input name="home_address" maxlength="250"></label><label>Emergency contact name<input name="emergency_name" maxlength="150"></label><label>Emergency phone<input name="emergency_phone" type="tel" maxlength="30"></label></div></fieldset>
 <fieldset><legend>04 · Learner welfare & school services</legend><p class="admissions-note">Sensitive information: only authorised staff should access the admission form.</p><div class="admissions-fields"><label>Allergies<input name="allergies" maxlength="250"></label><label>Medical notes<input name="medical_notes" maxlength="500"></label><label>Learning support needs<input name="learning_support" maxlength="500"></label><label>Residence<select name="residence_type"><option value="">Not specified</option><option value="DAY">Day scholar</option><option value="BOARDING">Boarder</option></select></label><label>Transport route<input name="transport_route" maxlength="150"></label><label><span>School transport</span><select name="transport_required"><option value="false">Not required</option><option value="true">Required</option></select></label></div></fieldset>
 <fieldset><legend>05 · Documents & review</legend><p class="admissions-note">Passport photo is uploaded through the existing secure learner-photo endpoint. Record other documents received here; attach official files later in the authorised documents workspace.</p><label>Documents received / pending<textarea name="documents_pending" rows="2" maxlength="500" placeholder="Birth certificate received; transfer letter pending..."></textarea></label><p class="admissions-note">Review the admission details before saving. Saving creates one learner, their enrollment and applicable fee charges.</p><button type="button" id="zelimuAdmissionReviewV3" class="btn secondary">REVIEW ADMISSION</button><div id="zelimuAdmissionReviewSummaryV3" class="notice" role="status" style="display:none"></div></fieldset>`;
 const submit=form.querySelector('button[type="submit"]');if(submit)form.insertBefore(extra,submit);else form.appendChild(extra);
 extra.querySelector('#zelimuAdmissionReviewV3').addEventListener('click',()=>{
 const d=Object.fromEntries(new FormData(form));const text=[['Learner',[d.first_name,d.middle_name,d.last_name].filter(Boolean).join(' ')],['Admission number',d.admission_no||'Not supplied'],['Assessment number',d.assessment_no||'Not supplied'],['Academic year',form.querySelector('[name="academic_year_id"]')?.selectedOptions?.[0]?.textContent||'Not selected'],['Class',form.querySelector('[name="class_id"]')?.selectedOptions?.[0]?.textContent||'Not selected'],['Guardian',[d.guardian_first_name,d.guardian_last_name].filter(Boolean).join(' ')||'Not supplied'],['Guardian phone',d.guardian_phone||'Not supplied']];
 const box=extra.querySelector('#zelimuAdmissionReviewSummaryV3');box.replaceChildren(...text.map(([k,v])=>{const row=document.createElement('div');const strong=document.createElement('strong');strong.textContent=k+': ';row.append(strong,document.createTextNode(v));return row}));box.style.display='block';
 });
 }

 const heading=form.querySelector('h3');if(heading)heading.textContent='Register new learner · Admissions';
 return workspace;
}
let zelimuCurrentAdmissionApplication=null;
async function zelimuSaveAdmissionApplication(review){
 const form=document.getElementById('learnerForm'),msg=document.getElementById('admAppMessage');if(!form)return;
 const data=Object.fromEntries([...new FormData(form)].filter(([k])=>k!=='passport_photo'));
 try{const url=`/api/people/${sid}/admission-applications`;
 const result=zelimuCurrentAdmissionApplication?await api(url+'/'+zelimuCurrentAdmissionApplication,{method:'PATCH',body:{payload:data,status:review?'PENDING_REVIEW':'DRAFT'}}):await api(url,{method:'POST',body:{...data,submit_for_review:review}});
 zelimuCurrentAdmissionApplication=result.id;msg.textContent=review?'Application submitted for review. Learner has NOT been enrolled.':'Draft saved. Learner has NOT been enrolled.';await zelimuLoadAdmissionApplications();
 }catch(e){msg.textContent=e.message;}
}
async function zelimuLoadAdmissionApplications(){
 const box=document.getElementById('admApplications');if(!box)return;
 try{const rows=await api(`/api/people/${sid}/admission-applications`);box.replaceChildren();
 for(const a of rows){const item=document.createElement('div');item.className='item';const label=document.createElement('span');label.textContent=[a.first_name,a.last_name].filter(Boolean).join(' ')+' · '+(a.admission_no||'No admission number')+' · '+a.status;
 const button=document.createElement('button');button.type='button';button.className='btn secondary';button.textContent=a.status==='CONFIRMED'?'Confirmed':'OPEN APPLICATION';button.disabled=a.status==='CONFIRMED';button.onclick=async()=>{try{const full=await api(`/api/people/${sid}/admission-applications/${a.id}`);const form=document.getElementById('learnerForm');for(const [k,v] of Object.entries(full.payload||{})){const field=form.elements.namedItem(k);if(field&&typeof v==='string'&&field.type!=='file')field.value=v;}zelimuCurrentAdmissionApplication=a.id;document.getElementById('admAppMessage').textContent='Application opened: '+a.status+'. Review details before confirming.';form.scrollIntoView({block:'start'});}catch(e){alert(e.message);}};item.append(label,button);box.appendChild(item);}
 if(!rows.length)box.textContent='No saved applications yet.';
 }catch(e){box.textContent='Unable to load applications: '+e.message;}
}
function zelimuOpenAdmissionsV1(){
 const workspace=zelimuEnsureAdmissionsWorkspace();
 if(!workspace)return;
 if(typeof window.zelimuMountWorkspace==='function'){
   window.zelimuMountWorkspace(workspace);
 }
 showSection('zelimuAdmissionsWorkspaceV2');
 zelimuLoadAdmissionApplications();
 workspace.scrollIntoView({block:'start'});
}
function zelimuUnusedAdmissionsV1(){
 zelimuOpenPeopleMode('admission');
 const form=document.getElementById('learnerForm');
 if(form){form.querySelector('h3').textContent='Register new learner · Admissions';form.scrollIntoView({block:'start'});}
}
async function openPM24(n){
 if(n===3||n===4){
   zelimuOpenPeopleMode(n===3?'teacher':'learner');
   return;
 }
 restoreLearnerFormToPeople();
 if(n===10){showSection('resultsCentre');if(window.ZRC)window.ZRC.open('analytics');return;}
 if(n===12){showSection('resultsCentre');if(window.ZRC)window.ZRC.open('merit');return;}

 const m=PM24[n];if(!m)return;
 enterZelimuModuleView();
 const panel=$('pm24_workspace'),isCommunication=n===15;
 panel?.classList.toggle('pm24-communication-active',isCommunication);
 if(panel)panel.dataset.moduleId=String(n);
 document.querySelectorAll('#navTabs button[data-target^="pm24_"]').forEach(button=>button.classList.toggle('active',button.dataset.target===`pm24_${n}`));
 // Keep the module workspace in the central display, never inside the sidebar.
 if(panel)window.zelimuMountWorkspace?.(panel);
 showSection('pm24_workspace');$('pm24Title').textContent=m[0];$('pm24Pill').textContent=m[1];
 const box=$('pm24Content');box.innerHTML=`${isCommunication?'':`<div class="analytics-panel"><h3>${esc(m[0])}</h3><p class="muted">${esc(m[1])}. This workspace is connected to persistent school records.</p><div class="actions"><button class="btn" id="pm24Refresh">Refresh live data</button>${m[2]&&m[2]!=='owner'&&!PM24DATA[n]?`<button class="btn secondary" id="pm24Detail">Open detailed existing workspace</button>`:''}</div></div>`}<div id="pm24Data" class="analytics-dashboard"><div class="notice">Loading…</div></div>`;
 if(isCommunication)panel?.scrollIntoView({behavior:'auto',block:'start'});
 const refresh=$('pm24Refresh');if(refresh)refresh.onclick=()=>openPM24(n);
 if($('pm24Detail'))$('pm24Detail').onclick=()=>showSection(m[2]);
 if(n===25){ return renderQuickResourceWorkspace(); }
 if(n===26){ return renderQuickClassListWorkspace(); }
 if(n===27){ return renderTeacherControlWorkspace(); }
   if(n===28){
     return renderSchoolFinanceModule();
   }
 if(n===3){const b=document.createElement('button');b.className='btn secondary';b.type='button';b.textContent='OPEN TEACHER SUBJECTS & ASSIGNMENTS';b.onclick=()=>showSection('assign');$('pm24Detail')?.parentElement?.appendChild(b);}
 if(n===4){const b=document.createElement('button');b.className='btn secondary';b.type='button';b.textContent='OPEN CLASS LISTS';b.onclick=()=>showSection('classLists');$('pm24Detail')?.parentElement?.appendChild(b);}

 if(m[2]==='owner'){$('pm24Data').innerHTML=`<div class="notice">Platform Owner controls are in the platform console. Use the school switcher or open the platform console.</div><button class="btn primary" id="openOwnerConsole">OPEN PLATFORM OWNER CONSOLE</button>`;$('openOwnerConsole').onclick=()=>location.href='/owner.html';return;}
 try{
   if(n===9)return renderMarkProgressModule();
   if(n===13){
    await renderAttendanceModule();
    if(state.academicPeriod&&$('attYear')){
     opts($('attYear'),state.years,year=>year.year_label,'Select year');
     $('attYear').value=state.academicPeriod.yearId;
    }
    return;
   }
   if(n===14)return renderDisciplineModule();
   if(n===18)return renderInventoryModule();
   if(n===19)return renderTimetableWorkspace();
   if(n===23)return renderExportModule();
   if(n===24)return renderAuditModule();
   if(n===15)return renderCommunicationModule();
   if(n===16)return renderResourcesModule();
   // Open the real workspace directly on the first click. The old
   // intermediate "Open detailed workspace" button made modules appear
   // empty/inactive and forced users to click twice.
   if(m[2] && m[2]!=='owner'){
     const detailId=m[2], detail=$(detailId);
     if(detail && !detail.classList.contains('role-hidden')){
       showSection(detailId);
       document.querySelectorAll('#navTabs button[data-target^="pm24_"]').forEach(b=>b.classList.remove('active'));
       const sourceBtn=document.querySelector(`#navTabs button[data-target="pm24_${n}"]`);
       sourceBtn?.classList.add('active');
       requestAnimationFrame(()=>detail.scrollIntoView({behavior:'auto',block:'start'}));
     }else{
       box.innerHTML=`<div class="notice"><b>${esc(m[0])}</b> is not available for the current account role.</div>`;
     }
     return;
   }
   const d=await api(`/api/operations/${sid}/overview`);const c=[['Learners',d.learners],['Teachers',d.teachers],['Attendance records',d.attendance?.total||0],['Discipline cases',d.discipline?.total||0],['Inventory items',d.inventory?.items||0],['Timetable entries',d.timetable?.entries||0],['Saved marks',d.marks?.entries||0],['Assessments',d.assessments?.total||0],['Guardians',d.parents?.guardians||0],['Messages',d.communications?.total||0],['Audit events (30d)',d.audit?.events||0]];
   $('pm24Data').innerHTML=`<div class="analytics-kpis">${c.map(x=>`<div class="analytics-kpi"><span>${esc(x[0])}</span><strong>${esc(String(x[1]))}</strong></div>`).join('')}</div><div class="analytics-panel"><h3>Live school status</h3><p>Attendance: ${d.attendance?.present||0} present · ${d.attendance?.absent||0} absent · ${d.attendance?.late||0} late.</p><p>Discipline: ${d.discipline?.open||0} open. Inventory value: ${Number(d.inventory?.value||0).toLocaleString()}. Communication: ${d.communications?.sent||0} sent / ${d.communications?.failed||0} failed.</p></div>`;
 }catch(e){$('pm24Data').innerHTML=`<div class="notice">${esc(e.message)}</div>`;}
}
async function renderMarkProgressModule(){
 const box=$('pm24Data');const years=state.years||[];const defaultY=state.academicPeriod?.yearId||years[0]?.id||'';if(!defaultY){box.innerHTML='<div class="notice">Create an academic year first.</div>';return;}
 let defaultT=state.academicPeriod?.yearId===defaultY?state.academicPeriod.termId:'';try{const ts=state.terms[defaultY]||await terms(defaultY,null);if(!ts.some(term=>String(term.id)===String(defaultT)))defaultT=ts.find(x=>Number(x.term_no)===3)?.id||ts[0]?.id||'';}catch{}
 const classes=roleAllowedClasses(state.classes||[]);
 box.innerHTML=`<div class="analytics-panel"><h3>Mark entry monitoring</h3><div class="grid"><label>Academic year<select id="pm24YearFilter">${years.map(x=>`<option value="${x.id}">${esc(x.year_label)}</option>`).join('')}</select></label><label>Term<select id="pm24TermFilter"></select></label><label>Class<select id="pm24ClassFilter">${classes.map(x=>`<option value="${x.id}">${esc(x.name+' '+(x.stream||''))}</option>`).join('')}</select></label></div><div class="actions" style="margin:12px 0"><button id="pm24ExportProgress" type="button" class="btn secondary" disabled>EXPORT MARK PROGRESS CSV</button></div><div id="pm24MarkProgressTable" class="table-wrap"><div class="notice">Loading mark-entry progress…</div></div></div>`;
 $('pm24YearFilter').value=defaultY;
 if(isClassTeacher&&classes.length)$('pm24ClassFilter').value=classes[0].id;

 let progressRows=[];
 const exportButton=$('pm24ExportProgress');

 exportButton.onclick=()=>{
   if(!progressRows.length)return;

   const columns=[
     ['class_name','Class'],
     ['stream','Stream'],
     ['subject_code','Subject Code'],
     ['subject_name','Subject'],
     ['teacher_name','Subject Teacher'],
     ['assessment_name','Assessment'],
     ['assessment_type','Assessment Type'],
     ['max_mark','Maximum Mark'],
     ['entered','Entered'],
     ['expected','Expected'],
     ['missing','Missing'],
     ['percent','Completion %'],
     ['status','Status']
   ];

   const csvCell=value=>{
     const text=String(value??'');
     return '"'+text.replace(/"/g,'""')+'"';
   };

   const lines=[
     columns.map(c=>csvCell(c[1])).join(','),
     ...progressRows.map(row=>
       columns.map(c=>csvCell(row[c[0]])).join(',')
     )
   ];

   const blob=new Blob(
     ['\uFEFF'+lines.join('\r\n')],
     {type:'text/csv;charset=utf-8'}
   );

   const url=URL.createObjectURL(blob);
   const link=document.createElement('a');
   link.href=url;
   link.download='ZELIMU-mark-entry-progress.csv';
   document.body.appendChild(link);
   link.click();
   link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
 };

 const reload=async()=>{const yv=$('pm24YearFilter').value;const tv=$('pm24TermFilter').value;const cv=$('pm24ClassFilter').value;if(!yv||!tv||!cv)return;const out=$('pm24MarkProgressTable');progressRows=[];exportButton.disabled=true;out.innerHTML='<div class="notice">Loading mark-entry progress…</div>';try{const rows=await api(`/api/operations/${sid}/mark-progress?academic_year_id=${encodeURIComponent(yv)}&term_id=${encodeURIComponent(tv)}&class_id=${encodeURIComponent(cv)}`);progressRows=Array.isArray(rows)?rows:[];exportButton.disabled=!progressRows.length;out.innerHTML=`<table><thead><tr><th>Subject</th><th>Subject Teacher</th><th>Assessment</th><th>Entered</th><th>Expected</th><th>Missing</th><th>Progress</th><th>Status</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.subject_code||x.subject_name||'—')}</td><td>${esc(x.teacher_name||'Not assigned')}</td><td>${esc(x.assessment_name)}</td><td>${x.entered}</td><td>${x.expected}</td><td>${x.missing}</td><td><b>${x.percent}%</b></td><td>${esc(x.status)}</td></tr>`).join('')||'<tr><td colspan="8">No mark-entry records found for this class and term.</td></tr>'}</tbody></table>`;}catch(e){out.innerHTML=`<div class="notice">${esc(e.message)}</div>`;}};
 await terms(defaultY,$('pm24TermFilter'));$('pm24TermFilter').value=defaultT||$('pm24TermFilter').value;
 $('pm24YearFilter').onchange=async()=>{await terms($('pm24YearFilter').value,$('pm24TermFilter'));await reload();};$('pm24TermFilter').onchange=reload;$('pm24ClassFilter').onchange=reload;await reload();
}
async function renderAttendanceModule(){
 const box=$('pm24Data');const classes=roleAllowedClasses(state.classes||[]);const today=new Date().toISOString().slice(0,10);box.innerHTML=`<div class="analytics-panel"><h3>Daily attendance register</h3><div class="grid"><label>Date<input id="attDate" type="date" value="${today}"></label><label>Class<select id="attClass"><option value="">Select class…</option>${classes.map(c=>`<option value="${c.id}">${esc(c.name+' '+(c.stream||''))}</option>`).join('')}</select></label><label>Academic year<select id="attYear"><option value="${state.years?.[0]?.id||''}">${esc(state.years?.[0]?.year_label||'Select year')}</option></select></label></div><div class="card-subsection"><h3>Phone attendance · Scan or search</h3><p class="muted small">Select a class, then scan a learner ID barcode/QR code or enter the admission number. Camera scanning requires HTTPS and browser support. No fingerprints or face images are collected.</p><div class="actions"><input id="attScanCode" aria-label="Admission number or QR code" placeholder="Admission number / QR text" autocomplete="off"><button class="btn secondary" id="attFindLearner" type="button">MARK PRESENT</button><button class="btn secondary" id="attCameraToggle" type="button">START CAMERA</button></div><video id="attCameraVideo" autoplay muted playsinline style="display:none;max-width:100%;width:320px;border-radius:12px;margin-top:8px"></video><div id="attScanMessage" role="status" class="muted small"></div></div><div id="attRows" class="table-wrap"><div class="notice">Select a class.</div></div><button class="btn primary" id="saveAttendance">SAVE ATTENDANCE</button><span id="attMsg" class="muted small"></span></div>`;
 $('attClass').onchange=async()=>{const cls=$('attClass').value;if(!cls)return;$('attRows').innerHTML='<div class="notice">Loading learners…</div>';const ls=(state.learners||[]).filter(x=>String(x.class_id)===String(cls)&&String(x.status||'ACTIVE')==='ACTIVE');$('attRows').innerHTML=`<table><thead><tr><th>#</th><th>Learner</th><th>Admission</th><th>Status</th><th>Reason</th></tr></thead><tbody>${ls.map((l,i)=>`<tr data-id="${l.id}"><td>${i+1}</td><td>${esc([l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' '))}</td><td>${esc(l.admission_no||'—')}</td><td><select class="attStatus"><option>PRESENT</option><option>ABSENT</option><option>LATE</option><option>EXCUSED</option></select></td><td><input class="attReason" placeholder="Optional"></td></tr>`).join('')||'<tr><td colspan="5">No learners in this class.</td></tr>'}</tbody></table>`;};
 let attStream=null,attScanTimer=null,attBusy=false;
 const stopAttCamera=()=>{if(attScanTimer)clearInterval(attScanTimer);attScanTimer=null;if(attStream)attStream.getTracks().forEach(t=>t.stop());attStream=null;const v=$('attCameraVideo');if(v){v.pause();v.srcObject=null;v.style.display='none';}const b=$('attCameraToggle');if(b)b.textContent='START CAMERA';};
 const markAttendanceCode=(raw)=>{const code=String(raw||'').trim();if(!code){$('attScanMessage').textContent='Enter or scan an admission number.';return false;}const cls=$('attClass').value;if(!cls){$('attScanMessage').textContent='Select a class first.';return false;}const learners=(state.learners||[]).filter(l=>String(l.class_id)===String(cls));const matches=learners.filter(l=>String(l.admission_no||'').trim().toLowerCase()===code.toLowerCase()||String(l.id)===code);if(matches.length!==1){$('attScanMessage').textContent=matches.length?'Duplicate admission number. Contact school administration.':'No matching learner in selected class.';return false;}const tr=[...document.querySelectorAll('#attRows tbody tr[data-id]')].find(tr=>tr.dataset.id===String(matches[0].id));if(!tr){$('attScanMessage').textContent='Learner is not in the active attendance register.';return false;}tr.querySelector('.attStatus').value='PRESENT';tr.style.outline='2px solid #16a34a';tr.scrollIntoView({block:'nearest',behavior:'smooth'});$('attScanMessage').textContent='Marked present: '+[matches[0].first_name,matches[0].last_name].filter(Boolean).join(' ')+'. Press SAVE ATTENDANCE to store the register.';$('attScanCode').value='';return true;};
 $('attFindLearner').onclick=()=>markAttendanceCode($('attScanCode').value);
 $('attScanCode').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();markAttendanceCode(e.target.value);}};
 $('attCameraToggle').onclick=async()=>{if(attStream){stopAttCamera();return;}if(!navigator.mediaDevices?.getUserMedia||!('BarcodeDetector' in window)){$('attScanMessage').textContent='This browser does not support camera barcode scanning. Enter the admission number instead.';return;}try{const detector=new BarcodeDetector({formats:['qr_code','code_128','code_39','ean_13']});attStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});const v=$('attCameraVideo');v.srcObject=attStream;v.style.display='block';await v.play();$('attCameraToggle').textContent='STOP CAMERA';attScanTimer=setInterval(async()=>{if(attBusy||!attStream||v.readyState<2||!document.body.contains(v)){if(!document.body.contains(v))stopAttCamera();return;}attBusy=true;try{const found=await detector.detect(v);if(found.length&&markAttendanceCode(found[0].rawValue))stopAttCamera();}catch(e){console.warn('Barcode scan failed',e);}finally{attBusy=false;}},450);}catch(e){stopAttCamera();$('attScanMessage').textContent='Camera unavailable: '+e.message;}};
 $('attClass').addEventListener('change',stopAttCamera);
 $('saveAttendance').onclick=async()=>{const cls=$('attClass').value,y=$('attYear').value;if(!cls||!y)return alert('Select class and academic year.');const rows=[...document.querySelectorAll('#attRows tbody tr[data-id]')].map(tr=>({learner_id:tr.dataset.id,status:tr.querySelector('.attStatus').value,reason:tr.querySelector('.attReason').value}));try{const r=await api(`/api/operations/${sid}/attendance/bulk`,{method:'POST',body:{attendance_date:$('attDate').value,class_id:cls,academic_year_id:y,rows}});$('attMsg').textContent=`Saved ${r.saved} attendance records.`;}catch(e){$('attMsg').textContent=e.message;}};
}
async function renderDisciplineModule(){const box=$('pm24Data');box.innerHTML=`<div class="analytics-panel"><h3>Discipline register</h3><form id="discForm" class="grid"><label>Learner<select name="learner_id" required><option value="">Select learner…</option>${(state.learners||[]).map(l=>`<option value="${l.id}">${esc([l.first_name,l.last_name].filter(Boolean).join(' '))} · ${esc(l.admission_no||'')}</option>`).join('')}</select></label><label>Title<input name="title" required></label><label>Category<input name="category" value="GENERAL"></label><label>Severity<select name="severity"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select></label><label>Description<textarea name="description"></textarea></label><button class="btn primary">RECORD CASE</button></form><div id="discList" class="table-wrap"></div></div>`;const load=async()=>{const d=await api(`/api/operations/${sid}/discipline`);$('discList').innerHTML=`<table><thead><tr><th>Date</th><th>Learner</th><th>Title</th><th>Severity</th><th>Status</th><th>Action</th></tr></thead><tbody>${d.map(x=>`<tr><td>${esc(x.case_date)}</td><td>${esc(x.first_name+' '+x.last_name)}</td><td>${esc(x.title)}</td><td>${esc(x.severity)}</td><td>${esc(x.status)}</td><td>${esc(x.action_taken||'—')}</td></tr>`).join('')||'<tr><td colspan="6">No discipline cases recorded.</td></tr>'}</tbody></table>`};$('discForm').onsubmit=async e=>{e.preventDefault();try{await api(`/api/operations/${sid}/discipline`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();}catch(x){alert(x.message)}};await load();}
async function renderInventoryModule(){const box=$('pm24Data');box.innerHTML=`<div class="analytics-panel"><h3>Inventory / assets register</h3><form id="invForm" class="grid"><label>Asset code<input name="asset_code"></label><label>Item name<input name="name" required></label><label>Category<input name="category" value="GENERAL"></label><label>Quantity<input name="quantity" type="number" step="0.01" value="0"></label><label>Unit cost<input name="unit_cost" type="number" step="0.01" value="0"></label><label>Location<input name="location"></label><button class="btn primary">ADD ASSET</button></form><div id="invList" class="table-wrap"></div></div>`;const load=async()=>{const d=await api(`/api/operations/${sid}/inventory`);$('invList').innerHTML=`<table><thead><tr><th>Code</th><th>Item</th><th>Category</th><th>Qty</th><th>Unit cost</th><th>Location</th><th>Condition</th></tr></thead><tbody>${d.map(x=>`<tr><td>${esc(x.asset_code||'—')}</td><td>${esc(x.name)}</td><td>${esc(x.category)}</td><td>${x.quantity}</td><td>${Number(x.unit_cost).toFixed(2)}</td><td>${esc(x.location||'—')}</td><td>${esc(x.condition_status)}</td></tr>`).join('')||'<tr><td colspan="7">No assets recorded.</td></tr>'}</tbody></table>`};$('invForm').onsubmit=async e=>{e.preventDefault();try{await api(`/api/operations/${sid}/inventory`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();}catch(x){alert(x.message)}};await load();}
async function generateSchoolTimetable(){
 const out=$('ttGeneratorStatus');
 if(!out)return;
 try{
  const yearId=$('ttConfigForm')?.elements.academic_year_id.value||'';
  const termId=$('ttConfigForm')?.elements.term_id.value||'';
  if(!yearId||!termId)throw Error('Select an academic year and term before generating.');
  const requirements=await api(`/api/timetable-config/${sid}/requirements?academic_year_id=${encodeURIComponent(yearId)}&term_id=${encodeURIComponent(termId)}`);
  if(!requirements.length)throw Error('No lesson requirements are saved for this year and term. Add the weekly lesson requirements first.');
  const config=$('ttConfigForm');
  const days=String(config.elements.teaching_days.value||'1,2,3,4,5').split(',').map(x=>Number(x.trim())).filter(x=>Number.isInteger(x)&&x>=1&&x<=7);
  const payload={
   academic_year_id:yearId,term_id:termId,
   settings:{days,periods_per_day:Number($('ttPeriods').value),lesson_minutes:Number($('ttDuration').value),start_time:$('ttStart').value},
   save:$('ttSave').checked,replace:$('ttReplace').checked
  };
  out.textContent=`Generating ${requirements.reduce((sum,r)=>sum+Number(r.lessons_per_week||0),0)} required lessons…`;
  const d=await api(`/api/timetable-generator/${sid}/generate`,{method:'POST',body:payload});
  const classById=new Map((state.classes||[]).map(x=>[String(x.id),x]));
  const subjectById=new Map((state.subjects||[]).map(x=>[String(x.id),x]));
  const teacherById=new Map((state.teachers||[]).map(x=>[String(x.id),x]));
  const daysOfWeek=['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  out.textContent=d.complete
   ?`Complete: ${d.placed}/${d.required} lessons placed${d.saved?' and saved':''} in ${d.attempts} search attempts.`
   :`Incomplete: ${d.placed}/${d.required} lessons placed after ${d.attempts} attempts. ${d.reason||''}`;
  const warnings=(d.soft_warnings||[]).length?`<div class="notice">Preferences not met: ${d.soft_warnings.map(esc).join('<br>')}</div>`:'';
  const unplaced=(d.unscheduled||[]).length?`<div class="notice"><b>Unplaced lessons</b><ul>${d.unscheduled.map(x=>`<li>${esc(classById.get(String(x.class_id))?.name||x.class_id)} · ${esc(subjectById.get(String(x.subject_id))?.name||x.subject_id)} · ${esc(teacherById.get(String(x.teacher_id))?.first_name||x.teacher_id)} #${x.lesson_number}: ${esc(x.reason)}</li>`).join('')}</ul></div>`:'';
  const workloadRows=Object.entries(d.workload||{}).map(([teacherId,load])=>`<tr><td>${esc([teacherById.get(String(teacherId))?.first_name,teacherById.get(String(teacherId))?.last_name].filter(Boolean).join(' ')||teacherId)}</td><td>${load.lessons}</td><td>${load.periods}</td>${daysOfWeek.slice(1).map((_,index)=>`<td>${load.by_day[index+1]||0}</td>`).join('')}</tr>`).join('');
  const workloadTable=workloadRows?`<h4>Scheduled teacher workload</h4><div class="table-wrap"><table><thead><tr><th>Teacher</th><th>Lessons</th><th>Periods</th>${daysOfWeek.slice(1).map(day=>`<th>${day}</th>`).join('')}</tr></thead><tbody>${workloadRows}</tbody></table></div>`:'';
  const classWorkloadRows=Object.entries(d.class_workload||{}).map(([classId,load])=>`<tr><td>${esc([classById.get(String(classId))?.name,classById.get(String(classId))?.stream].filter(Boolean).join(' ')||classId)}</td><td>${load.lessons}</td><td>${load.periods}</td></tr>`).join('');
  const classWorkloadTable=classWorkloadRows?`<h4>Class workload</h4><div class="table-wrap"><table><thead><tr><th>Class</th><th>Lessons</th><th>Periods</th></tr></thead><tbody>${classWorkloadRows}</tbody></table></div>`:'';
  const roomRows=Object.entries(d.room_utilization||{}).map(([room,load])=>`<tr><td>${esc(room)}</td><td>${load.lessons}</td><td>${load.periods}</td></tr>`).join('');
  const roomTable=roomRows?`<h4>Room utilisation</h4><div class="table-wrap"><table><thead><tr><th>Room</th><th>Lessons</th><th>Periods</th></tr></thead><tbody>${roomRows}</tbody></table></div>`:'';
  const integrity=d.hard_constraints?`<div class="notice">${d.hard_constraints.valid?'Hard-constraint check passed.':`Hard-constraint check found ${d.hard_constraints.conflicts.length} conflict(s).`} Soft-preference score: ${d.soft_preference_score===null?'Not applicable':`${d.soft_preference_score}%`}</div>`:'';
  $('ttPreview').innerHTML=`${integrity}${warnings}${unplaced}<table><thead><tr><th>Day</th><th>Time</th><th>Class / stream</th><th>Subject</th><th>Teacher</th><th>Room</th></tr></thead><tbody>${d.scheduled.map(x=>`<tr><td>${daysOfWeek[x.day]||x.day}</td><td>${esc(x.start_time)}–${esc(x.end_time)}</td><td>${esc([classById.get(String(x.class_id))?.name,classById.get(String(x.class_id))?.stream].filter(Boolean).join(' ')||x.class_id)}</td><td>${esc(subjectById.get(String(x.subject_id))?.name||x.subject_id)}</td><td>${esc([teacherById.get(String(x.teacher_id))?.first_name,teacherById.get(String(x.teacher_id))?.last_name].filter(Boolean).join(' ')||x.teacher_id)}</td><td>${esc(x.room||'—')}</td></tr>`).join('')||'<tr><td colspan="6">No placements available.</td></tr>'}</tbody></table>${workloadTable}${classWorkloadTable}${roomTable}`;
  if(d.saved)await renderTimetableWorkspace();
 }catch(e){out.textContent=e.message||String(e);}
}
async function renderTimetableModule(){const box=$('pm24Data');box.innerHTML=`<div class="analytics-panel"><h3>School timetable configuration</h3><form id="ttConfigForm" class="grid"><label>Name<input name="name" placeholder="2026 Term 1" required></label><label>Academic year<select name="academic_year_id">${(state.years||[]).map(y=>`<option value="${y.id}">${esc(y.year_label||y.name||'Academic year')}</option>`).join('')}</select></label><label>Term<select name="term_id">${(state.terms||[]).map(t=>`<option value="${t.id}">${esc(t.term_name||t.name||'Term')}</option>`).join('')}</select></label><label>Start date<input name="effective_start_date" type="date"></label><label>End date<input name="effective_end_date" type="date"></label><label>Teaching days<input name="teaching_days" type="text" value="1,2,3,4,5" placeholder="1,2,3,4,5"></label><label>Periods per day<input name="periods_per_day" type="number" min="1" max="12" value="8"></label><label>Active<input name="is_active" type="checkbox" checked></label><label>Description<textarea name="description" rows="3" placeholder="School timetable description"></textarea></label><button class="btn primary" type="submit">SAVE TIMETABLE CONFIG</button></form><div id="ttConfigStatus" class="muted small"></div></div><div class="analytics-panel"><h3>Automatic Timetable Generator</h3><p>Generate a clash-free weekly schedule. When teacher assignments are loaded, they are used; otherwise generate for the selected class, subject and teacher.</p><div class="grid"><label>Class<select id="ttGenClass">${(state.classes||[]).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><label>Subject<select id="ttGenSubject">${(state.subjects||[]).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label><label>Teacher<select id="ttGenTeacher">${(state.teachers||[]).map(c=>`<option value="${c.id}">${esc(c.first_name+' '+c.last_name)}</option>`).join('')}</select></label><label>Lessons per week<input id="ttWeeklyLessons" type="number" value="5" min="1" max="12"></label><label>Periods per day<input id="ttPeriods" type="number" value="8" min="1" max="12"></label><label>Period minutes<input id="ttDuration" type="number" value="40" min="20" max="120"></label><label>First lesson<input id="ttStart" type="time" value="08:00"></label><label><input id="ttSave" type="checkbox"> Save generated schedule</label><label><input id="ttReplace" type="checkbox"> Replace existing schedule for selected period</label></div><button class="btn primary" type="button" onclick="generateSchoolTimetable()">GENERATE TIMETABLE</button><p id="ttGeneratorStatus" role="status"></p><div class="table-wrap" id="ttPreview"></div></div><div class="analytics-panel"><h3>Timetable register</h3><form id="ttForm" class="grid"><label>Class<select name="class_id" required>${(state.classes||[]).map(c=>`<option value="${c.id}">${esc(c.name+' '+(c.stream||''))}</option>`).join('')}</select></label><label>Subject<select name="subject_id" required>${(state.subjects||[]).map(x=>`<option value="${x.id}">${esc(x.code+' · '+x.name)}</option>`).join('')}</select></label><label>Teacher<select name="teacher_id">${(state.teachers||[]).map(x=>`<option value="${x.id}">${esc(x.first_name+' '+x.last_name)}</option>`).join('')}</select></label><label>Day<select name="day_of_week"><option value="1">Monday</option><option value="2">Tuesday</option><option value="3">Wednesday</option><option value="4">Thursday</option><option value="5">Friday</option><option value="6">Saturday</option></select></label><label>Start<input name="start_time" type="time" required></label><label>End<input name="end_time" type="time" required></label><label>Room<input name="room"></label><button class="btn primary">ADD TIMETABLE ENTRY</button></form><div id="ttList" class="table-wrap"></div></div>`;const loadConfig=async()=>{try{const cfg=await api(`/api/timetable-config/${sid}/config`);const current=(Array.isArray(cfg)&&cfg.length)?cfg[0]:{};if(!current||!Object.keys(current).length)return;const form=$('ttConfigForm');if(form){form.name.value=current.name||'';form.academic_year_id.value=current.academic_year_id||form.academic_year_id.value||'';form.term_id.value=current.term_id||form.term_id.value||'';form.effective_start_date.value=current.effective_start_date?String(current.effective_start_date).slice(0,10):'';form.effective_end_date.value=current.effective_end_date?String(current.effective_end_date).slice(0,10):'';form.teaching_days.value=Array.isArray(current.teaching_days)?current.teaching_days.join(','):form.teaching_days.value||'1,2,3,4,5';form.periods_per_day.value=current.periods_per_day||8;form.description.value=current.description||'';form.is_active.checked=current.is_active!==false;}}catch(e){console.warn('Timetable config load failed',e);}};const load=async()=>{const d=await api(`/api/operations/${sid}/timetable`);$('ttList').innerHTML=`<table><thead><tr><th>Day</th><th>Time</th><th>Class</th><th>Subject</th><th>Teacher</th><th>Room</th></tr></thead><tbody>${d.map(x=>`<tr><td>${['','Mon','Tue','Wed','Thu','Fri','Sat','Sun'][x.day_of_week]}</td><td>${x.start_time}–${x.end_time}</td><td>${esc(x.class_name+' '+(x.stream||''))}</td><td>${esc(x.subject_code||x.subject_name)}</td><td>${esc((x.teacher_first_name||'')+' '+(x.teacher_last_name||''))}</td><td>${esc(x.room||'—')}</td></tr>`).join('')||'<tr><td colspan="6">No timetable entries recorded.</td></tr>'}</tbody></table>`};$('ttConfigForm').onsubmit=async e=>{e.preventDefault();const form=e.target;const fd=Object.fromEntries(new FormData(form));const days=String(fd.teaching_days||'').split(',').map(x=>Number(String(x).trim())).filter(x=>Number.isInteger(x)&&x>=1&&x<=7);const payload={name:fd.name||'Timetable',description:fd.description||'',academic_year_id:fd.academic_year_id||null,term_id:fd.term_id||null,effective_start_date:fd.effective_start_date||null,effective_end_date:fd.effective_end_date||null,teaching_days:days.length?days:[1,2,3,4,5],periods_per_day:Number(fd.periods_per_day||8),is_active:!!form.is_active.checked};try{const saved=await api(`/api/timetable-config/${sid}/config`,{method:'POST',body:payload});$('ttConfigStatus').textContent=`Saved ${saved.name}.`;await load();}catch(x){$('ttConfigStatus').textContent=x.message||String(x);}};$('ttForm').onsubmit=async e=>{e.preventDefault();try{await api(`/api/operations/${sid}/timetable`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});e.target.reset();await load();}catch(x){alert(x.message)}};await loadConfig();await load();}
async function renderTimetableWorkspace(){
 const box=$('pm24Data');
 if(!box)return;
 const canManage=isAdmin||['HEADTEACHER','DEPUTY_HEADTEACHER'].includes(user.role);
 box.innerHTML='<div class="notice">Loading timetable data…</div>';
 try{
  const [data,configResult]=await Promise.all([
   api(`/api/operations/${sid}/timetable/workspace`),
   api(`/api/timetable-config/${sid}/config`).then(value=>({value})).catch(error=>({error}))
  ]);
  if(!data||!Array.isArray(data.classes)||!Array.isArray(data.subjects)||!Array.isArray(data.teachers)||!Array.isArray(data.rooms)||!Array.isArray(data.entries))throw Error('The timetable service returned incomplete school data.');
  Object.assign(state,{classes:data.classes,subjects:data.subjects,teachers:data.teachers,rooms:data.rooms});
  const years=state.years||[],termsList=Object.values(state.terms||{}).flat();
  const currentConfig=configResult.value?.[0]||null;
  const dayLabels=['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const classOptions=data.classes.map(c=>`<option value="${esc(c.id)}">${esc([c.name,c.stream].filter(Boolean).join(' '))}</option>`).join('');
  const subjectOptions=data.subjects.map(s=>`<option value="${esc(s.id)}">${esc([s.code,s.name].filter(Boolean).join(' · '))}</option>`).join('');
  const teacherOptions=data.teachers.map(t=>`<option value="${esc(t.id)}">${esc([t.first_name,t.last_name].filter(Boolean).join(' '))}</option>`).join('');
  const roomOptions=data.rooms.map(r=>`<option value="${esc(r.room_name)}">${esc(`${r.room_name} · ${r.room_type}${r.capacity?` · capacity ${r.capacity}`:''}`)}</option>`).join('');
  const yearOptions=years.map(y=>`<option value="${esc(y.id)}">${esc(y.year_label||y.name||'Academic year')}</option>`).join('');
  const termOptions=termsList.map(t=>`<option value="${esc(t.id)}">${esc(t.name||`Term ${t.term_no||''}`)}</option>`).join('');
  box.innerHTML=`${configResult.error?`<div class="notice">Timetable configuration could not be loaded: ${esc(configResult.error.message)}</div>`:''}
   <div class="analytics-panel"><h3>School timetable configuration</h3>
    <form id="ttConfigForm" class="grid">
     <label>Name<input name="name" placeholder="2026 Term 1" required></label>
     <label>Academic year<select name="academic_year_id"><option value="">Select year…</option>${yearOptions}</select></label>
     <label>Term<select name="term_id"><option value="">Select term…</option>${termOptions}</select></label>
     <label>Start date<input name="effective_start_date" type="date"></label>
     <label>End date<input name="effective_end_date" type="date"></label>
     <label>Teaching days<input name="teaching_days" type="text" value="1,2,3,4,5" placeholder="1,2,3,4,5"></label>
     <label>Periods per day<input name="periods_per_day" type="number" min="1" max="12" value="8"></label>
     <label>Period start times<input name="period_start_times" placeholder="08:00,08:40,09:20"></label>
     <label>Period end times<input name="period_end_times" placeholder="08:40,09:20,10:00"></label>
     <label class="inline"><input name="is_active" type="checkbox" checked> Active</label>
     <label>Description<textarea name="description" rows="3" placeholder="School timetable description"></textarea></label>
     <button class="btn primary" type="submit" ${!canManage?'disabled':''}>SAVE TIMETABLE CONFIG</button>
    </form><div id="ttConfigStatus" class="muted small" role="status"></div>
   </div>
   <div class="analytics-panel"><h3>Weekly lesson requirements</h3>
    <p>Set the weekly subject load for each class/stream and assigned teacher. Generation uses this saved list for the selected year and term.</p>
    <form id="ttRequirementForm" class="grid">
     <label>Class / stream<select name="class_id" required>${classOptions}</select></label>
     <label>Subject<select name="subject_id" required>${subjectOptions}</select></label>
     <label>Qualified teacher<select name="teacher_id" required><option value="">Select teacher…</option>${teacherOptions}</select></label>
     <label>Lessons per week<input name="lessons_per_week" type="number" min="1" max="30" value="5" required></label>
     <label>Periods per lesson<input name="periods_per_lesson" type="number" min="1" max="3" value="1" required></label>
     <label>Maximum per day<input name="max_per_day" type="number" min="1" max="12" placeholder="No limit"></label>
     <label>Preferred day<select name="preferred_day"><option value="">No preference</option>${dayLabels.slice(1).map((day,i)=>`<option value="${i+1}">${day}</option>`).join('')}</select></label>
     <label>Preferred period<input name="preferred_period" type="number" min="1" max="12" placeholder="No preference"></label>
     <label>Required room / facility<select name="room_requirement"><option value="">No fixed room</option>${roomOptions}</select></label>
     <label class="inline"><input name="hard_preference" type="checkbox"> Treat preferred day/period as required</label>
     <button class="btn primary" type="submit" ${!canManage?'disabled':''}>SAVE / UPDATE REQUIREMENT</button>
    </form>
    <div id="ttRequirementStatus" class="muted small" role="status"></div>
    <div id="ttRequirementsList" class="table-wrap"><div class="notice">Loading lesson requirements…</div></div>
   </div>
   <div class="analytics-panel"><h3>Teacher workload limits</h3>
    <p>These saved limits are hard constraints for generated timetables in the selected academic year and term.</p>
    <form id="ttTeacherLimitForm" class="grid">
     <label>Teacher<select name="teacher_id" required><option value="">Select teacher…</option>${teacherOptions}</select></label>
     <label>Maximum periods per day<input name="max_daily_periods" type="number" min="1" max="12" placeholder="Optional"></label>
     <label>Maximum periods per week<input name="max_weekly_periods" type="number" min="1" max="84" placeholder="Optional"></label>
     <button class="btn primary" type="submit" ${!canManage?'disabled':''}>SAVE WORKLOAD LIMIT</button>
    </form>
    <div id="ttTeacherLimitStatus" class="muted small" role="status"></div>
    <div id="ttTeacherLimitsList" class="table-wrap"><div class="notice">Loading teacher workload limits…</div></div>
   </div>
   <div class="analytics-panel"><h3>Rooms and facilities</h3>
    <form id="ttRoomForm" class="grid">
     <label>Room name<input name="room_name" required placeholder="Science laboratory"></label>
     <label>Room code<input name="room_code" placeholder="LAB-1"></label>
     <label>Room type<select name="room_type"><option>CLASSROOM</option><option>SCIENCE_LAB</option><option>COMPUTER_LAB</option><option>WORKSHOP</option><option>LIBRARY</option><option>HALL</option><option>SPORTS</option><option>ARTS</option><option>OTHER</option></select></label>
     <label>Capacity<input name="capacity" type="number" min="1" placeholder="Optional"></label>
     <label>Equipment / features<input name="features" placeholder="projector, computers"></label>
     <button class="btn primary" type="submit" ${!canManage?'disabled':''}>ADD ROOM / FACILITY</button>
    </form>
    <div id="ttRoomStatus" class="muted small" role="status"></div>
    <div class="table-wrap"><table><thead><tr><th>Room</th><th>Code</th><th>Type</th><th>Capacity</th><th>Features</th></tr></thead><tbody>${data.rooms.map(r=>`<tr><td>${esc(r.room_name)}</td><td>${esc(r.room_code||'—')}</td><td>${esc(r.room_type)}</td><td>${esc(r.capacity||'—')}</td><td>${esc(Array.isArray(r.features)?r.features.join(', '):'')}</td></tr>`).join('')||'<tr><td colspan="5">No rooms or facilities registered.</td></tr>'}</tbody></table></div>
   </div>
   <div class="analytics-panel"><h3>Teacher and room availability</h3>
    <p>Block periods that teachers or facilities cannot use. These are enforced as hard generation constraints.</p>
    <form id="ttUnavailableForm" class="grid">
     <label>Teacher<select name="teacher_id"><option value="">Not a teacher block</option>${teacherOptions}</select></label>
     <label>Room<select name="room_id"><option value="">Not a room block</option>${data.rooms.map(r=>`<option value="${esc(r.id)}">${esc(r.room_name)}</option>`).join('')}</select></label>
     <label>Day<select name="day_of_week">${dayLabels.slice(1).map((day,i)=>`<option value="${i+1}">${day}</option>`).join('')}</select></label>
     <label>Period<input name="period" type="number" min="1" max="12" required></label>
     <label>Reason<input name="reason" placeholder="Optional"></label>
     <button class="btn primary" type="submit" ${!canManage?'disabled':''}>BLOCK PERIOD</button>
    </form>
    <div id="ttUnavailableStatus" class="muted small" role="status"></div>
    <div id="ttUnavailableList" class="table-wrap"><div class="notice">Loading unavailable periods…</div></div>
   </div>
   <div class="analytics-panel"><h3>Automatic timetable generator</h3>
    <p>Generate and preview a school timetable using current classes, subjects and teachers.</p>
    ${!data.classes.length||!data.subjects.length||!data.teachers.length?'<div class="notice">Add at least one active class, subject and teacher before generating a timetable.</div>':''}
    <div class="grid">
     <label>Class<select id="ttGenClass">${classOptions}</select></label>
     <label>Subject<select id="ttGenSubject">${subjectOptions}</select></label>
     <label>Teacher<select id="ttGenTeacher">${teacherOptions}</select></label>
     <label>Lessons per week<input id="ttWeeklyLessons" type="number" value="5" min="1" max="12"></label>
     <label>Periods per day<input id="ttPeriods" type="number" value="${currentConfig?.periods_per_day||8}" min="1" max="12"></label>
     <label>Period minutes<input id="ttDuration" type="number" value="40" min="20" max="120"></label>
     <label>First lesson<input id="ttStart" type="time" value="08:00"></label>
     <label class="inline"><input id="ttSave" type="checkbox"> Save generated schedule</label>
     <label class="inline"><input id="ttReplace" type="checkbox"> Replace existing schedule for selected period</label>
    </div>
    <button class="btn primary" type="button" id="ttGenerate" ${!canManage||!data.classes.length||!data.subjects.length||!data.teachers.length?'disabled':''}>GENERATE TIMETABLE</button>
    <p id="ttGeneratorStatus" role="status"></p><div class="table-wrap" id="ttPreview"></div>
   </div>
   <div class="analytics-panel"><h3>Timetable register</h3>
    <form id="ttForm" class="grid">
     <label>Class<select name="class_id" required>${classOptions}</select></label>
     <label>Subject<select name="subject_id" required>${subjectOptions}</select></label>
     <label>Teacher<select name="teacher_id"><option value="">Unassigned</option>${teacherOptions}</select></label>
     <label>Day<select name="day_of_week">${dayLabels.slice(1).map((day,i)=>`<option value="${i+1}">${day}</option>`).join('')}</select></label>
     <label>Start<input name="start_time" type="time" required></label>
     <label>End<input name="end_time" type="time" required></label>
     <label>Room<select name="room"><option value="">Select room…</option>${roomOptions}</select></label>
     <label class="inline"><input name="is_locked" type="checkbox"> Lock this timetable placement</label>
     <button class="btn primary" type="submit" ${!canManage||!data.classes.length||!data.subjects.length?'disabled':''}>ADD TIMETABLE ENTRY</button>
    </form>
    <div class="actions"><label>View<select id="ttView"><option value="all">All timetable entries</option><option value="class">Class timetable</option><option value="teacher">Teacher timetable</option><option value="room">Room timetable</option></select></label><select id="ttViewEntity" aria-label="Select class, teacher, or room"><option value="">All</option></select><button class="btn secondary" type="button" id="ttExport">DOWNLOAD CSV</button><button class="btn secondary" type="button" id="ttPrint">PRINT VIEW</button><button class="btn primary" type="button" id="ttPublish" ${!canManage?'disabled':''}>PUBLISH TIMETABLE</button></div>
    <div id="ttList" class="table-wrap"></div>
    <div id="ttPublishStatus" class="muted small" role="status"></div>
    <div id="ttVersionList" class="table-wrap"></div>
    <div id="ttVersionSnapshot" class="table-wrap"></div>
   </div>`;
  const configForm=$('ttConfigForm');
  if(currentConfig){
   configForm.elements.name.value=currentConfig.name||'';
   configForm.elements.academic_year_id.value=currentConfig.academic_year_id||'';
   configForm.elements.term_id.value=currentConfig.term_id||'';
   configForm.elements.effective_start_date.value=currentConfig.effective_start_date?String(currentConfig.effective_start_date).slice(0,10):'';
   configForm.elements.effective_end_date.value=currentConfig.effective_end_date?String(currentConfig.effective_end_date).slice(0,10):'';
   configForm.elements.teaching_days.value=Array.isArray(currentConfig.teaching_days)?currentConfig.teaching_days.join(','):'1,2,3,4,5';
   configForm.elements.periods_per_day.value=currentConfig.periods_per_day||8;
   configForm.elements.period_start_times.value=Array.isArray(currentConfig.period_start_times)?currentConfig.period_start_times.join(','):'';
   configForm.elements.period_end_times.value=Array.isArray(currentConfig.period_end_times)?currentConfig.period_end_times.join(','):'';
   configForm.elements.description.value=currentConfig.description||'';
   configForm.elements.is_active.checked=currentConfig.is_active!==false;
  }
  const yearSelect=configForm.elements.academic_year_id,termSelect=configForm.elements.term_id;
  const initialYear=currentConfig?.academic_year_id||years[0]?.id||'';
  if(initialYear)yearSelect.value=initialYear;
  const initialTerms=initialYear?await terms(initialYear,termSelect,true,'Select term…'):[];
  if(currentConfig?.term_id)termSelect.value=currentConfig.term_id;
  else if(initialTerms.length)termSelect.value=initialTerms[0].id;
  const scopeQuery=()=>`academic_year_id=${encodeURIComponent(yearSelect.value||'')}&term_id=${encodeURIComponent(termSelect.value||'')}`;
  const requirementsUrl=()=>`/api/timetable-config/${sid}/requirements?${scopeQuery()}`;
  const unavailableUrl=()=>`/api/timetable-config/${sid}/unavailability?${scopeQuery()}`;
  const limitsUrl=()=>`/api/timetable-config/${sid}/teacher-limits?${scopeQuery()}`;
  const versionsUrl=()=>`/api/operations/${sid}/timetable/versions?${scopeQuery()}`;
  const entriesUrl=()=>`/api/operations/${sid}/timetable/workspace?${scopeQuery()}`;
  let savedRequirements=[];
  let unavailablePeriods=[];
  let teacherLimits=[];
  const renderRequirements=()=>{
   const list=$('ttRequirementsList');
   list.innerHTML=`<table><thead><tr><th>Class / stream</th><th>Subject</th><th>Teacher</th><th>Lessons / week</th><th>Length</th><th>Room</th><th></th></tr></thead><tbody>${savedRequirements.map(r=>`<tr><td>${esc([r.class_name,r.stream].filter(Boolean).join(' '))}</td><td>${esc(r.subject_name)}</td><td>${esc([r.teacher_first_name,r.teacher_last_name].filter(Boolean).join(' '))}</td><td>${r.lessons_per_week}</td><td>${r.periods_per_lesson||1} period(s)</td><td>${esc(r.room_requirement||'—')}</td><td>${canManage?`<button type="button" class="btn mini danger ttRequirementDelete" data-id="${esc(r.id)}">REMOVE</button>`:''}</td></tr>`).join('')||'<tr><td colspan="7">No saved lesson requirements for this academic year and term.</td></tr>'}</tbody></table>`;
  };
  const loadRequirements=async()=>{
   $('ttRequirementsList').innerHTML='<div class="notice">Loading lesson requirements…</div>';
   savedRequirements=await api(requirementsUrl());
   renderRequirements();
  };
  const loadUnavailability=async()=>{
   unavailablePeriods=await api(unavailableUrl());
   $('ttUnavailableList').innerHTML=`<table><thead><tr><th>Entity</th><th>Day</th><th>Period</th><th>Reason</th><th></th></tr></thead><tbody>${unavailablePeriods.map(x=>`<tr><td>${esc(x.teacher_id?[x.teacher_first_name,x.teacher_last_name].filter(Boolean).join(' '):x.room_name||'Unknown')}</td><td>${dayLabels[x.day_of_week]||x.day_of_week}</td><td>${x.period}</td><td>${esc(x.reason||'—')}</td><td>${canManage?`<button type="button" class="btn mini danger ttUnavailableDelete" data-id="${esc(x.id)}">REMOVE</button>`:''}</td></tr>`).join('')||'<tr><td colspan="5">No teacher or room restrictions saved.</td></tr>'}</tbody></table>`;
  };
  const loadTeacherLimits=async()=>{
   teacherLimits=await api(limitsUrl());
   $('ttTeacherLimitsList').innerHTML=`<table><thead><tr><th>Teacher</th><th>Maximum periods / day</th><th>Maximum periods / week</th><th></th></tr></thead><tbody>${teacherLimits.map(limit=>`<tr><td>${esc([limit.teacher_first_name,limit.teacher_last_name].filter(Boolean).join(' '))}</td><td>${esc(limit.max_daily_periods??'—')}</td><td>${esc(limit.max_weekly_periods??'—')}</td><td>${canManage?`<button type="button" class="btn mini danger ttTeacherLimitDelete" data-id="${esc(limit.id)}">REMOVE</button>`:''}</td></tr>`).join('')||'<tr><td colspan="4">No workload limits saved for this year and term.</td></tr>'}</tbody></table>`;
  };
  const loadTimetableVersions=async()=>{
   const versions=await api(versionsUrl());
   $('ttVersionList').innerHTML=`<h4>Published versions</h4><table><thead><tr><th>Version</th><th>Status</th><th>Published</th><th></th></tr></thead><tbody>${versions.map(version=>`<tr><td>Version ${esc(version.version_number)}</td><td>${esc(version.status)}</td><td>${esc(new Date(version.published_at).toLocaleString())}</td><td><button type="button" class="btn mini secondary ttVersionView" data-id="${esc(version.id)}">VIEW SNAPSHOT</button></td></tr>`).join('')||'<tr><td colspan="4">No timetable versions published for this year and term.</td></tr>'}</tbody></table>`;
  };
  $('ttVersionList').onclick=async e=>{
   const button=e.target.closest('.ttVersionView');if(!button)return;
   const snapshotBox=$('ttVersionSnapshot');snapshotBox.textContent='Loading timetable snapshot…';
   try{
    const version=await api(`/api/operations/${sid}/timetable/versions/${encodeURIComponent(button.dataset.id)}`);
    const days=['','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const rows=Array.isArray(version.snapshot)?version.snapshot:[];
    snapshotBox.innerHTML=`<h4>Version ${esc(version.version_number)} · ${esc(version.status)}</h4><table><thead><tr><th>Day</th><th>Time</th><th>Class</th><th>Subject</th><th>Teacher</th><th>Room</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${esc(days[row.day_of_week]||row.day_of_week)}</td><td>${esc(row.start_time)}–${esc(row.end_time)}</td><td>${esc([row.class_name,row.stream].filter(Boolean).join(' '))}</td><td>${esc(row.subject_code||row.subject_name)}</td><td>${esc([row.teacher_first_name,row.teacher_last_name].filter(Boolean).join(' ')||'Unassigned')}</td><td>${esc(row.room||'—')}</td></tr>`).join('')||'<tr><td colspan="6">This version contains no entries.</td></tr>'}</tbody></table>`;
   }catch(error){snapshotBox.innerHTML=`<div class="notice" role="alert">${esc(error.message||String(error))}</div>`;}
  };
  let timetableRows=[];
  const renderEntries=rows=>{
   timetableRows=rows;
   const view=$('ttView'),entity=$('ttViewEntity'),kind=view.value,selected=entity.value;
   const options=kind==='class'?data.classes.map(x=>[x.id,[x.name,x.stream].filter(Boolean).join(' ')]):kind==='teacher'?data.teachers.map(x=>[x.id,[x.first_name,x.last_name].filter(Boolean).join(' ')]):kind==='room'?[...new Set(rows.map(x=>x.room).filter(Boolean))].map(x=>[x,x]):[];
   entity.innerHTML=`<option value="">${kind==='all'?'All':'Select…'}</option>${options.map(([id,label])=>`<option value="${esc(id)}">${esc(label)}</option>`).join('')}`;
   if(options.some(([id])=>String(id)===String(selected)))entity.value=selected;
   const filter=entity.value;
   const visible=rows.filter(x=>kind==='all'||!filter||(kind==='class'&&String(x.class_id)===filter)||(kind==='teacher'&&String(x.teacher_id)===filter)||(kind==='room'&&String(x.room)===filter));
   $('ttList').innerHTML=`<table><thead><tr><th>Day</th><th>Time</th><th>Class / stream</th><th>Subject</th><th>Teacher</th><th>Room</th><th>Placement</th></tr></thead><tbody>${visible.map(x=>`<tr><td>${dayLabels[x.day_of_week]||x.day_of_week}</td><td>${esc(x.start_time)}–${esc(x.end_time)}</td><td>${esc([x.class_name,x.stream].filter(Boolean).join(' '))}</td><td>${esc(x.subject_code||x.subject_name)}</td><td>${esc([x.teacher_first_name,x.teacher_last_name].filter(Boolean).join(' ')||'Unassigned')}</td><td>${esc(x.room||'—')}</td><td>${x.is_locked?'Locked':'Flexible'}${canManage?` <button type="button" class="btn mini secondary ttLock" data-id="${esc(x.id)}" data-locked="${x.is_locked?'true':'false'}">${x.is_locked?'UNLOCK':'LOCK'}</button>`:''}</td></tr>`).join('')||'<tr><td colspan="7">No timetable entries recorded for this selection.</td></tr>'}</tbody></table>`;
  };
  const loadScopedEntries=async()=>{
   const scoped=await api(entriesUrl());
   renderEntries(scoped.entries||[]);
  };
  yearSelect.onchange=async()=>{
   try{const choices=await terms(yearSelect.value,termSelect,true,'Select term…');termSelect.value=choices[0]?.id||'';await Promise.all([loadRequirements(),loadUnavailability(),loadTeacherLimits(),loadScopedEntries(),loadTimetableVersions()]);}
   catch(error){$('ttRequirementStatus').textContent=error.message||String(error);}
  };
  termSelect.onchange=async()=>{
   try{await Promise.all([loadRequirements(),loadUnavailability(),loadTeacherLimits(),loadScopedEntries(),loadTimetableVersions()]);}
   catch(error){$('ttRequirementStatus').textContent=error.message||String(error);}
  };
  await Promise.all([loadRequirements(),loadUnavailability(),loadTeacherLimits(),loadScopedEntries(),loadTimetableVersions()]);
  $('ttRequirementForm').onsubmit=async e=>{
   e.preventDefault();
   const form=e.currentTarget,fd=new FormData(form);
   if(!yearSelect.value||!termSelect.value){$('ttRequirementStatus').textContent='Select an academic year and term first.';return;}
   const payload={academic_year_id:yearSelect.value,term_id:termSelect.value,class_id:fd.get('class_id'),subject_id:fd.get('subject_id'),teacher_id:fd.get('teacher_id'),lessons_per_week:Number(fd.get('lessons_per_week')),periods_per_lesson:Number(fd.get('periods_per_lesson')||1),max_per_day:fd.get('max_per_day')||null,preferred_day:fd.get('preferred_day')||null,preferred_period:fd.get('preferred_period')||null,room_requirement:fd.get('room_requirement')||'',hard_preference:form.elements.hard_preference.checked};
   try{await api(`/api/timetable-config/${sid}/requirements`,{method:'POST',body:payload});$('ttRequirementStatus').textContent='Lesson requirement saved.';await loadRequirements();}
   catch(error){$('ttRequirementStatus').textContent=error.message||String(error);}
  };
  $('ttRequirementsList').onclick=async e=>{
   const button=e.target.closest('.ttRequirementDelete');if(!button)return;
   try{await api(`/api/timetable-config/${sid}/requirements/${encodeURIComponent(button.dataset.id)}`,{method:'DELETE'});await loadRequirements();}
   catch(error){$('ttRequirementStatus').textContent=error.message||String(error);}
  };
  $('ttUnavailableForm').onsubmit=async e=>{
   e.preventDefault();
   const form=e.currentTarget,fd=new FormData(form),teacherId=String(fd.get('teacher_id')||''),roomId=String(fd.get('room_id')||'');
   if(Boolean(teacherId)===Boolean(roomId)){$('ttUnavailableStatus').textContent='Select exactly one teacher or room.';return;}
   if(!yearSelect.value||!termSelect.value){$('ttUnavailableStatus').textContent='Select an academic year and term first.';return;}
   try{await api(`/api/timetable-config/${sid}/unavailability`,{method:'POST',body:{academic_year_id:yearSelect.value,term_id:termSelect.value,teacher_id:teacherId||null,room_id:roomId||null,day_of_week:Number(fd.get('day_of_week')),period:Number(fd.get('period')),reason:fd.get('reason')||''}});$('ttUnavailableStatus').textContent='Unavailable period saved.';await loadUnavailability();}
   catch(error){$('ttUnavailableStatus').textContent=error.message||String(error);}
  };
  $('ttUnavailableList').onclick=async e=>{
   const button=e.target.closest('.ttUnavailableDelete');if(!button)return;
   try{await api(`/api/timetable-config/${sid}/unavailability/${encodeURIComponent(button.dataset.id)}`,{method:'DELETE'});await loadUnavailability();}
   catch(error){$('ttUnavailableStatus').textContent=error.message||String(error);}
  };
  $('ttTeacherLimitForm').onsubmit=async e=>{
   e.preventDefault();
   const form=e.currentTarget,values=Object.fromEntries(new FormData(form));
   if(!yearSelect.value||!termSelect.value){$('ttTeacherLimitStatus').textContent='Select an academic year and term first.';return;}
   if(!values.max_daily_periods&&!values.max_weekly_periods){$('ttTeacherLimitStatus').textContent='Enter at least one workload limit.';return;}
   try{
    await api(`/api/timetable-config/${sid}/teacher-limits`,{method:'POST',body:{academic_year_id:yearSelect.value,term_id:termSelect.value,teacher_id:values.teacher_id,max_daily_periods:values.max_daily_periods||null,max_weekly_periods:values.max_weekly_periods||null}});
    $('ttTeacherLimitStatus').textContent='Teacher workload limit saved.';
    form.reset();await loadTeacherLimits();
   }catch(error){$('ttTeacherLimitStatus').textContent=error.message||String(error);}
  };
  $('ttTeacherLimitsList').onclick=async e=>{
   const button=e.target.closest('.ttTeacherLimitDelete');if(!button)return;
   try{await api(`/api/timetable-config/${sid}/teacher-limits/${encodeURIComponent(button.dataset.id)}`,{method:'DELETE'});await loadTeacherLimits();}
   catch(error){$('ttTeacherLimitStatus').textContent=error.message||String(error);}
  };
  $('ttRoomForm').onsubmit=async e=>{
   e.preventDefault();
   const payload=Object.fromEntries(new FormData(e.currentTarget));
   try{await api(`/api/operations/${sid}/timetable/rooms`,{method:'POST',body:payload});await renderTimetableWorkspace();const status=$('ttRoomStatus');if(status)status.textContent='Room or facility added.';}
   catch(error){$('ttRoomStatus').textContent=error.message||String(error);}
  };
  $('ttView').onchange=()=>renderEntries(timetableRows);
  $('ttViewEntity').onchange=()=>renderEntries(timetableRows);
  $('ttList').onclick=async e=>{
   const button=e.target.closest('.ttLock');if(!button)return;
   try{await api(`/api/operations/${sid}/timetable/${encodeURIComponent(button.dataset.id)}/lock`,{method:'PATCH',body:{is_locked:button.dataset.locked!=='true'}});await loadScopedEntries();}
   catch(error){$('ttGeneratorStatus').textContent=error.message||String(error);}
  };
  $('ttPublish').onclick=async()=>{
   const status=$('ttPublishStatus');
   if(!yearSelect.value||!termSelect.value){status.textContent='Select an academic year and term before publishing.';return;}
   if(!confirm('Publish the current timetable for this academic year and term? A permanent version snapshot will be retained.'))return;
   const button=$('ttPublish');setBusy(button,true,'Publishing…');status.textContent='Validating and publishing the timetable…';
   try{
    const result=await api(`/api/operations/${sid}/timetable/publish`,{method:'POST',body:{academic_year_id:yearSelect.value,term_id:termSelect.value}});
    status.textContent=`Published timetable version ${result.version_number} (${result.entries} entries).`;
    await loadTimetableVersions();
   }catch(error){status.textContent=error.message||String(error);}
   finally{setBusy(button,false);}
  };
  $('ttExport').onclick=()=>{
   const kind=$('ttView').value,filter=$('ttViewEntity').value;
   const rows=timetableRows.filter(x=>kind==='all'||!filter||(kind==='class'&&String(x.class_id)===filter)||(kind==='teacher'&&String(x.teacher_id)===filter)||(kind==='room'&&String(x.room)===filter));
   const columns=[['day_of_week','Day'],['start_time','Start'],['end_time','End'],['class_name','Class'],['stream','Stream'],['subject_name','Subject'],['teacher_first_name','Teacher first name'],['teacher_last_name','Teacher last name'],['room','Room']];
   const quote=value=>`"${String(value??'').replace(/"/g,'""')}"`;
   const csv=[columns.map(x=>quote(x[1])).join(','),...rows.map(row=>columns.map(([key])=>quote(row[key])).join(','))].join('\\r\\n');
   const blob=new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8'}),link=document.createElement('a');
   link.href=URL.createObjectURL(blob);link.download=`timetable-${yearSelect.value||'school'}-${termSelect.value||'all'}.csv`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),4000);
  };
  $('ttPrint').onclick=()=>{
   const popup=window.open('','_blank');if(!popup){$('ttRequirementStatus').textContent='Allow pop-ups to print the timetable.';return;}
   popup.document.write(`<!doctype html><html><head><title>School timetable</title><style>body{font:14px Arial,sans-serif;margin:24px}h1{font-size:20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;text-align:left}th{background:#eee}@media print{body{margin:10mm}}</style></head><body><h1>${esc(currentConfig?.name||'School timetable')}</h1><p>${esc(yearSelect.selectedOptions[0]?.textContent||'')} · ${esc(termSelect.selectedOptions[0]?.textContent||'')}</p>${$('ttList').innerHTML}<script>window.onload=()=>window.print()<\\/script></body></html>`);
   popup.document.close();
  };
  if(currentConfig?.periods_per_day)$('ttPeriods').value=currentConfig.periods_per_day;
  $('ttGenerate').onclick=()=>generateSchoolTimetable();
  configForm.onsubmit=async e=>{
   e.preventDefault();
   const form=e.currentTarget,fd=new FormData(form);
   const days=String(fd.get('teaching_days')||'').split(',').map(x=>Number(x.trim())).filter(x=>Number.isInteger(x)&&x>=1&&x<=7);
   const times=name=>String(fd.get(name)||'').split(',').map(x=>x.trim()).filter(Boolean);
   const payload={name:String(fd.get('name')||'').trim(),description:String(fd.get('description')||''),academic_year_id:fd.get('academic_year_id')||null,term_id:fd.get('term_id')||null,effective_start_date:fd.get('effective_start_date')||null,effective_end_date:fd.get('effective_end_date')||null,teaching_days:days.length?days:[1,2,3,4,5],periods_per_day:Number(fd.get('periods_per_day')||8),period_start_times:times('period_start_times'),period_end_times:times('period_end_times'),is_active:form.elements.is_active.checked};
   try{const saved=await api(`/api/timetable-config/${sid}/config`,{method:'POST',body:payload});await renderTimetableWorkspace();const status=$('ttConfigStatus');if(status)status.textContent=`Saved ${saved.name}.`;}
   catch(error){$('ttConfigStatus').textContent=error.message||String(error);}
  };
  $('ttForm').onsubmit=async e=>{
   e.preventDefault();
   try{const form=e.currentTarget,entry=Object.fromEntries(new FormData(form));entry.is_locked=form.elements.is_locked.checked;entry.academic_year_id=yearSelect.value||null;entry.term_id=termSelect.value||null;await api(`/api/operations/${sid}/timetable`,{method:'POST',body:entry});await renderTimetableWorkspace();const status=$('ttGeneratorStatus');if(status)status.textContent='Timetable entry added.';}
   catch(error){const status=$('ttGeneratorStatus');if(status)status.textContent=error.message||String(error);}
  };
 }catch(error){
  box.innerHTML=`<div class="notice">Unable to load timetable data: ${esc(error.message||String(error))}</div><button type="button" class="btn secondary" id="ttRetry">RETRY</button>`;
  $('ttRetry').onclick=()=>renderTimetableWorkspace();
 }
}
async function renderExportModule(){const d=await api(`/api/operations/${sid}/export/summary`);$('pm24Data').innerHTML=`<div class="analytics-kpis"><div class="analytics-kpi"><span>Learners</span><strong>${d.learners.length}</strong></div><div class="analytics-kpi"><span>Teachers</span><strong>${d.teachers.length}</strong></div><div class="analytics-kpi"><span>Classes</span><strong>${d.classes.length}</strong></div><div class="analytics-kpi"><span>Subjects</span><strong>${d.subjects.length}</strong></div></div><div class="notice">This export is scoped to the selected school and contains the connected academic/people/assignment dataset.</div><button class="btn primary" id="downloadSchoolExport">DOWNLOAD SCHOOL EXPORT (JSON)</button>`;$('downloadSchoolExport').onclick=()=>{const blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`ZELIMU-CBC-${String(d.school?.code||'SCHOOL').replace(/[^A-Z0-9_-]/gi,'-')}-EXPORT.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);};}
async function renderAuditModule(){const d=await api(`/api/operations/${sid}/audit`);$('pm24Data').innerHTML=`<div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>${d.map(x=>`<tr><td>${esc(new Date(x.created_at).toLocaleString())}</td><td>${esc(x.email||'—')}</td><td>${esc(x.action)}</td><td>${esc(x.entity_type||'—')}</td><td>${esc(JSON.stringify(x.details||{}))}</td></tr>`).join('')||'<tr><td colspan="5">No audit events recorded.</td></tr>'}</tbody></table></div>`;}
window.zelimuRefreshAssessmentSetup=loadAssessmentClassSubjects;
window.zelimuRefreshVisibleModule=refreshVisibleModule;
window.addEventListener('zelimu:portal-change',schedulePortalRefresh);
window.addEventListener('zelimu:dashboard-data-loaded',()=>loadAssessmentClassSubjects(),{once:true});
document.querySelectorAll('#navTabs button[data-target^="pm24_"]').forEach(b=>b.addEventListener('click',()=>openPM24(Number(b.dataset.target.split('_')[1]))));
document.querySelectorAll('.pm-workflow-link[data-jump]').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.jump;showSection(id);setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'}),40);}));
wireAllCore();load().then(()=>window.dispatchEvent(new CustomEvent('zelimu:dashboard-data-loaded'))).catch(e=>{console.error('Dashboard load error:',e);document.body.insertAdjacentHTML('afterbegin',`<div class="notice" style="margin:10px">Dashboard error: ${e.message}</div>`);});
window.zelimuPortalContext={api,state,user};
})();
