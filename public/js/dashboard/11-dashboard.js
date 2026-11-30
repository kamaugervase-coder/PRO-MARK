(function(){
  'use strict';

  const $link = id => document.getElementById(id);
  const teacherRoles = [
    'TEACHER','CLASS_TEACHER','SENIOR_TEACHER',
    'HEADTEACHER','DEPUTY_HEADTEACHER'
  ];

  function currentUser(){
    try {
      return typeof user !== 'undefined' ? user :
        JSON.parse(localStorage.getItem('user') || '{}');
    } catch { return {}; }
  }

  function schoolId(){
    return typeof sid !== 'undefined' ? sid :
      (currentUser().school_id || new URLSearchParams(location.search).get('school_id'));
  }

  function adminAccess(){
    return ['SCHOOL_ADMIN','ADMIN','PLATFORM_OWNER']
      .includes(currentUser().role);
  }

  function teacherAccess(){
    return teacherRoles.includes(currentUser().role);
  }

  async function requestApi(path, options={}){
    const method=String(options.method||'GET').toUpperCase();
    const response=await fetch(path,{
      method,
      cache:method==='GET'?'no-store':options.cache,
      headers:{
        'Authorization':'Bearer '+(localStorage.getItem('token')||''),
        'Content-Type':'application/json'
      },
      ...(options.body ? {body:JSON.stringify(options.body)} : {})
    });
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Request failed.');
    return data;
  }

  function showMessage(id,message){
    const box=$link(id);
    if(!box)return;
    box.textContent=message;
    box.style.display='block';
  }

  async function loadTeacherLinkOptions(){
    const select=$link('teacherLinkTeacher');
    if(!select||!adminAccess()||!schoolId())return;

    try{
      const teachers=await requestApi(
        `/api/people/${schoolId()}/teachers`
      );

      select.replaceChildren(new Option('Select teacher',''));

      teachers.filter(t=>t.is_active&&!t.user_id).forEach(t=>{
        select.add(new Option(
          `${t.staff_no||''} - ${t.first_name||''} ${t.last_name||''}`,
          t.id
        ));
      });
    }catch(e){
      showMessage('teacherLinkAdminMessage',e.message);
    }
  }

  async function loadMyTeacherLinkRequests(){
    const box=$link('teacherLinkPendingList');
    if(!box||!teacherAccess()||!schoolId())return;

    try{
      const requests=await requestApi(
        `/api/people/${schoolId()}/teacher-accounts/my-link-requests`
      );

      box.replaceChildren();

      if(!requests.length){
        box.textContent='No pending teacher-account linking requests.';
        return;
      }

      requests.forEach(r=>{
        const item=document.createElement('div');
        item.className='item';

        const title=document.createElement('p');
        title.textContent=
          `${r.first_name||''} ${r.last_name||''} — ${r.staff_no||''}`;

        const button=document.createElement('button');
        button.type='button';
        button.className='btn';
        button.textContent='Confirm My Teacher Account';

        button.addEventListener('click',async()=>{
          if(!confirm(
            'Confirm that this teacher record belongs to you?'
          ))return;

          button.disabled=true;

          try{
            await requestApi(
              `/api/people/${schoolId()}/teacher-accounts/link-requests/${encodeURIComponent(r.id)}/confirm`,
              {method:'POST'}
            );

            alert('Teacher account linked successfully.');
            await loadMyTeacherLinkRequests();
          }catch(e){
            alert(e.message);
            button.disabled=false;
          }
        });

        item.append(title,button);
        box.append(item);
      });
    }catch(e){
      box.textContent=e.message;
    }
  }

  function initializeTeacherLinking(){
    const adminPanel=$link('teacherLinkAdminPanel');
    const teacherPanel=$link('teacherLinkConfirmation');

    if(adminPanel){
      adminPanel.style.display=adminAccess()?'block':'none';
    }

    if(teacherPanel){
      teacherPanel.style.display=teacherAccess()?'block':'none';
    }

    if(adminAccess()){
      loadTeacherLinkOptions();
    }

    if(teacherAccess()){
      loadMyTeacherLinkRequests();
    }

    const form=$link('teacherLinkRequestForm');

    if(form&&!form.dataset.wired){
      form.dataset.wired='true';

      form.addEventListener('submit',async e=>{
        e.preventDefault();
        if(!adminAccess())return;

        const button=form.querySelector('button[type="submit"]');
        button.disabled=true;

        try{
          const values=Object.fromEntries(new FormData(form));

          await requestApi(
            `/api/people/${schoolId()}/teacher-accounts/link-existing`,
            {method:'POST',body:values}
          );

          showMessage(
            'teacherLinkAdminMessage',
            'Link request created. Ask the teacher to sign in and confirm.'
          );

          form.reset();
          await loadTeacherLinkOptions();
        }catch(e){
          showMessage('teacherLinkAdminMessage',e.message);
        }finally{
          button.disabled=false;
        }
      });
    }
  }

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',initializeTeacherLinking);
  }else{
    initializeTeacherLinking();
  }
})();
