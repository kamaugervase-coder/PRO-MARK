(function(){
 const search=document.getElementById('zelimuModuleSearch');
 const clear=document.getElementById('zelimuClearSearch');
 const count=document.getElementById('zelimuModuleCount');
 const nav=document.getElementById('navTabs');
 if(!search||!nav)return;
 function filter(){
  const q=search.value.trim().toLocaleLowerCase();let visible=0;
  nav.querySelectorAll('.pm-module-group').forEach(group=>{
   const title=group.querySelector('h3')?.textContent.toLocaleLowerCase()||'';
   let found=0;
   group.querySelectorAll('button[data-target],a.zelimu-owner-link').forEach(button=>{
    const match=!q||button.textContent.toLocaleLowerCase().includes(q)||title.includes(q);
    button.hidden=!match;if(match)found++;
   });
   const planned=group.classList.contains('zelimu-planned');
   group.hidden=!!q&&!found&&!(planned&&group.textContent.toLocaleLowerCase().includes(q));
   if(!group.hidden)visible+=found;
  });
  count.textContent=q?`${visible} matching modules`:`${visible} available module links`;
 }
 search.addEventListener('input',filter);
 clear.addEventListener('click',()=>{search.value='';filter();search.focus()});
 filter();
})();
