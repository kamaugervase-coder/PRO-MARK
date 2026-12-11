(function(){
const {api,state,user}=window.zelimuPortalContext||{};
if(!api||!state||!user)return;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function openPdf(url,reservedPopup=null){const popup=reservedPopup||window.open('about:blank','_blank');if(!popup)throw Error('Allow pop-ups to open the generated PDF.');try{const token=localStorage.getItem('token')||sessionStorage.getItem('token')||localStorage.getItem('pm_token');const r=await fetch(url,{headers:{Authorization:'Bearer '+token}});if(!r.ok){let j=await r.json().catch(()=>({}));throw Error(j.error||'PDF generation failed')}const blob=await r.blob();const u=URL.createObjectURL(blob);popup.location.href=u;setTimeout(()=>URL.revokeObjectURL(u),60000)}catch(error){popup.close();throw error}}
async function downloadPdf(url){const token=localStorage.getItem('token')||sessionStorage.getItem('token')||localStorage.getItem('pm_token');const response=await fetch(url,{headers:{Authorization:'Bearer '+token}});if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'PDF download failed');}const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),link=document.createElement('a'),disposition=response.headers.get('Content-Disposition')||'',match=disposition.match(/filename="([^"]+)"/i);link.href=objectUrl;link.download=match?.[1]||'school-document.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);}
async function fees(){const id=state.schoolId,el=$('feeStructureList');el.textContent='Loading…';try{const d=await api(`/api/finance/${id}/overview`);el.innerHTML='<table><thead><tr><th>Fee item</th><th>Class</th><th>Academic year</th><th>Amount</th><th>Status</th><th>Printable information</th><th>PDF</th></tr></thead><tbody>'+(d.structures||[]).map(f=>`<tr><td>${esc(f.name)}</td><td>${esc([f.class_name,f.stream].filter(Boolean).join(' ')||'Not specified')}</td><td>${esc(f.year_label||'—')}</td><td>KES ${Number(f.amount).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2})}</td><td>${f.is_active?'Active':'Archived'}</td><td>${esc(f.print_notes||'—')}</td><td><button class="btn secondary" data-fee="${esc(f.id)}">Generate PDF</button></td></tr>`).join('')+'</tbody></table>';if(!d.structures?.length)el.textContent='No fee structures yet. Create one in School Fees & Receipts.'}catch(e){el.textContent=e.message}}
async function certificates(){const id=state.schoolId,el=$('lcList');el.textContent='Loading…';try{const d=await api(`/api/school-documents/${id}/leaving-certificates`);const fin={learners:state.learners||[]};zelimuLCFilter();el.innerHTML='<table><thead><tr><th>Certificate</th><th>Learner</th><th>Leaving date</th><th>PDF</th></tr></thead><tbody>'+d.map(r=>`<tr><td>${esc(r.data.certificate_number)}</td><td>${esc([r.first_name,r.middle_name,r.last_name].filter(Boolean).join(' '))}</td><td>${esc(r.data.leaving_date)}</td><td><button class="btn secondary" data-certificate="${esc(r.id)}">Open PDF</button></td></tr>`).join('')+'</tbody></table>';if(!d.length)el.textContent='No certificates issued yet.'}catch(e){el.textContent=e.message}}
const dcRoleCanDraft=['SCHOOL_ADMIN','ADMIN','HEADTEACHER','DEPUTY_HEADTEACHER'].includes(user.role);
const dcRoleCanIssue=['SCHOOL_ADMIN','ADMIN','HEADTEACHER'].includes(user.role);
function dcLearnerFilter(){
 const classSelect=$('dcClass'),search=$('dcLearnerSearch'),learnerSelect=$('dcLearner');
 if(!classSelect||!search||!learnerSelect)return;
 const classes=Array.isArray(state.classes)?state.classes:[];
 const learners=Array.isArray(state.learners)?state.learners:[];
 const className=cl=>[cl.name||cl.class_name||cl.level_name||'Class',cl.stream||''].filter(Boolean).join(' ');
 const previousClass=classSelect.value;
 classSelect.replaceChildren(new Option('All classes',''),...classes.filter(cl=>cl.id).map(cl=>new Option(className(cl),cl.id)));
 if(classes.some(cl=>String(cl.id)===previousClass))classSelect.value=previousClass;
 const classId=classSelect.value,query=search.value.trim().toLocaleLowerCase();
 const matches=learners.filter(l=>l.is_active!==false&&String(l.status||'ACTIVE').toUpperCase()!=='INACTIVE')
  .filter(l=>!classId||String(l.enrollment_class_id||l.class_id||'')===classId)
  .filter(l=>!query||[l.first_name,l.middle_name,l.last_name,l.admission_no].some(v=>String(v||'').toLocaleLowerCase().includes(query)));
 const previous=learnerSelect.value;
 learnerSelect.replaceChildren(new Option('Select learner',''),...matches.slice(0,100).map(l=>new Option(`${[l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ')} (${l.admission_no||'—'})`,l.id)));
 if(matches.some(l=>String(l.id)===previous))learnerSelect.value=previous;
 const bulk=$('dcBulkLearners');
 if(bulk){
  const selected=new Set([...bulk.selectedOptions].map(option=>option.value));
  bulk.replaceChildren(...matches.slice(0,100).map(l=>new Option(`${[l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ')} (${l.admission_no||'—'})`,l.id)));
  [...bulk.options].forEach(option=>{option.selected=selected.has(option.value);});
 }
 if(matches.length>100)learnerSelect.setAttribute('aria-label',`${matches.length} matches; narrow by class or search`);
}
const dcFallbackTemplates={
 ID_CARD:[{id:'classic',name:'Classic School ID',description:'Navy and gold with a formal school header.'},{id:'modern',name:'Modern Color-Block',description:'Clean blue-and-white ID with a large portrait.'},{id:'academic',name:'Academic Crest',description:'Formal navy panels and a gold identification ribbon.'}],
 CERTIFICATE:[{id:'classic',name:'Classic Formal',description:'Navy and gold decorative frame.'},{id:'modern',name:'Modern Clean',description:'Contemporary white and blue layout.'},{id:'academic',name:'Academic Honour',description:'Ceremonial crest and academic award styling.'},{id:'subject-champion',name:'Subject Champion',description:'Royal-blue subject award with a gold medal.'},{id:'most-improved',name:'Most Improved Learner',description:'Navy and gold recognition with an achievement star.'},{id:'sports-achievement',name:'Sports Achievement',description:'Green-and-gold sporting award with trophy accents.'},{id:'participation',name:'Certificate of Participation',description:'Navy, purple and gold co-curricular design.'}]
};
function dcRenderTemplateGallery(type,options,selected,galleryId,selectId){
 const gallery=$(galleryId),select=$(selectId);if(!gallery||!select)return;
 select.replaceChildren(...options.map(option=>new Option(option.name,option.id)));
 select.value=selected;
 gallery.innerHTML=options.map(option=>{
  const active=option.id===selected?' is-selected':'';
  return `<button type="button" class="dc-template-choice${active}" data-doc-template="${esc(type)}" data-template-id="${esc(option.id)}" aria-pressed="${option.id===selected}"><span class="dc-thumb ${type==='CERTIFICATE'?'certificate ':''}${esc(option.id)}"><i class="crest"></i><i class="photo"></i><i class="line"></i><i class="line second"></i><i class="line third"></i><i class="line fourth"></i></span><strong>${esc(option.name)}</strong><small>${esc(option.description)}</small><span class="dc-selected-label">SELECTED</span></button>`;
 }).join('');
}
async function dcLoadTemplatePreference(type,category='DEFAULT'){
 const selectId=type==='ID_CARD'?'dcIdTemplate':'dcCertificateTemplate';
 const galleryId=type==='ID_CARD'?'dcIdTemplateGallery':'dcCertificateTemplateGallery';
 try{
  const query=new URLSearchParams({document_type:type,category});
  const result=await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/templates?${query}`);
  dcRenderTemplateGallery(type,result.templates,result.selected,galleryId,selectId);
 }catch(error){
  dcRenderTemplateGallery(type,dcFallbackTemplates[type],dcFallbackTemplates[type][0].id,galleryId,selectId);
  const status=type==='ID_CARD'?'dcIdStatus':'dcCertificateMessage';
  const message=`Saved school defaults unavailable: ${error.message}`;
  if($(status))$(status).textContent=message;
 }
}
function dcUpdateTemplateGallery(type){
 const galleryId=type==='ID_CARD'?'dcIdTemplateGallery':'dcCertificateTemplateGallery';
 const selectId=type==='ID_CARD'?'dcIdTemplate':'dcCertificateTemplate';
 const selected=$(selectId)?.value;
 $(galleryId)?.querySelectorAll('[data-template-id]').forEach(button=>{
  const active=button.dataset.templateId===selected;
  button.classList.toggle('is-selected',active);button.setAttribute('aria-pressed',String(active));
 });
}
async function dcSaveTemplatePreference(type,category='DEFAULT'){
 const selectId=type==='ID_CARD'?'dcIdTemplate':'dcCertificateTemplate';
 const status=$(type==='ID_CARD'?'dcIdStatus':'dcCertificateMessage');
 try{
  await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/templates`,{method:'PUT',body:{document_type:type,category,template_id:$(selectId).value}});
  status.textContent='School-specific design default saved.';
 }catch(error){status.textContent=error.message;}
}
async function dcLoadPdfPreview(url,frameId,emptyId,statusId){
 const frame=$(frameId),empty=$(emptyId),status=$(statusId);
 if(!frame||!empty)return;
 try{
  status&&(status.textContent='Generating document preview…');
  const token=localStorage.getItem('token')||sessionStorage.getItem('token')||localStorage.getItem('pm_token');
  const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'Unable to generate document preview.');}
  const blob=await response.blob(),nextUrl=URL.createObjectURL(blob),previousUrl=frame.dataset.objectUrl;
  frame.onload=()=>{if(previousUrl)URL.revokeObjectURL(previousUrl);};
  frame.dataset.objectUrl=nextUrl;frame.src=nextUrl;frame.hidden=false;empty.hidden=true;
  status&&(status.textContent='Preview uses the selected learner and print-ready PDF template.');
 }catch(error){status&&(status.textContent=error.message);throw error;}
}
function dcIdPreviewUrl(download=false,cardId=null){
 const type=$('dcIdPersonType')?.value||'LEARNER';
 const personId=type==='STAFF'?$('dcStaff')?.value:$('dcLearner')?.value;
 if(!personId)return null;
 const query=new URLSearchParams({template:$('dcIdTemplate').value,side:$('dcIdSides')?.value||'front'});
 if($('dcIdYear')?.value)query.set('academic_year_id',$('dcIdYear').value);
 if($('dcIdValidFrom')?.value)query.set('valid_from',$('dcIdValidFrom').value);
 if($('dcIdValidUntil')?.value)query.set('valid_until',$('dcIdValidUntil').value);
 if(download)query.set('download','1');
 if(cardId)query.set('card_id',cardId);
 const route=type==='STAFF'?`staff/${encodeURIComponent(personId)}`:`learners/${encodeURIComponent(personId)}`;
 return `/api/school-certificates/${encodeURIComponent(state.schoolId)}/${route}/id-card.pdf?${query}`;
}
async function dcRefreshIdPreview(){
 const type=$('dcIdPersonType')?.value||'LEARNER';
 const personId=type==='STAFF'?$('dcStaff')?.value:$('dcLearner')?.value,status=$('dcIdStatus');
 if(!personId){$('dcIdPreview').hidden=true;$('dcIdPreviewEmpty').hidden=false;return;}
 const person=(type==='STAFF'?(state.teachers||[]):(state.learners||[])).find(item=>String(item.id)===String(personId));
 if(type==='LEARNER'&&!person?.passport_photo_url)status.textContent='No passport photo is on file. The PDF will show a professional placeholder; add a photo before issuing a physical ID card.';
 try{await dcLoadPdfPreview(dcIdPreviewUrl(), 'dcIdPreview','dcIdPreviewEmpty','dcIdStatus');}
 catch(error){status.textContent=error.message;}
}
async function dcLoadLearnerCardStatus(){
 const type=$('dcIdPersonType')?.value||'LEARNER';
 const personId=type==='STAFF'?$('dcStaff')?.value:$('dcLearner')?.value;
 const recordBox=$('dcIdRecord'),revoke=$('dcIdRevoke');
 const reprint=$('dcIdReprint'),download=$('dcIdDownload'),replace=$('dcIdReplace'),issue=$('dcIdCard');
 window.dcActiveIdCard=null;
 if(!personId){recordBox.textContent='';revoke.hidden=true;reprint.hidden=true;download.hidden=true;replace.hidden=true;issue.hidden=!dcRoleCanIssue;return;}
 try{
  const route=type==='STAFF'?`staff/${encodeURIComponent(personId)}`:`learners/${encodeURIComponent(personId)}`;
  const record=await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/${route}/id-card`);
  if(!record){recordBox.textContent=`No ${type.toLowerCase()} ID card has been issued.`;revoke.hidden=true;reprint.hidden=true;download.hidden=true;replace.hidden=true;issue.hidden=!dcRoleCanIssue;return;}
  window.dcActiveIdCard=record.status==='ACTIVE'?record:null;
  const status=record.effective_status||record.status;
  const active=record.status==='ACTIVE';
  const selected=dcIdOptions();
  const selectionDiffers=active&&(record.template_id!==selected.template_id||
   String(record.valid_from||'')!==String(selected.valid_from||'')||
   String(record.valid_until||'')!==String(selected.valid_until||''));
  recordBox.textContent=`Latest card: ${record.card_reference} · ${status} · Existing design ${record.template_id} · ${new Date(record.issued_at).toLocaleDateString()}${record.valid_from||record.valid_until?` · Valid ${record.valid_from||'any date'} to ${record.valid_until||'no expiry'}`:''}${selectionDiffers?' · Selected design or validity differs; use Replace with selected design to apply it.':''}`;
  issue.hidden=!dcRoleCanIssue||active;
  reprint.hidden=!dcRoleCanIssue||!active;
  download.hidden=!dcRoleCanIssue||!active;
  replace.hidden=!dcRoleCanIssue||!active;
  revoke.hidden=!dcRoleCanIssue||!active;revoke.dataset.cardId=record.id;
 }catch(error){recordBox.textContent=`Unable to load card status: ${error.message}`;revoke.hidden=true;reprint.hidden=true;download.hidden=true;replace.hidden=true;}
}
function dcIdRoute(){
 const type=$('dcIdPersonType')?.value||'LEARNER';
 const personId=type==='STAFF'?$('dcStaff')?.value:$('dcLearner')?.value;
 if(!personId)return null;
 return type==='STAFF'?`staff/${encodeURIComponent(personId)}`:`learners/${encodeURIComponent(personId)}`;
}
function dcIdOptions(){
 return {
  template_id:$('dcIdTemplate').value,
  academic_year_id:$('dcIdYear').value||null,
  valid_from:$('dcIdValidFrom').value||null,
  valid_until:$('dcIdValidUntil').value||null
 };
}
async function dcIdMutation(action,reason=''){
 const route=dcIdRoute();if(!route)throw Error('Select a learner or staff member first.');
 const body=dcIdOptions();
 if(reason)body.reason=reason;
 return api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/${route}/id-card/${action}`,{
  method:'POST',body:action==='reprint'?{}:body
 });
}
async function dcLoadDocumentRegister(){
 const list=$('dcDocumentRegister');if(!list)return;
 list.innerHTML='<div class="notice">Loading issuance register…</div>';
 try{
  const rows=await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/document-register`);
  list.innerHTML=`<table><thead><tr><th>Document reference</th><th>Person</th><th>Document type</th><th>Status</th><th>Issue date</th><th>Actions</th></tr></thead><tbody>${rows.map(row=>{
   const isIdCard=row.document_type.includes('_ID_CARD');
   const canOpen=isIdCard?dcRoleCanIssue&&['ACTIVE','EXPIRED','NOT_YET_VALID'].includes(row.status):true;
   const action=canOpen?`<button class="btn secondary" data-register-action="print" data-url="${esc(row.pdf_url)}">PRINT</button><button class="btn secondary" data-register-action="download" data-url="${esc(row.pdf_url)}">DOWNLOAD</button>`:'—';
   return `<tr><td><b>${esc(row.reference||'—')}</b></td><td>${esc(row.person||'—')}</td><td>${esc(String(row.document_type||'').replaceAll('_',' '))}</td><td>${esc(row.status)}</td><td>${row.issued_at?esc(new Date(row.issued_at).toLocaleDateString()):'—'}</td><td><div class="sf-row-actions">${action}</div></td></tr>`;
  }).join('')||'<tr><td colspan="6">No issued documents are recorded yet.</td></tr>'}</tbody></table>`;
 }catch(error){list.innerHTML=`<div class="notice" role="alert">${esc(error.message)}</div>`;}
}
function dcTermRows(){
 const configured=state.terms||{};
 return Array.isArray(configured)?configured:Object.entries(configured).flatMap(([yearId,rows])=>(Array.isArray(rows)?rows:[]).map(term=>({...term,academic_year_id:term.academic_year_id||yearId})));
}
async function dcUpdateTerms(){
 const form=$('dcCertificateForm'),yearId=form?.elements.namedItem('academic_year_id').value||'';
 const termSelect=form?.elements.namedItem('term_id');if(!termSelect)return;
 if(yearId&&!state.terms[yearId]){
  try{const response=await api(`/api/school/${encodeURIComponent(state.schoolId)}/terms/${encodeURIComponent(yearId)}`);state.terms[yearId]=Array.isArray(response)?response:(Array.isArray(response?.terms)?response.terms:[]);}
  catch(error){$('dcCertificateMessage').textContent=`Unable to load terms for this academic year: ${error.message}`;}
 }
 const previous=termSelect.value,terms=dcTermRows().filter(term=>!yearId||String(term.academic_year_id||'')===yearId);
 termSelect.replaceChildren(new Option('Not specified',''),...terms.map(term=>new Option(term.name||term.term_name||`Term ${term.term_no||''}`,term.id)));
 if(terms.some(term=>String(term.id)===previous))termSelect.value=previous;
}
async function dcUpdateMeritTerms(){
 const yearId=$('dcMeritYear')?.value||'',termSelect=$('dcMeritTerm');if(!termSelect)return;
 termSelect.replaceChildren(new Option('Select term',''));
 if(!yearId)return;
 try{
  const rows=state.terms[yearId]||await api(`/api/school/${encodeURIComponent(state.schoolId)}/terms/${encodeURIComponent(yearId)}`);
  state.terms[yearId]=Array.isArray(rows)?rows:(Array.isArray(rows.terms)?rows.terms:[]);
  termSelect.replaceChildren(new Option('Select term',''),...state.terms[yearId].map(term=>new Option(term.name||`Term ${term.term_no||''}`,term.id)));
  if(state.academicPeriod?.yearId===yearId&&state.academicPeriod.termId)termSelect.value=state.academicPeriod.termId;
 }catch(error){$('dcMeritStatus').textContent=`Unable to load merit terms: ${error.message}`;}
 await dcUpdateMeritAssessments();
}
async function dcUpdateMeritAssessments(){
 const yearId=$('dcMeritYear')?.value,termId=$('dcMeritTerm')?.value,classId=$('dcMeritClass')?.value;
 const subjectId=$('dcMeritSubject')?.value,select=$('dcMeritAssessment');if(!select)return;
 select.replaceChildren(new Option('All configured assessments',''));
 if(!yearId||!termId)return;
 try{
  const rows=await api(`/api/assessments/${encodeURIComponent(state.schoolId)}/${encodeURIComponent(yearId)}/${encodeURIComponent(termId)}`);
  const matching=(Array.isArray(rows)?rows:[]).filter(row=>
   (!classId||!row.class_id||String(row.class_id)===String(classId))&&
   (!subjectId||!row.subject_id||String(row.subject_id)===String(subjectId))
  );
  select.replaceChildren(new Option('All configured assessments',''),...matching.map(row=>new Option(
   `${row.canonical_name||row.name||row.assessment_type}${row.subject_name?` · ${row.subject_name}`:''}`,
   row.id
  )));
 }catch(error){$('dcMeritStatus').textContent=`Unable to load merit assessments: ${error.message}`;}
}
async function dcCreateMeritDrafts(){
 const button=$('dcMeritCreate'),status=$('dcMeritStatus');
 const payload={
  class_id:$('dcMeritClass').value,academic_year_id:$('dcMeritYear').value,
  term_id:$('dcMeritTerm').value,subject_id:$('dcMeritSubject').value||null,
  assessment_id:$('dcMeritAssessment').value||null,top_n:Number($('dcMeritTopN').value||3)
 };
 if(!payload.class_id||!payload.academic_year_id||!payload.term_id){status.textContent='Select an academic year, term and class first.';return;}
 if(!Number.isInteger(payload.top_n)||payload.top_n<1||payload.top_n>20){status.textContent='Choose between 1 and 20 learners.';return;}
 if(!confirm(`Calculate official results and create up to ${payload.top_n} certificate draft(s)? Existing matches will be shown and skipped.`))return;
 button.disabled=true;status.textContent='Checking complete official results…';
 try{
  const result=await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates/bulk-from-merit`,{method:'POST',body:payload});
  const references=(result.existing||[]).map(row=>`${row.certificate_no} (${row.status})`).join(', ');
  status.textContent=`Created ${result.created_count||0} draft(s); skipped ${result.skipped_existing_count||0} existing match(es).${references?` Review: ${references}`:''}`;
  await Promise.all([dcLoadCertificates(),dcLoadDocumentRegister()]);
 }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
}
function dcResetCertificateForm(){
 const form=$('dcCertificateForm');form.reset();form.elements.namedItem('certificate_id').value='';
 $('dcCertificateSave').textContent='SAVE CERTIFICATE DRAFT';$('dcCertificateCancel').hidden=true;dcUpdateTerms();
}
let dcCertificateCurrentPage=1,dcCertificateTotalPages=1,dcCertificateRows=[];
async function dcLoadCertificates(resetPage=true){
 if(resetPage)dcCertificateCurrentPage=1;
 const list=$('dcCertificateList');list.innerHTML='<div class="notice">Loading certificate register…</div>';
 try{
  const query=new URLSearchParams({page:String(dcCertificateCurrentPage),page_size:'25'});
  const filters={status:$('dcCertificateStatus').value,category:$('dcCertificateCategory').value,academic_year_id:$('dcCertificateYear').value,term_id:$('dcCertificateTerm').value,class_id:$('dcCertificateClass').value,search:$('dcCertificateSearch').value.trim()};
  Object.entries(filters).forEach(([key,value])=>{if(value)query.set(key,value);});
  const result=await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates?${query}`);
  const rows=Array.isArray(result)?result:(result.rows||[]);
  dcCertificateRows=rows;
  dcCertificateTotalPages=result.pagination?.pages||1;
  $('dcCertificatePage').textContent=`Page ${result.pagination?.page||1} of ${dcCertificateTotalPages} · ${result.pagination?.total||rows.length} certificate(s)`;
  $('dcCertificatePrevious').disabled=dcCertificateCurrentPage<=1;
  $('dcCertificateNext').disabled=dcCertificateCurrentPage>=dcCertificateTotalPages;
  list.innerHTML=`<table><thead><tr><th>Reference</th><th>Learner</th><th>Certificate</th><th>Academic context</th><th>Template</th><th>Status · issued by</th><th>Actions</th></tr></thead><tbody>${rows.map(row=>{
   const learner=[row.first_name,row.middle_name,row.last_name].filter(Boolean).join(' ');
   const context=[row.year_label,row.term_no?`Term ${row.term_no}`:row.term_name,[row.class_name,row.stream].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
   const edit=dcRoleCanDraft&&row.status==='DRAFT'?`<button class="btn secondary" data-dc-action="edit" data-id="${esc(row.id)}">EDIT DRAFT</button>`:'';
   const issue=dcRoleCanIssue&&row.status==='DRAFT'?`<button class="btn primary" data-dc-action="issue" data-id="${esc(row.id)}">ISSUE</button>`:'';
   const revoke=dcRoleCanIssue&&row.status==='ISSUED'?`<button class="btn danger" data-dc-action="revoke" data-id="${esc(row.id)}">REVOKE</button>`:'';
   const replace=dcRoleCanDraft&&row.status==='REVOKED'&&!row.replacement_certificate_no?`<button class="btn secondary" data-dc-action="replace" data-id="${esc(row.id)}">CREATE REPLACEMENT</button>`:'';
   const pdf=`<button class="btn secondary" data-dc-action="pdf" data-id="${esc(row.id)}">PREVIEW</button><button class="btn secondary" data-dc-action="print" data-id="${esc(row.id)}">PRINT</button><button class="btn secondary" data-dc-action="download" data-id="${esc(row.id)}">DOWNLOAD PDF</button>`;
   return `<tr><td><b>${esc(row.certificate_no)}</b><br><small>${esc(row.admission_no||'')}</small>${row.replaced_certificate_no?`<br><small>Replaces ${esc(row.replaced_certificate_no)}</small>`:''}${row.replacement_certificate_no?`<br><small>Replaced by ${esc(row.replacement_certificate_no)}</small>`:''}</td><td>${esc(learner)}</td><td>${esc(row.title)}<br><small>${esc(row.category.replaceAll('_',' '))} · ${esc(row.achievement_statement)}</small></td><td>${esc(context||'—')}</td><td>${esc(row.template_id||$('dcCertificateTemplate').selectedOptions[0]?.textContent||'Classic Formal')}</td><td><b>${esc(row.status)}</b>${row.issuer_first_name?`<br><small>${esc([row.issuer_first_name,row.issuer_last_name].filter(Boolean).join(' '))}</small>`:''}${row.revocation_reason?`<br><small>${esc(row.revocation_reason)}</small>`:''}</td><td><div class="sf-row-actions">${edit}${issue}${revoke}${replace}${pdf}</div></td></tr>`;
  }).join('')||'<tr><td colspan="7">No academic certificates match these filters.</td></tr>'}</tbody></table>`;
 }catch(error){list.innerHTML=`<div class="notice" role="alert">${esc(error.message)}</div>`;}
}
async function dcInitialize(){
 const yearSelect=$('dcCertificateForm')?.elements.namedItem('academic_year_id');
 if(yearSelect)yearSelect.replaceChildren(new Option('Not specified',''),...(state.years||[]).map(year=>new Option(year.year_label||year.name||'Academic year',year.id)));
 const idYear=$('dcIdYear');
 if(idYear)idYear.replaceChildren(new Option('Current person record',''),...(state.years||[]).map(year=>new Option(year.year_label||year.name||'Academic year',year.id)));
 const staffSelect=$('dcStaff');
 if(staffSelect)staffSelect.replaceChildren(new Option('Select a staff member',''),...(state.teachers||[]).filter(person=>person.id&&person.is_active!==false).map(person=>new Option(`${[person.first_name,person.last_name].filter(Boolean).join(' ')} (${person.staff_no||'Staff'})`,person.id)));
 const certYear=$('dcCertificateYear');
 if(certYear)certYear.replaceChildren(new Option('All years',''),...(state.years||[]).map(year=>new Option(year.year_label||year.name||'Academic year',year.id)));
 if(certYear&&state.academicPeriod?.yearId){
  certYear.value=state.academicPeriod.yearId;
  const certTerm=$('dcCertificateTerm');
  if(certTerm){
   const rows=state.terms[state.academicPeriod.yearId]||await terms(state.academicPeriod.yearId,null);
   certTerm.replaceChildren(new Option('All terms',''),...rows.map(term=>new Option(term.name||`Term ${term.term_no||''}`,term.id)));
   certTerm.value=state.academicPeriod.termId||'';
  }
 }
 await dcUpdateTerms();dcLearnerFilter();
 await dcLoadTemplatePreference('ID_CARD');
 $('dcCertificateDesignCategory').value=$('dcCertificateForm')?.elements.namedItem('category')?.value||'ACADEMIC_ACHIEVEMENT';
 const category=$('dcCertificateDesignCategory').value;
 await dcLoadTemplatePreference('CERTIFICATE',category);
 const classes=Array.isArray(state.classes)?state.classes:[];
 $('dcCertificateClass').replaceChildren(new Option('All classes',''),...classes.filter(row=>row.id).map(row=>new Option(`${row.name||row.class_name||'Class'} ${row.stream||''}`.trim(),row.id)));
 $('dcMeritYear').replaceChildren(new Option('Select academic year',''),...(state.years||[]).map(year=>new Option(year.year_label||year.name||'Academic year',year.id)));
 $('dcMeritClass').replaceChildren(new Option('Select class',''),...classes.filter(row=>row.id).map(row=>new Option(`${row.name||row.class_name||'Class'} ${row.stream||''}`.trim(),row.id)));
 $('dcMeritSubject').replaceChildren(new Option('All subjects',''),...(state.subjects||[]).filter(row=>row.id).map(row=>new Option(row.name||row.subject_name||'Subject',row.id)));
 if(state.academicPeriod?.yearId)$('dcMeritYear').value=state.academicPeriod.yearId;
 if(state.academicPeriod?.classId)$('dcMeritClass').value=state.academicPeriod.classId;
 if($('dcMeritYear').value)await dcUpdateMeritTerms();
 const canSave=['SCHOOL_ADMIN','ADMIN','PLATFORM_OWNER'].includes(String(user.role||'').toUpperCase());
 $('dcIdSaveDefault').hidden=!canSave;$('dcCertificateSaveDefault').hidden=!canSave;
 $('dcIdReplace').hidden=!dcRoleCanIssue;
 $('dcIdReprint').hidden=true;$('dcIdDownload').hidden=true;
 $('dcIdCard').hidden=!dcRoleCanIssue;
 $('dcIdBulkDownload').hidden=!dcRoleCanIssue;
 $('dcIdBulkPdf').hidden=!dcRoleCanIssue;
 $('dcIdRevoke').hidden=true;
 $('dcMeritCreate').hidden=!dcRoleCanDraft;
 if(!dcRoleCanDraft)$('dcCertificateEditor').hidden=true;
}
function zelimuLCFilter(){
 const cl=$('lcClass'),q=$('lcSearch'),sel=$('lcLearner'),msg=$('lcSearchStatus');
 if(!cl||!q||!sel||!msg)return;
 const classes=Array.isArray(state.classes)?state.classes:[];
 const learners=Array.isArray(state.learners)?state.learners:[];
 const classKey=l=>String(l.enrollment_class_id||l.class_id||'');
 const selected=cl.value;
 const classNames=new Map(classes.filter(c=>c.id).map(c=>[String(c.id),[c.name||c.class_name||c.level_name||'Class',c.stream||''].filter(Boolean).join(' ')]));
 learners.forEach(l=>{const k=classKey(l);if(k&&!classNames.has(k))classNames.set(k,l.class_name||'Class');});
 const signature=[...classNames].map(([id,name])=>id+':'+name).join('|');
 if(cl.dataset.classSignature!==signature){
   cl.replaceChildren(new Option('Select grade / class',''),...[...classNames].sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true})).map(([id,name])=>new Option(name,id)));
   cl.dataset.classSignature=signature;
   if(classNames.has(selected))cl.value=selected;
 }
 q.disabled=!cl.value;sel.disabled=!cl.value;
 if(!cl.value){sel.replaceChildren(new Option('Select class first',''));msg.textContent=classNames.size?'Select a class first.':'No configured classes loaded. Refresh school data.';return;}
 const term=q.value.trim().toLocaleLowerCase();
 const matched=learners.filter(l=>classKey(l)===cl.value).filter(l=>!term||[l.first_name,l.middle_name,l.last_name,l.admission_no,l.assessment_no].some(v=>String(v||'').toLocaleLowerCase().includes(term)));
 const previous=sel.value;
 sel.replaceChildren(new Option('Select learner',''),...matched.slice(0,100).map(l=>new Option([l.first_name,l.middle_name,l.last_name].filter(Boolean).join(' ')+' ('+(l.admission_no||'—')+')',l.id)));
 if(matched.some(l=>String(l.id)===previous))sel.value=previous;
 if(!matched.length){
   const unassigned=learners.filter(l=>!classKey(l)).length;
   msg.textContent=unassigned?`No learners matched this class. ${unassigned} learner(s) have no class assignment in the loaded records; check enrollment records.`:'No learners matched this class or search.';
 }else msg.textContent=matched.length>100?`${matched.length} matches; type a name or admission number to narrow results.`:`${matched.length} learner(s) found.`;
}
$('lcClass')?.addEventListener('change',()=>{$('lcSearch').value='';zelimuLCFilter();});
let zelimuLCSearchTimer;
$('lcSearch')?.addEventListener('input',()=>{clearTimeout(zelimuLCSearchTimer);zelimuLCSearchTimer=setTimeout(zelimuLCFilter,160);});
$('dcClass')?.addEventListener('change',dcLearnerFilter);$('dcLearnerSearch')?.addEventListener('input',dcLearnerFilter);
$('dcLearner')?.addEventListener('change',()=>{dcRefreshIdPreview();dcLoadLearnerCardStatus();});
$('dcStaff')?.addEventListener('change',()=>{dcRefreshIdPreview();dcLoadLearnerCardStatus();});
$('dcIdPersonType')?.addEventListener('change',()=>{
 const staff=$('dcIdPersonType').value==='STAFF';
 document.querySelectorAll('#dcIdStudio .dc-learner-control').forEach(control=>{control.hidden=staff;});
 document.querySelectorAll('#dcIdStudio .dc-staff-control').forEach(control=>{control.hidden=!staff;});
 dcRefreshIdPreview();dcLoadLearnerCardStatus();
});
$('dcIdYear')?.addEventListener('change',dcRefreshIdPreview);
$('dcIdValidFrom')?.addEventListener('change',dcRefreshIdPreview);
$('dcIdValidUntil')?.addEventListener('change',dcRefreshIdPreview);
$('dcMeritYear')?.addEventListener('change',dcUpdateMeritTerms);
$('dcMeritTerm')?.addEventListener('change',dcUpdateMeritAssessments);
$('dcMeritClass')?.addEventListener('change',dcUpdateMeritAssessments);
$('dcMeritSubject')?.addEventListener('change',dcUpdateMeritAssessments);
$('dcMeritCreate')?.addEventListener('click',dcCreateMeritDrafts);
$('dcIdTemplate')?.addEventListener('change',()=>{dcUpdateTemplateGallery('ID_CARD');dcRefreshIdPreview();});
$('dcCertificateTemplate')?.addEventListener('change',()=>dcUpdateTemplateGallery('CERTIFICATE'));
$('dcIdTemplateGallery')?.addEventListener('click',event=>{
 const button=event.target.closest('button[data-template-id]');if(!button)return;
 $('dcIdTemplate').value=button.dataset.templateId;dcUpdateTemplateGallery('ID_CARD');dcRefreshIdPreview();
});
$('dcCertificateTemplateGallery')?.addEventListener('click',event=>{
 const button=event.target.closest('button[data-template-id]');if(!button)return;
 $('dcCertificateTemplate').value=button.dataset.templateId;dcUpdateTemplateGallery('CERTIFICATE');
});
$('dcIdSaveDefault')?.addEventListener('click',()=>dcSaveTemplatePreference('ID_CARD'));
$('dcCertificateSaveDefault')?.addEventListener('click',()=>{
 const category=$('dcCertificateDesignCategory')?.value||'DEFAULT';
 dcSaveTemplatePreference('CERTIFICATE',category);
});
$('dcCertificateForm')?.elements.namedItem('category')?.addEventListener('change',event=>{
 $('dcCertificateDesignCategory').value=event.target.value;
 dcLoadTemplatePreference('CERTIFICATE',event.target.value);
});
$('dcCertificateDesignCategory')?.addEventListener('change',event=>dcLoadTemplatePreference('CERTIFICATE',event.target.value));
$('dcCertificateStatus')?.addEventListener('change',()=>dcLoadCertificates());
$('dcCertificateCategory')?.addEventListener('change',()=>dcLoadCertificates());
$('dcCertificateYear')?.addEventListener('change',async event=>{
 const yearId=event.target.value,termSelect=$('dcCertificateTerm');
 termSelect.replaceChildren(new Option('All terms',''));
 if(yearId){
  try{
   const rows=state.terms[yearId]||await api(`/api/school/${encodeURIComponent(state.schoolId)}/terms/${encodeURIComponent(yearId)}`);
   state.terms[yearId]=Array.isArray(rows)?rows:(Array.isArray(rows.terms)?rows.terms:[]);
   termSelect.append(...state.terms[yearId].map(term=>new Option(term.name||`Term ${term.term_no||''}`,term.id)));
  }catch(error){$('dcCertificateMessage').textContent=error.message;}
 }
 dcLoadCertificates();
});
$('dcCertificateTerm')?.addEventListener('change',dcLoadCertificates);
$('dcCertificateClass')?.addEventListener('change',dcLoadCertificates);
$('dcCertificatePrevious')?.addEventListener('click',()=>{if(dcCertificateCurrentPage>1){dcCertificateCurrentPage--;dcLoadCertificates(false);}});
$('dcCertificateNext')?.addEventListener('click',()=>{if(dcCertificateCurrentPage<dcCertificateTotalPages){dcCertificateCurrentPage++;dcLoadCertificates(false);}});
$('dcCertificateSearch')?.addEventListener('input',()=>{
 clearTimeout(window.dcCertificateSearchTimer);
 window.dcCertificateSearchTimer=setTimeout(dcLoadCertificates,250);
});
$('dcCertificateForm')?.elements.namedItem('academic_year_id')?.addEventListener('change',()=>dcUpdateTerms());
$('documentCentre')?.querySelector('.dc-work-area-links a[href="#leavingCertificates"]')?.addEventListener('click',event=>{
 event.preventDefault();
 document.querySelector('#navTabs button[data-target="leavingCertificates"]')?.click();
 setTimeout(()=>document.getElementById('leavingCertificates')?.scrollIntoView({behavior:'smooth',block:'start'}),0);
});
$('dcCertificateCancel')?.addEventListener('click',dcResetCertificateForm);
$('dcCertificateForm')?.addEventListener('submit',async event=>{
 event.preventDefault();const form=event.currentTarget,button=$('dcCertificateSave'),message=$('dcCertificateMessage'),learnerId=$('dcLearner').value;
 if(!learnerId){message.textContent='Select a learner before saving the certificate draft.';return;}
 const values=Object.fromEntries(new FormData(form)),id=values.certificate_id;
 const payload={learner_id:learnerId,category:values.category,title:values.title,achievement_statement:values.achievement_statement,academic_year_id:values.academic_year_id||null,term_id:values.term_id||null,subject_or_activity:values.subject_or_activity||null,achievement_date:values.achievement_date||null,signer_name:values.signer_name||null,signer_title:values.signer_title||null,second_signer_name:values.second_signer_name||null,second_signer_title:values.second_signer_title||null,replaces_certificate_id:values.replaces_certificate_id||null};
 button.disabled=true;message.textContent=id?'Saving draft changes…':'Saving certificate draft…';
 try{await api(id?`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates/${encodeURIComponent(id)}`:`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates`,{method:id?'PATCH':'POST',body:payload});message.textContent=id?'Draft updated.':'Certificate draft saved.';dcResetCertificateForm();await dcLoadCertificates();}
 catch(error){message.textContent=error.message;}finally{button.disabled=false;}
});
$('dcIdCard')?.addEventListener('click',async event=>{
 const type=$('dcIdPersonType').value,status=$('dcIdStatus'),button=event.currentTarget;
 const personId=type==='STAFF' ? $('dcStaff').value : $('dcLearner').value;
 if(!personId){status.textContent=`Select a ${type.toLowerCase()} first.`;return;}
 if(window.dcActiveIdCard){status.textContent='An active card exists. Use Reprint existing or Replace with selected design.';return;}
 const person=(type==='STAFF'?(state.teachers||[]):(state.learners||[])).find(item=>String(item.id)===String(personId));
 if(type==='LEARNER'&&!person?.passport_photo_url&&!confirm('This learner has no passport photo on file. The card will show a placeholder. Continue?'))return;
 if(!confirm(`Issue a new ${type.toLowerCase()} ID card using the selected design and validity dates?`))return;
 const popup=window.open('about:blank','_blank');if(!popup){status.textContent='Allow pop-ups to open the generated PDF.';return;}
 button.disabled=true;status.textContent='Issuing ID card…';
 try{const card=await dcIdMutation('issue');await openPdf(dcIdPreviewUrl(false,card.id),popup);status.textContent='ID card issued. Use your PDF viewer to print.';}
 catch(error){popup.close();status.textContent=error.message;}finally{button.disabled=false;}
 await dcLoadLearnerCardStatus();
});
$('dcIdReprint')?.addEventListener('click',async event=>{
 const button=event.currentTarget,status=$('dcIdStatus');
 if(!window.dcActiveIdCard){status.textContent='No active card is available to reprint.';return;}
 const popup=window.open('about:blank','_blank');if(!popup){status.textContent='Allow pop-ups to open the generated PDF.';return;}
 button.disabled=true;status.textContent='Preparing existing card for reprint…';
 try{const card=await dcIdMutation('reprint');await openPdf(dcIdPreviewUrl(false,card.id),popup);status.textContent='Existing card opened for printing; no card record was created.';}
 catch(error){popup.close();status.textContent=error.message;}finally{button.disabled=false;}
});
$('dcIdDownload')?.addEventListener('click',async event=>{
 const button=event.currentTarget,status=$('dcIdStatus');
 if(!window.dcActiveIdCard){status.textContent='No active card is available to download.';return;}
 button.disabled=true;status.textContent='Preparing existing card download…';
 try{const card=await dcIdMutation('reprint');await downloadPdf(dcIdPreviewUrl(true,card.id));status.textContent='Existing card downloaded.';}
 catch(error){status.textContent=error.message;}finally{button.disabled=false;}
 await dcLoadLearnerCardStatus();
});
$('dcIdReplace')?.addEventListener('click',async event=>{
 const route=dcIdRoute(),status=$('dcIdStatus'),button=event.currentTarget;
 if(!route){status.textContent='Select a learner or staff member first.';return;}
 if(!window.dcActiveIdCard){status.textContent='There is no active card to replace.';return;}
 const reason=prompt('Replace the current active ID card with the selected design. Enter the reason; the previous card will remain in history and no longer verify as valid:');
 if(reason===null)return;
 if(reason.trim().length<4){status.textContent='Enter a replacement reason of at least four characters.';return;}
 button.disabled=true;status.textContent='Replacing ID card…';
 try{
  const card=await dcIdMutation('replace',reason.trim());
  await downloadPdf(dcIdPreviewUrl(true,card.id));status.textContent='Replacement card issued and downloaded.';
 }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
 await dcLoadLearnerCardStatus();
});
$('dcIdRevoke')?.addEventListener('click',async event=>{
 const button=event.currentTarget,cardId=button.dataset.cardId;
 if(!cardId)return;
 const reason=prompt('Revoke the active ID card. Enter the reason:');
 if(reason===null)return;
 if(reason.trim().length<4){$('dcIdRecord').textContent='Enter a revocation reason of at least four characters.';return;}
 button.disabled=true;
 try{
  await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/id-cards/${encodeURIComponent(cardId)}/revoke`,{method:'POST',body:{reason:reason.trim()}});
  $('dcIdRecord').textContent='ID card revoked. Its QR verification will now report that it is invalid.';
  await dcLoadLearnerCardStatus();
 }catch(error){$('dcIdRecord').textContent=error.message;}finally{button.disabled=false;}
});
$('dcIdBulkDownload')?.parentElement?.addEventListener('click',async event=>{
 const button=event.target.closest('button[data-format]');if(!button)return;
 const format=button.dataset.format,status=$('dcIdStatus'),learnerIds=[...$('dcBulkLearners').selectedOptions].map(option=>option.value);
 if(!learnerIds.length){status.textContent='Select one or more learners for bulk card issue.';return;}
 if(learnerIds.length>25){status.textContent='Select no more than 25 learners per ZIP.';return;}
 if(!confirm(`Issue ${learnerIds.length} ID card(s) and download ${format==='zip'?'individual PDFs in a ZIP':'one combined PDF'}?`))return;
 button.disabled=true;status.textContent='Preparing bulk ID cards…';
 try{
  const token=localStorage.getItem('token')||sessionStorage.getItem('token')||localStorage.getItem('pm_token');
  const response=await fetch(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/id-cards/bulk.${format}`,{
   method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({learner_ids:learnerIds,template_id:$('dcIdTemplate').value,academic_year_id:$('dcIdYear').value||null,valid_from:$('dcIdValidFrom').value||null,valid_until:$('dcIdValidUntil').value||null,side:$('dcIdSides').value,issue:true})
  });
  if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'Bulk ID card generation failed.');}
  const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),link=document.createElement('a'),disposition=response.headers.get('Content-Disposition')||'',match=disposition.match(/filename="([^"]+)"/i);
  link.href=objectUrl;link.download=match?.[1]||'learner-id-cards.zip';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
  status.textContent=`Issued and downloaded ${learnerIds.length} ID card(s) as ${format.toUpperCase()}.`;
 }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
});
$('dcCertificateList')?.addEventListener('click',async event=>{
 const button=event.target.closest('button[data-dc-action]');if(!button)return;
 const rowId=button.dataset.id,action=button.dataset.dcAction;
 const row=dcCertificateRows.find(item=>String(item.id)===String(rowId));
 if(!row)return;
 if(action==='edit'){
  const form=$('dcCertificateForm');form.elements.namedItem('certificate_id').value=row.id;form.elements.namedItem('replaces_certificate_id').value=row.replaces_certificate_id||'';form.elements.namedItem('category').value=row.category||'ACADEMIC_ACHIEVEMENT';form.elements.namedItem('title').value=row.title;form.elements.namedItem('achievement_statement').value=row.achievement_statement;form.elements.namedItem('academic_year_id').value=row.academic_year_id||'';form.elements.namedItem('term_id').value=row.term_id||'';form.elements.namedItem('subject_or_activity').value=row.subject_or_activity||'';form.elements.namedItem('achievement_date').value=String(row.achievement_date||'').slice(0,10);form.elements.namedItem('signer_name').value=row.signer_name||'';form.elements.namedItem('signer_title').value=row.signer_title||'';form.elements.namedItem('second_signer_name').value=row.second_signer_name||'';form.elements.namedItem('second_signer_title').value=row.second_signer_title||'';
  const classId=String(state.learners.find(item=>String(item.id)===String(row.learner_id))?.class_id||'');if(classId)$('dcClass').value=classId;
  const learner=state.learners.find(item=>String(item.id)===String(row.learner_id));$('dcLearnerSearch').value=learner?[learner.first_name,learner.last_name,learner.admission_no].filter(Boolean).join(' '):'';
  dcLearnerFilter();$('dcLearner').value=row.learner_id;$('dcCertificateSave').textContent='SAVE DRAFT CHANGES';$('dcCertificateCancel').hidden=false;form.scrollIntoView({behavior:'smooth',block:'center'});return;
 }
 if(action==='replace'){
  const form=$('dcCertificateForm');form.reset();form.elements.namedItem('certificate_id').value='';form.elements.namedItem('replaces_certificate_id').value=row.id;
  form.elements.namedItem('category').value=row.category||'ACADEMIC_ACHIEVEMENT';form.elements.namedItem('title').value=`${row.title} (Replacement)`.slice(0,120);form.elements.namedItem('achievement_statement').value=row.achievement_statement;
  form.elements.namedItem('academic_year_id').value=row.academic_year_id||'';await dcUpdateTerms();form.elements.namedItem('term_id').value=row.term_id||'';
  form.elements.namedItem('subject_or_activity').value=row.subject_or_activity||'';form.elements.namedItem('achievement_date').value=String(row.achievement_date||'').slice(0,10);
  form.elements.namedItem('signer_name').value='';form.elements.namedItem('signer_title').value='';form.elements.namedItem('second_signer_name').value='';form.elements.namedItem('second_signer_title').value='';
  const learner=state.learners.find(item=>String(item.id)===String(row.learner_id));$('dcLearnerSearch').value=learner?[learner.first_name,learner.last_name,learner.admission_no].filter(Boolean).join(' '):'';
  dcLearnerFilter();$('dcLearner').value=row.learner_id;$('dcCertificateSave').textContent='SAVE REPLACEMENT DRAFT';$('dcCertificateCancel').hidden=false;form.scrollIntoView({behavior:'smooth',block:'center'});return;
 }
 if(action==='issue'){
  if(!confirm(`Issue ${row.certificate_no} for ${[row.first_name,row.last_name].filter(Boolean).join(' ')}? Check the learner, title and achievement statement first.`))return;
  button.disabled=true;try{await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates/${encodeURIComponent(rowId)}/issue`,{method:'POST',body:{template_id:$('dcCertificateTemplate').value}});await dcLoadCertificates();}catch(error){alert(error.message);}finally{button.disabled=false;}return;
 }
 if(action==='revoke'){
  const reason=prompt(`Revoke certificate ${row.certificate_no}. Enter the reason:`);if(reason===null)return;if(reason.trim().length<4){alert('Enter a revocation reason of at least four characters.');return;}
  button.disabled=true;try{await api(`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates/${encodeURIComponent(rowId)}/revoke`,{method:'POST',body:{reason:reason.trim()}});await dcLoadCertificates();}catch(error){alert(error.message);}finally{button.disabled=false;}return;
 }
 if(action==='pdf'||action==='print'||action==='download'){
  const query=new URLSearchParams({template:row.template_id||$('dcCertificateTemplate').value});
  if(action==='download')query.set('download','1');
  const url=`/api/school-certificates/${encodeURIComponent(state.schoolId)}/academic-certificates/${encodeURIComponent(rowId)}/pdf?${query}`;
  try{
   if(action==='download')await downloadPdf(url);
   else if(action==='print')await openPdf(url);
   else await dcLoadPdfPreview(url,'dcCertificatePreview','dcCertificatePreviewEmpty','dcCertificateMessage');
  }catch(error){alert(error.message);}
 }
});
$('dcCertificateRefresh')?.addEventListener('click',()=>dcLoadCertificates());
$('dcDocumentRegisterRefresh')?.addEventListener('click',dcLoadDocumentRegister);
$('dcDocumentRegister')?.addEventListener('click',event=>{
 const button=event.target.closest('button[data-register-action]');if(!button)return;
 const url=button.dataset.url;if(!url)return;
 (button.dataset.registerAction==='download'?downloadPdf(url):openPdf(url)).catch(error=>alert(error.message));
});
$('feeStructureReload')?.addEventListener('click',fees);$('lcRefresh')?.addEventListener('click',certificates);
$('feeStructureList')?.addEventListener('click',e=>{const b=e.target.closest('[data-fee]');if(b)openPdf(`/api/school-documents/${state.schoolId}/fee-structures/${b.dataset.fee}/pdf`)});
$('lcList')?.addEventListener('click',e=>{const b=e.target.closest('[data-certificate]');if(b)openPdf(`/api/school-documents/${state.schoolId}/leaving-certificates/${b.dataset.certificate}/pdf`).catch(error=>alert(error.message))});
$('leavingCertificateForm')?.addEventListener('submit',async e=>{e.preventDefault();$('lcMessage').textContent='Issuing…';try{await api(`/api/school-documents/${state.schoolId}/leaving-certificates`,{method:'POST',body:Object.fromEntries(new FormData(e.target))});$('lcMessage').textContent='Certificate issued and saved.';e.target.reset();await certificates()}catch(x){$('lcMessage').textContent=x.message}});
document.querySelectorAll('#navTabs button[data-target="feeStructurePrint"],#navTabs button[data-target="leavingCertificates"],#navTabs button[data-target="documentCentre"]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.target==='feeStructurePrint')fees();else if(b.dataset.target==='leavingCertificates')certificates();else{dcInitialize().then(()=>Promise.all([dcLoadCertificates(),dcLoadDocumentRegister()])).catch(error=>{$('dcCertificateList').textContent=error.message;});}}));
window.zelimuRefreshDocumentCentre=async()=>{await dcInitialize();await Promise.all([dcLoadCertificates(),dcLoadDocumentRegister()]);if(window.dcActiveIdCard)await dcLoadLearnerCardStatus();};
window.zelimuRefreshLeavingCertificates=certificates;
window.zelimuRefreshFeeStructures=fees;
})();
