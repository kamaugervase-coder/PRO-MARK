(function(){
 const main=document.querySelector('main.page')||document.querySelector('main');
 if(!main)return;
 let display=document.getElementById('zelimuWorkspaceDisplay');
 if(!display){display=document.createElement('div');display.id='zelimuWorkspaceDisplay';display.setAttribute('role','main');display.setAttribute('aria-label','Selected school module');}
 const commandCentre=main.querySelector(':scope > .zelimu-command-v1');
 if(commandCentre&&display.previousElementSibling!==commandCentre)commandCentre.insertAdjacentElement('afterend',display);
 else if(display.parentElement!==main)main.appendChild(display);
 window.zelimuMountWorkspace=function(panel){if(panel&&panel.parentElement!==display)display.appendChild(panel);};
 const mountAll=()=>{main.querySelectorAll('.nav-managed-section').forEach(window.zelimuMountWorkspace);};
 mountAll();
 // Existing navigation can open both classic sections and PM24 services.
 // Keep every workspace in the same display container.
 const nav=document.getElementById('navTabs');
 nav?.addEventListener('click',()=>{mountAll();},{capture:false});
})();
