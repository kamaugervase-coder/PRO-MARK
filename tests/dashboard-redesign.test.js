const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');

const dashboard=require('../scripts/dashboard-source')();
const dashboardLogic=fs.readFileSync(path.join(__dirname,'../public/js/dashboard/02-dashboard.js'),'utf8');
const dashboardLifecycle=fs.readFileSync(path.join(__dirname,'../public/js/dashboard/16-dashboard.js'),'utf8');
const assessmentHub=fs.readFileSync(path.join(__dirname,'../public/js/dashboard/12-dashboard.js'),'utf8');
const approvedDashboard=fs.readFileSync(path.join(__dirname,'../public/js/zelimu-approved-dashboard.js'),'utf8');
const peopleRoutes=fs.readFileSync(path.join(__dirname,'../backend/routes/people.js'),'utf8');
const assessmentRoutes=fs.readFileSync(path.join(__dirname,'../backend/routes/assessments.js'),'utf8');
const financeRoutes=fs.readFileSync(path.join(__dirname,'../backend/routes/finance.js'),'utf8');
const portalStyles=fs.readFileSync(path.join(__dirname,'../public/css/zelimu-approved-dashboard.css'),'utf8');

test('the approved portal stylesheet follows dashboard and module-specific styles',()=>{
  const moduleStyles=dashboard.indexOf('/css/assessment-hub.css');
  const portalStyle=dashboard.indexOf('/css/zelimu-approved-dashboard.css');
  const modernStyle=dashboard.indexOf('/css/zelimu-dashboard-modern.css');
  const startupScript=dashboard.indexOf('<script defer src="/js/zelimu-gold-theme.js');

  assert.notEqual(moduleStyles,-1,'Assessment module stylesheet must be present.');
  assert.notEqual(portalStyle,-1,'Approved portal stylesheet must be present.');
  assert.notEqual(startupScript,-1,'Dashboard startup script must be present.');
  assert.ok(portalStyle>moduleStyles,'Shared portal styles must load after module-specific styles.');
  assert.ok(modernStyle>portalStyle,'Modern dashboard presentation must load after approved dashboard styles.');
  assert.ok(portalStyle<startupScript,'Shared portal styles must load before dashboard scripts run.');
  const modernStyles=fs.readFileSync(path.join(__dirname,'../public/css/zelimu-dashboard-modern.css'),'utf8');
  assert.match(modernStyles,/body:has\(\.z7-teacher-view\) \.z7-teacher-view \.z7-teacher-guide/);
});

