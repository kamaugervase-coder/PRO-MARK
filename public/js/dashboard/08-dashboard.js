(function(){
  'use strict';

  function updateHeader(){
    const who=document.getElementById('who');
    const caption=document.getElementById('roleCaption');

    if(!who)return;

    try{
      const raw=localStorage.getItem('user');
      if(!raw)return;

      const user=JSON.parse(raw);

      const name=[
        user.first_name,
        user.middle_name,
        user.last_name
      ].filter(Boolean).join(' ').trim();

      const role=String(user.role||'')
        .replace(/_/g,' ')
        .trim();

      if(name){
        who.textContent=name;
      }else if(!who.textContent.trim()){
        who.textContent=role||'Signed-in user';
      }

      if(caption && role){
        caption.textContent=role+' · Secure school portal';
      }
    }catch(e){
      console.warn('ZELIMU header identity unavailable:',e.message);
    }
  }

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',updateHeader,{once:true});
  }else{
    updateHeader();
  }
})();
