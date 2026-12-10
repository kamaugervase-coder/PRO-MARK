(function(){
function initializeAssessmentHub(){
 const root=document.getElementById('assess');if(!root||root.dataset.zaHub)return;root.dataset.zaHub='1';
 let role='';try{role=String(JSON.parse(localStorage.getItem('user')||'{}').role||'').toUpperCase()}catch{}
 const admin=['PLATFORM_OWNER','SCHOOL_ADMIN','ADMIN'].includes(role);
 const heading=root.querySelector(':scope > .section-title');
 if(!heading)return;
 const setup=document.createElement('div');setup.className='za-pane';setup.id='zaAssessmentSetup';
 Array.from(root.children).forEach(n=>{if(n!==heading)setup.appendChild(n)});
 const hub=document.createElement('div');hub.className='za-hub';hub.id='zaAssessmentHub';
 hub.innerHTML='<div class="ah-head"><div><div class="ah-eyebrow"><span class="ah-dot"></span>SCHOOL MANAGEMENT · ASSESSMENTS · LIVE</div><h3 class="ah-title">Assessment <em>Control Centre</em></h3></div><div class="ah-status"><span class="ah-dot"></span><b>10 WORKSPACES READY</b></div></div><div class="ah-rule"></div><div class="ah-grid"></div><div class="ah-foot"><span><b>ZELIMU CBC · PRO-MARK</b> — ASSESSMENT PIPELINE</span><span>EVERY WORKSPACE ONE TAP AWAY</span></div>';
 root.append(hub,setup);
 const cards=[
 ['Examination Setup','Configure main examinations and optional CATs for every assigned class subject.','setup','Exam Setup','EXAMS · CATs','#38bdf8','setup'],
 ['Class Subjects & Allocation','Open existing academic subjects and teacher/class assignments.','assign','Subjects & Allocation','CLASSES · TEACHERS','#a78bfa','assign'],
 ['Teacher Mark Entry','Open the existing teacher mark-entry workspace (subject to your role).','teacherMarking','Mark Entry','TEACHER DESK','#a3e635','entry'],
 ['Marks Management','Review saved marks and assessment results.','results','Marks Management','REVIEW · EDIT','#22d3ee','marks'],
 ['Examination Control & Approval','Manage deadlines, close mark entry and publish authorised results.','markControl','Exam Control','DEADLINES · APPROVAL','#fbbf24','control'],
 ['Grading Systems','Set CBC grading bands, descriptors and target classes.','gradingSystems','Grading Systems','CBC BANDS','#f472b6','grading'],
 ['Performance Analytics & Merit','Run academic analysis and generate merit lists.','analytics','Analytics & Merit','RANKS · TRENDS','#4ade80','analytics'],
 ['Results Publishing','Preview recipients and publish results to parents.','publishResults','Results Publishing','PARENTS · SMS','#fb923c','publish'],
 ['Report Cards & Results','Generate individual and class report cards.','reports','Report Cards','A4 · PDF','#fb7185','reports'],
 ['Assessment History','Review saved results by academic year, term and class.','results','Assessment History','YEARS · TERMS · CLASSES','#f0c465','history']
 ];
 const icons={
 setup:'<rect x="10" y="14" width="36" height="36" rx="6"/><path d="M10 24h36M20 10v8M36 10v8M18 32h8M18 40h6"/><g class="ah-spin"><circle cx="46" cy="44" r="7" fill="#081226"/><path d="M46 33v4M46 51v4M35 44h4M53 44h4M38.5 36.5l2.8 2.8M50.7 48.7l2.8 2.8M53.5 36.5l-2.8 2.8M41.3 48.7l-2.8 2.8"/></g>',
 assign:'<path class="ah-bob b1" d="M32 10L52 20 32 30 12 20Z"/><path class="ah-bob b2" d="M12 30l20 10 20-10"/><path class="ah-bob b3" d="M12 40l20 10 20-10"/><circle class="ah-twinkle" cx="52" cy="44" r="3"/>',
 entry:'<rect x="12" y="10" width="30" height="42" rx="5"/><path d="M19 20h16M19 28h10"/><path class="ah-draw" d="M19 36h14"/><g class="ah-write"><path d="M40 44l12-12 6 6-12 12-7 1z"/><path d="M49 35l6 6"/></g>',
 marks:'<rect x="10" y="12" width="44" height="40" rx="6"/><path d="M10 24h44M24 24v28M30 32h16M30 42h16"/><circle class="ah-knob k1" cx="36" cy="32" r="3.5" fill="#081226"/><circle class="ah-knob k2" cx="40" cy="42" r="3.5" fill="#081226"/>',
 control:'<circle class="ah-ring" cx="32" cy="30" r="26"/><path d="M32 8l20 8v14c0 14-9 22-20 26C21 52 12 44 12 30V16z"/><path class="ah-draw" d="M23 30l7 7 12-13"/>',
 grading:'<path class="ah-grow g1" d="M14 50V38h10v12"/><path class="ah-grow g2" d="M28 50V28h10v22"/><path class="ah-grow g3" d="M42 50V18h10v32"/><path class="ah-twinkle" d="M52 6l2.2 4.6L59 12l-4.8 1.4L52 18l-2.2-4.6L45 12l4.8-1.4z"/>',
 analytics:'<g class="ah-bob"><path d="M22 10h20v10c0 8-4 12-10 12s-10-4-10-12z"/><path d="M22 12h-8c0 8 4 12 8 12M42 12h8c0 8-4 12-8 12M32 32v6M24 46h16M28 38h8v8"/></g><path class="ah-draw" d="M12 56l10-7 8 4 12-9"/><path class="ah-twinkle" d="M52 44l1.8 3.8 4.2 1-4.2 1.2L52 54l-1.8-4-4.2-1.2 4.2-1z"/>',
 publish:'<g class="ah-bob"><path d="M8 34L56 12 40 54l-8-14z"/><path d="M32 40L56 12"/></g><path class="ah-dash" d="M6 46h10M10 52h8"/>',
 reports:'<rect x="10" y="12" width="44" height="34" rx="6"/><path d="M18 22h20M18 30h14"/><g class="ah-twinkle"><circle cx="44" cy="36" r="6"/><path d="M41 41l-3 10 6-3 6 3-3-10"/></g>',
 history:'<rect x="10" y="12" width="44" height="10" rx="3"/><path d="M14 22v28h36V22M26 30h12"/><g class="ah-twinkle"><circle cx="44" cy="42" r="7" fill="#081226"/><path d="M44 38v4l3 2"/></g>'
 };
 const grid=hub.querySelector('.ah-grid');
 const classTeacherTargets=new Set(['teacherMarking','results','reports','pm24_15','classLists']);
 const teacherTargets=new Set(['teacherMarking']);
 const visibleCards=admin?cards:cards.filter(([, ,target])=>(role==='CLASS_TEACHER'?classTeacherTargets:teacherTargets).has(target));
 setup.hidden=!admin;
 hub.querySelector('.ah-status b').textContent=`${visibleCards.length} WORKSPACES READY`;
 visibleCards.forEach(([name,desc,target,short,tag,hue,icon],i)=>{const b=document.createElement('button');b.type='button';b.className='ah-tile'+(icon==='history'?' ah-wide':'');b.style.setProperty('--c',hue);b.style.setProperty('--d',(i*70)+'ms');b.title=name+' — '+desc;b.innerHTML='<span class="ah-step">'+String(i+1).padStart(2,'0')+'</span><span class="ah-medal"><span class="ah-bubbles"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><svg class="ah-icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[icon]+'</svg></span><span class="ah-name">'+short+'<small>'+tag+'</small></span>';b.addEventListener('click',()=>{
  if(target==='setup'&&!admin)return;
  if(target==='setup'){openPane(target);window.zelimuRefreshAssessmentSetup?.();return;}
  if(target==='teacherMarking' && document.getElementById('teacherMarking')?.classList.contains('teacher-only') && !document.getElementById('teacherMarking')?.offsetParent){alert('Teacher Mark Entry is available to authorised teachers. Administrators can manage marks and assignments in the other workspaces.');return;}
  if(typeof showSection==='function'){showSection(target);addAssessmentBackButton(target);document.getElementById(target)?.scrollIntoView({block:'start'});}else{alert('Workspace navigation is not ready. Please refresh.');}
 });grid.appendChild(b)});
 function openPane(target){hub.hidden=!!target;setup.hidden=target!=='setup';if(target){if(!setup.querySelector('.za-back')){const back=document.createElement('button');back.type='button';back.className='btn secondary za-back';back.textContent='← Assessment Control Centre';back.addEventListener('click',()=>openPane(null));setup.prepend(back);}setup.scrollIntoView({block:'start'});}else root.scrollIntoView({block:'start'});}
 window.zelimuOpenAssessmentHub=()=>{openPane(null);showSection('assess');root.scrollIntoView({block:'start'});};
 window.zelimuOpenAssessmentModule=target=>{showSection(target);addAssessmentBackButton(target);document.getElementById(target)?.scrollIntoView({block:'start'});};
 function addAssessmentBackButton(target){
  const section=document.getElementById(target);
  if(!section||target==='assess'||target==='publishResults')return;
  if(section.querySelector(':scope > .assessment-hub-back'))return;
  const back=document.createElement('button');
  back.type='button';
  back.className='btn secondary assessment-hub-back';
  back.textContent='← Assessment Control Centre';
  back.addEventListener('click',()=>window.zelimuOpenAssessmentHub());
  const heading=section.querySelector(':scope > .section-title');
  if(heading)heading.insertAdjacentElement('afterend',back);
  else section.prepend(back);
 }
 openPane(null);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initializeAssessmentHub);else initializeAssessmentHub();
})();
