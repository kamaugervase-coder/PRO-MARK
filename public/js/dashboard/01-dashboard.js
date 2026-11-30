// INSTANT PRE-HYDRATION: Pre-populate header & role before paint
(function(){
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return;
    const u = JSON.parse(raw);
    const names = {SCHOOL_ADMIN:'School Administrator',ADMIN:'Administrator',HEADTEACHER:'Head Teacher',DEPUTY_HEADTEACHER:'Deputy Head Teacher',SENIOR_TEACHER:'Senior Teacher',BURSAR:'Bursar',CLASS_TEACHER:'Class Teacher',TEACHER:'Subject Teacher'};
    const rName = names[u.role] || (u.role ? u.role.replaceAll('_',' ') : 'User');
    document.addEventListener('DOMContentLoaded', function(){
      const who = document.getElementById('who');
      if (who) who.textContent = [u.first_name, u.last_name].filter(Boolean).join(' ') + ' · ' + rName;
      const h = document.getElementById('portalHeading');
      if (h) h.textContent = rName + ' workspace';
      const b = document.getElementById('roleBadge');
      if (b) b.textContent = (u.role || '').toUpperCase();
      const cap = document.getElementById('roleCaption');
      if (cap) cap.textContent = 'Role-aware school portal';
      const ug = document.getElementById('userGreeting');
      if (ug) ug.textContent = 'Welcome, ' + ([u.first_name, u.last_name].filter(Boolean).join(' ') || u.email || 'User');
      const st = document.getElementById('schoolTitle');
      if (st && u.school_name) st.textContent = u.school_name;
    });
  } catch(e) {}
})();