test('communication recipient fields respect hidden state and the send action stays prominent',()=>{
  assert.match(dashboard,/#pm24Data\.cm-workspace>\.cm-compose-panel\{overflow-x:hidden;overflow-y:auto\}/);
  assert.match(dashboard,/\.cm-compose-panel \[data-cm-target\]\[hidden\]\{display:none!important\}/);
  assert.match(dashboard,/\.cm-compose-panel \.actions \.btn\{width:100%;min-height:48px/);
});

test('opening Communication scrolls to the module and exposes manual SMS sending',()=>{
  assert.match(dashboard,/if\(isCommunication\)panel\?\.scrollIntoView\(\{behavior:'auto',block:'start'\}\)/);
  assert.match(dashboard,/id="cmManualSmsOpen"[^>]*>SEND SMS TO ANY NUMBER/);
  assert.match(dashboard,/\$\('cmManualSmsOpen'\)\.onclick=async\(\)=>\{\s*\$\('cmRecipient'\)\.value='manual'/);
});

test('module workspaces are mounted outside the hidden legacy bridge',()=>{
  assert.match(dashboard,/const commandCentre=main\.querySelector\(':scope > \.zelimu-command-v1'\);[\s\S]*?commandCentre\.insertAdjacentElement\('afterend',display\)/);
});

test('opening modules jumps to the complete workspace without smooth-scroll delay',()=>{
  assert.match(dashboard,/#zelimuWorkspaceDisplay>\.nav-managed-section\.nav-active\{display:block!important;max-height:none;min-height:calc\(100dvh - 120px\);overflow:visible/);
  assert.match(dashboard,/display\.scrollIntoView\(\{behavior:'instant',block:'start'\}\)/);
  assert.doesNotMatch(dashboard,/if\(n===28\)\{\s*requestAnimationFrame\(\(\)=>panel\?\.scrollIntoView\(\{behavior:'smooth'/);
});

test('mark entry and focused modules provide clear back navigation',()=>{
  assert.match(dashboard,/id="teacherMarkingBack"[^>]*>← Back to Assessment Control Centre/);
  assert.match(dashboardLogic,/safeOn\('teacherMarkingBack','click'/);
  assert.match(dashboardLogic,/close\.textContent='← Back to dashboard'/);
});

test('teacher login shows the role-filtered module dashboard without opening Mark Entry',()=>{
  assert.doesNotMatch(dashboardLogic,/if\(isTeacher && !isAdmin\) openPM24\(8\)/);
  assert.match(dashboardLogic,/if\(t==='teacherMarking'\) allowed=isTeacher;/);
  assert.match(dashboardLogic,/b\.classList\.toggle\('role-hidden',!allowed\)/);
  assert.match(dashboardLogic,/if\(isAnyTeacher\)allowed=teacherNavTargets\.has\(t\)/);
  assert.match(approvedDashboard,/const teacherRole=\['TEACHER','CLASS_TEACHER'\]\.includes\(dashboardRole\)/);
  assert.match(approvedDashboard,/host\.querySelectorAll\('\.z7-grid'\)\.forEach\(section=>section\.remove\(\)\)/);
  assert.match(approvedDashboard,/if\(teacherRole\)return;/);
});

test('exam setup reloads saved assessments and supports maximum-mark proportions',()=>{
  assert.match(dashboardLogic,/window\.zelimuRefreshAssessmentSetup=loadAssessmentClassSubjects/);
  assert.match(dashboardLogic,/window\.addEventListener\('zelimu:dashboard-data-loaded',\(\)=>loadAssessmentClassSubjects\(\),\{once:true\}\)/);
  assert.match(assessmentHub,/openPane\(target\);window\.zelimuRefreshAssessmentSetup\?\.\(\)/);
  assert.match(dashboardLogic,/classLabel=\[x\.class_name,x\.stream\]\.filter\(Boolean\)\.join\(' '\)/);
  assert.match(dashboardLogic,/Use maximum-mark proportions/);
  assert.match(dashboardLogic,/Opener \/50 and End Term \/100 gives 33\.33% and 66\.67%/);
});

test('merit setup shows max marks and per-exam contributions and removes unused assessments',()=>{
  assert.match(dashboard,/class="assessment-max"[^>]*value="50"/);
  assert.match(dashboardLogic,/Calculation method<select id="meritCalculationMode"/);
  assert.match(dashboardLogic,/Custom weight \/ actual contribution \(%\)/);
  assert.match(dashboardLogic,/\$\{weight\.toFixed\(2\)\}% of average/);
  assert.match(dashboardLogic,/Selected contribution total:/);
  assert.match(dashboardLogic,/remove-configured-assessment/);
  assert.match(assessmentRoutes,/Cannot remove this assessment because/);
  assert.match(assessmentRoutes,/SAVEPOINT merit_profile_cleanup/);
  assert.match(assessmentRoutes,/selected_assessment_ids=COALESCE/);
});

test('class teacher assignments show their class and can be reassigned',()=>{
  const renderer=dashboardLogic.slice(dashboardLogic.indexOf('function renderClassTeachers('),dashboardLogic.indexOf('async function openLearner('));
  assert.doesNotMatch(renderer,/state\.academicPeriod/);
  assert.match(renderer,/Class: \$\{esc\(className\)\}/);
  assert.match(renderer,/class-teacher-replacement/);
  assert.match(renderer,/class-teacher-reassign/);
  assert.match(renderer,/academic_year_id:button\.dataset\.yearId/);
  assert.match(peopleRoutes,/targetRole&&!\['TEACHER','CLASS_TEACHER'\]\.includes/);
  assert.match(peopleRoutes,/UPDATE user_school_roles SET role='TEACHER'/);
  assert.match(peopleRoutes,/currentRole==='CLASS_TEACHER'&&next!=='CLASS_TEACHER'/);
  assert.match(peopleRoutes,/DISTINCT ON \(a\.class_id,a\.academic_year_id,a\.term_id\)/);
  assert.match(peopleRoutes,/term_id IS NOT DISTINCT FROM \$4::uuid/);
});

test('dashboard loads the instant academic period and opens modules as full-screen workspaces',()=>{
  const modernStyles=fs.readFileSync(path.join(__dirname,'../public/css/zelimu-dashboard-modern.css'),'utf8');
  assert.match(dashboard,/\/js\/zelimu-instant-period\.js\?v=20261208-period2/);
  assert.match(dashboard,/function enterZelimuModuleView\(\)[\s\S]*document\.body\?\.classList\.add\('z7-module-open'\)/);
  assert.match(approvedDashboard,/id="z7PeriodSummary"[^>]*role="status"/);
  assert.match(approvedDashboard,/Selected: \$\{year\} · \$\{term\}/);
  assert.match(approvedDashboard,/zelimu:academic-period-updated',event=>\{[\s\S]*load\(\)/);
  assert.match(modernStyles,/body\.z7-module-open #zelimuWorkspaceDisplay\{[\s\S]*position:fixed!important/);
  assert.match(modernStyles,/body\.z7-module-open #zelimuWorkspaceDisplay > \.nav-managed-section\.nav-active\{[\s\S]*min-height:100dvh!important/);
  assert.match(modernStyles,/color:#fff!important;[\s\S]*text-shadow:0 1px 2px/);
  assert.match(modernStyles,/\.z7-kpi:nth-child\(4\)\{--g1:#875900;--g2:#704900\}/);
});

test('dashboard loading feedback and mobile navigation remain accessible',()=>{
  const modernStyles=fs.readFileSync(path.join(__dirname,'../public/css/zelimu-dashboard-modern.css'),'utf8');
  assert.match(approvedDashboard,/const setDashboardBusy=busy=>\{[\s\S]*setAttribute\('aria-busy',String\(busy\)\)/);
  assert.match(approvedDashboard,/class="z7-chart-loading z7-loading"[^>]*role="status" aria-busy="true"/);
  assert.match(approvedDashboard,/node\.setAttribute\('aria-live',isError\?'assertive':'polite'\)/);
  assert.match(dashboardLogic,/selected\.focus\(\{preventScroll:true\}\)/);
  assert.match(modernStyles,/prefers-reduced-motion:reduce[\s\S]*\.z7-loading[\s\S]*animation:none!important/);
  assert.match(modernStyles,/z7-mobile-menu-open \.z7-side[\s\S]*position:fixed!important/);
});

test('class lifecycle observer does not rewrite its own watched DOM repeatedly',()=>{
  assert.match(dashboardLifecycle,/if\(button\.textContent!=='Close \/ Archive'\)button\.textContent='Close \/ Archive'/);
  assert.match(dashboard,/16-dashboard\.js\?v=class-lifecycle2/);
});

test('dashboard API requests time out instead of holding startup indefinitely',()=>{
  assert.match(dashboardLogic,/AbortSignal\.timeout\(20000\)/);
  assert.match(dashboardLogic,/if\(e\.name==='AbortError'\|\|e\.name==='TimeoutError'\)break/);
  assert.match(dashboardLogic,/Request timed out after 20 seconds:/);
  assert.match(approvedDashboard,/signal:AbortSignal\.timeout\(20000\)/);
  assert.match(approvedDashboard,/finally\{[\s\S]*setDashboardBusy\(false\)[\s\S]*loading=false/);
  assert.match(dashboard,/zelimu-approved-dashboard\.js\?v=20261212-live-timeouts1/);
  assert.match(dashboard,/02-dashboard\.js\?v=20261212-dashboard-timeouts1/);
});

test('command-centre finance uses a compact role-protected summary endpoint',()=>{
  assert.match(financeRoutes,/router\.get\('\/:schoolId\/dashboard-overview',schoolBoundary,roles\(\.\.\.FINANCE_READ\)/);
  assert.match(financeRoutes,/res\.json\(\{summary:summary\.rows\[0\],payments:payments\.rows\}\)/);
  assert.match(approvedDashboard,/loadOptional\(canFinance,`\/api\/finance\/\$\{sid\}\/dashboard-overview`\)/);
  assert.doesNotMatch(approvedDashboard,/loadOptional\(canFinance,`\/api\/finance\/\$\{sid\}\/overview`\)/);
});

test('CSV and school-export downloads keep object URLs alive after click',()=>{
  assert.match(dashboard,/document\.body\.append\(link\);link\.click\(\);link\.remove\(\);setTimeout\(\(\)=>URL\.revokeObjectURL\(link\.href\),4000\)/);
  assert.match(dashboard,/document\.body\.append\(a\);a\.click\(\);a\.remove\(\);setTimeout\(\(\)=>URL\.revokeObjectURL\(a\.href\),4000\)/);
  assert.doesNotMatch(dashboard,/link\.click\(\);URL\.revokeObjectURL\(link\.href\)/);
  assert.doesNotMatch(dashboard,/a\.click\(\);URL\.revokeObjectURL\(a\.href\)/);
});

test('the command centre uses crisp readable type and softened panel surfaces',()=>{
  assert.match(portalStyles,/body \.z7,body \.z7 \*\{-webkit-font-smoothing:auto!important;text-rendering:auto!important\}/);
  assert.match(portalStyles,/body \.z7 \.z7-nav button\{font-size:14px!important\}/);
  assert.match(portalStyles,/body \.z7 \.z7-panel,\s*body \.z7 \.z7-ringinner\{background:#f8fbf9!important\}/);
});

test('communication history, terms and parent lists load independently',()=>{
  assert.match(dashboard,/await Promise\.all\(\[loadTerms\(\),loadParents\(\),loadHistory\(\)\]\)/);
  assert.match(dashboard,/Unable to load academic terms:/);
});
