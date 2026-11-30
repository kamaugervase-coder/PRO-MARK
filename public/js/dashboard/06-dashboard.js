(function(){
const names={transport_routes:'Transport · Routes & Vehicles',transport_allocations:'Transport · Learner Allocations',transport_trips:'Transport · Trip Register',transport_maintenance:'Transport · Vehicle Maintenance',transport_incidents:'Transport · Safety & Incidents',boarding_rooms:'Boarding · Dormitories & Rooms',boarding_allocations:'Boarding · Bed Allocations',boarding_rollcalls:'Boarding · Roll Calls',boarding_welfare:'Boarding · Welfare',boarding_supplies:'Boarding · Supplies',hr_leave:'HR · Staff Leave',hr_training:'HR · Training',hr_recruitment:'HR · Recruitment',hr_appraisals:'HR · Appraisals',hr_documents:'HR · Document Register'};
document.querySelectorAll('#navTabs button[data-operations]').forEach(b=>b.addEventListener('click',()=>{
 const type=b.dataset.operations;
 document.getElementById('operationsTitle').textContent=names[type]||'School Operations';
 const frame=document.getElementById('operationsFrame');
 if(frame&&frame.dataset.type!==type){frame.src='/school-operations.html#'+encodeURIComponent(type);frame.dataset.type=type;}
 showSection('operations_workspace');
 document.querySelectorAll('#navTabs button[data-operations]').forEach(x=>x.classList.toggle('active',x===b));
 if(window.matchMedia('(max-width:760px)').matches)document.querySelector('.pm-workflow-intro')?.classList.add('zelimu-menu-collapsed');
}));
})();
