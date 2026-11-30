// The dashboard page loads its styles and scripts from separate files
// (listed in public/dashboard.manifest.json). Checks that look for dashboard
// code read the page and those files together.
const fs=require('fs'),path=require('path');
module.exports=function readDashboardSource(root=path.join(__dirname,'..')){
  const html=fs.readFileSync(path.join(root,'public/dashboard.html'),'utf8');
  const files=JSON.parse(fs.readFileSync(path.join(root,'public/dashboard.manifest.json'),'utf8'));
  return [html,...files.map(f=>fs.readFileSync(path.join(root,f),'utf8'))].join('\n');
};
