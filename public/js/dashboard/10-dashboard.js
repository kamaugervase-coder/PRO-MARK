(function(){
  const groups={
    transport:[
      'transport_routes','transport_allocations',
      'transport_trips','transport_maintenance',
      'transport_incidents'
    ],
    boarding:[
      'boarding_rooms','boarding_allocations',
      'boarding_rollcalls','boarding_welfare',
      'boarding_supplies'
    ],
    hr:[
      'hr_leave','hr_training','hr_recruitment',
      'hr_appraisals','hr_documents'
    ]
  };

  function refreshTabs(){
    const container=document.getElementById(
      'zelimuOperationsFunctionTabs'
    );
    const frame=document.getElementById('operationsFrame');

    if(!container||!frame)return;

    const current=frame.dataset.type||'';
    const group=Object.values(groups).find(
      entries=>entries.includes(current)
    );

    container.replaceChildren();
    if(!group)return;

    for(const type of group){
      const original=document.querySelector(
        '#navTabs button[data-operations="'+type+'"]'
      );
      if(!original)continue;

      const button=document.createElement('button');
      button.type='button';
      button.className='btn secondary';
      button.textContent=original.textContent.trim();
      button.style.fontSize='13px';
      button.style.padding='9px 12px';

      if(type===current){
        button.classList.add('active');
        button.setAttribute('aria-current','page');
      }

      button.addEventListener('click',()=>{
        if(original.disabled ||
           original.classList.contains('role-hidden')){
          return;
        }
        original.click();
        refreshTabs();
      });

      container.appendChild(button);
    }
  }

  document.addEventListener('click',event=>{
    if(event.target.closest('#navTabs [data-operations]')){
      queueMicrotask(refreshTabs);
      requestAnimationFrame(refreshTabs);
    }
  });

  window.zelimuRefreshOperationsTabs=refreshTabs;
})();
