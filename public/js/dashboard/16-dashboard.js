(function(){
  'use strict';
  function schoolId(){
    try{
      const params=new URLSearchParams(location.search);
      if(params.get('school_id'))return params.get('school_id');
      const user=JSON.parse(localStorage.getItem('user')||'null');
      return user&&user.school_id?String(user.school_id):'';
    }catch(_){return '';}
  }
  function labelCloseButtons(){
    document.querySelectorAll('.class-delete').forEach(button=>{
      if(button.textContent!=='Close / Archive')button.textContent='Close / Archive';
      button.title='Close this class. It will remain available in historical registers and reports.';
      button.classList.remove('danger');
      button.classList.add('secondary');
    });
    const breakdown=document.getElementById('termExamBreakdownPanel');
    if(breakdown&&!breakdown.dataset.auditWrapped){
      breakdown.dataset.auditWrapped='true';
      breakdown.style.display='block';
      const details=document.createElement('details');
      details.className='card-subsection report-assessment-audit';
      details.innerHTML='<summary>Assessment audit / optional exam breakdown</summary>';
      breakdown.parentNode.insertBefore(details,breakdown);
      details.appendChild(breakdown);
    }
  }
  async function renderClosedClasses(){
    if(document.getElementById('closedClassesManaged')?.dataset.loaded==='true')return;
    const sid=schoolId();
    const box=document.getElementById('classes');
    if(!sid||!box)return;
    const token=localStorage.getItem('token')||'';
    try{
      const response=await fetch(`/api/people/${encodeURIComponent(sid)}/classes/closed`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'});
      if(!response.ok)return;
      const rows=await response.json();
      const managed=document.createElement('div');
      managed.id='closedClassesManaged';
      managed.dataset.loaded='true';
      managed.className='card-subsection';
      managed.innerHTML='<div class="section-title"><h3>Closed / historical classes</h3><span class="pill">Preserved for reports</span></div>'+
        (rows.length?rows.map(row=>`<div class="item"><b>${String(row.name||'Class')} ${String(row.stream||'')}</b> · Closed ${row.closed_at?new Date(row.closed_at).toLocaleString():''}<div class="muted small">${row.closure_reason||''}</div><button type="button" class="btn mini secondary reopen-class" data-class-id="${row.id}">Reopen class</button></div>`).join(''):'<div class="notice">No closed classes.</div>');
      box.appendChild(managed);
    }catch(_){}
  }
  document.addEventListener('DOMContentLoaded',labelCloseButtons);
  document.addEventListener('DOMContentLoaded',renderClosedClasses);
  new MutationObserver(labelCloseButtons).observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('click',async function(event){
    const reopen=event.target.closest&&event.target.closest('.reopen-class');
    if(reopen){
      event.preventDefault();
      event.stopImmediatePropagation();
      const sid=schoolId();
      const reason=prompt('Why is this class being reopened?');
      if(reason===null)return;
      if(!reason.trim())return alert('A reopen reason is required.');
      const token=localStorage.getItem('token')||'';
      try{
        const response=await fetch(`/api/people/${encodeURIComponent(sid)}/classes/${encodeURIComponent(reopen.dataset.classId)}/status`,{
          method:'PATCH',
          headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
          body:JSON.stringify({is_active:true,reason:reason.trim()})
        });
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error||'Unable to reopen class.');
        alert(result.message||'Class reopened.');
        location.reload();
      }catch(error){alert(error.message||'Unable to reopen class.');}
      return;
    }
    const button=event.target.closest&&event.target.closest('.class-delete');
    if(!button)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const sid=schoolId();
    if(!sid)return alert('School context is unavailable.');
    const classId=button.dataset.classId;
    const name=button.dataset.className||'this class';
    const reason=prompt(`Why is ${name} being closed? The closure will be audited.`);
    if(reason===null)return;
    if(!reason.trim())return alert('A closure reason is required.');
    const token=localStorage.getItem('token')||'';
    try{
      const response=await fetch(`/api/people/${encodeURIComponent(sid)}/classes/${encodeURIComponent(classId)}/close`,{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
        body:JSON.stringify({reason:reason.trim()})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok){
        if(result.action==='MOVEMENT_REQUIRED'){
          const count=Array.isArray(result.learners)?result.learners.length:0;
          throw new Error(`${result.error} Learners requiring movement: ${count}.`);
        }
        throw new Error(result.error||'Unable to close class.');
      }
      alert(result.message||'Class closed.');
      location.reload();
    }catch(error){
      alert(error.message||'Unable to close class.');
    }
  },true);
})();
