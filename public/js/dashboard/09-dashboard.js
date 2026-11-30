(function(){
  function setup(){
    const panel=document.getElementById('passwordPanel');
    if(!panel)return;

    const buttons=[...document.querySelectorAll('button')]
      .filter(b=>b.textContent.trim().toLowerCase().includes('my password'));

    buttons.forEach(button=>{
      button.addEventListener('click',function(e){
        e.preventDefault();
        panel.style.setProperty('display','block','important');
        panel.scrollIntoView({behavior:'smooth',block:'start'});
      });
    });

    if(!document.getElementById('zelimuClosePassword')){
      const close=document.createElement('button');
      close.id='zelimuClosePassword';
      close.type='button';
      close.className='btn secondary';
      close.textContent='Close password settings';
      close.addEventListener('click',()=>{
        panel.style.removeProperty('display');
        panel.style.setProperty('display','none','important');
      });
      panel.prepend(close);
    }
  }

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',setup,{once:true});
  }else{
    setup();
  }
})();
