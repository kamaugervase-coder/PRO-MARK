(function(){
'use strict';
const root=document.getElementById('zaWorkspace'),out=document.getElementById('zaWorkspaceDetail');if(!root||!out)return;
let selected='school',cached=null,meritData=null,assessments=[],subjectAssessmentId='',classChartSubjectId='';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2).replace(/\.00$/,'');
const sid=()=>{try{const u=JSON.parse(localStorage.getItem('user')||'{}');return u.school_id||new URLSearchParams(location.search).get('school_id')}catch{return null}};
async function get(path){const r=await fetch(path,{cache:'no-store',headers:{Authorization:'Bearer '+localStorage.getItem('token')}});const body=await r.json();if(!r.ok)throw Error(body.error||'Unable to load school data');return body;}
const context=()=>({year:$('anYear')?.value,term:$('anTerm')?.value,level:$('anLevel')?.value,cls:$('anClass')?.value,teacher:$('anTeacher')?.value});
const options=(rows,fn)=>rows.map(x=>`<option value="${esc(x.id)}">${esc(fn(x))}</option>`).join('');
const table=(headers,rows)=>`<div class="za-v5-scroll"><table class="za-v5-table"><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${headers.length}">No verified results for this selection.</td></tr>`}</tbody></table></div>`;
const kpis=arr=>`<div class="za-v5-kpis">${arr.map(([k,v])=>`<div class="za-v5-kpi"><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}</div>`;
const panel=(title,html)=>`<section class="za-v5-panel"><h4>${esc(title)}</h4>${html}</section>`;
const bars=(rows,label,value)=>rows.length?rows.slice(0,25).map(x=>`<div class="za-v5-bar"><span title="${esc(x[label])}">${esc(x[label])}</span><div style="flex:1;background:#e3efe7;border-radius:8px"><i style="width:${Math.max(0,Math.min(100,Number(x[value])||0))}%"></i></div><b>${fmt(x[value])}%</b></div>`).join(''):'No verified results available.';
const chartColors=['#12845a','#3b82c4','#d68128','#8a61b5','#d05050','#259a9a','#768b3d','#cb6b9b'];
function subjectBarChart(rows,key='average',targetKey='target'){
 const items=rows.filter(row=>row[key]!=null&&Number.isFinite(Number(row[key]))).slice(0,18);
 if(!items.length)return '<p class="muted small">No measured subject results to chart.</p>';
 const width=900,left=190,right=90,top=22,rowHeight=34,bottom=34,plotWidth=width-left-right,height=top+items.length*rowHeight+bottom;
 const grid=[0,25,50,75,100].map(value=>{const x=left+plotWidth*value/100;return `<line class="za-chart-grid" x1="${x}" y1="${top-6}" x2="${x}" y2="${height-bottom}"/><text x="${x}" y="${height-8}" text-anchor="middle">${value}%</text>`;}).join('');
 const bars=items.map((row,index)=>{
  const y=top+index*rowHeight,x=left,mean=Math.max(0,Math.min(100,Number(row[key]))),barWidth=plotWidth*mean/100;
  const target=row[targetKey]==null?NaN:Number(row[targetKey]),targetX=left+plotWidth*Math.max(0,Math.min(100,target))/100;
  const targetMark=Number.isFinite(target)?`<line class="za-chart-target" x1="${targetX}" y1="${y+2}" x2="${targetX}" y2="${y+rowHeight-5}"><title>${esc(row.name)} target: ${fmt(target)}%</title></line>`:'';
  return `<text x="${left-10}" y="${y+18}" text-anchor="end"><title>${esc(row.name)}</title>${esc(row.name.length>25?row.name.slice(0,23)+'…':row.name)}</text><rect class="za-chart-bar" x="${x}" y="${y+3}" width="${barWidth}" height="19" rx="5"><title>${esc(row.name)} mean: ${fmt(mean)}%</title></rect>${targetMark}<text x="${Math.min(left+plotWidth+5,left+barWidth+7)}" y="${y+18}">${fmt(mean)}%</text>`;
 }).join('');
 return `<svg class="za-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Horizontal bar chart of subject averages from zero to one hundred percent">${grid}${bars}</svg><p class="za-chart-note"><span style="color:#12845a">■ Mean</span> &nbsp; <span style="color:#d68128">┊ Target, where configured</span></p>`;
}
function coverageChart(rows){
 const items=rows.filter(row=>row.coverage!=null&&Number.isFinite(Number(row.coverage))).slice(0,18);
 if(!items.length)return '<p class="muted small">No enrollment and assignment coverage data to chart.</p>';
 const width=900,left=190,right=90,top=22,rowHeight=34,bottom=34,plotWidth=width-left-right,height=top+items.length*rowHeight+bottom;
 const grid=[0,25,50,75,100].map(value=>{const x=left+plotWidth*value/100;return `<line class="za-chart-grid" x1="${x}" y1="${top-6}" x2="${x}" y2="${height-bottom}"/><text x="${x}" y="${height-8}" text-anchor="middle">${value}%</text>`;}).join('');
 const bars=items.map((row,index)=>{const y=top+index*rowHeight,coverage=Math.max(0,Math.min(100,Number(row.coverage))),barWidth=plotWidth*coverage/100;return `<text x="${left-10}" y="${y+18}" text-anchor="end"><title>${esc(row.name)}</title>${esc(row.name.length>25?row.name.slice(0,23)+'…':row.name)}</text><rect x="${left}" y="${y+3}" width="${barWidth}" height="19" rx="5" fill="#3b82c4"><title>${esc(row.name)} coverage: ${fmt(coverage)}%; ${row.assessed} assessed of ${row.expected}</title></rect><text x="${Math.min(left+plotWidth+5,left+barWidth+7)}" y="${y+18}">${fmt(coverage)}%</text>`;}).join('');
 return `<svg class="za-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Horizontal bar chart of assessment coverage from zero to one hundred percent">${grid}${bars}</svg>`;
}
function gradeDistributionChart(rows){
 const items=rows.filter(row=>row.assessed>0&&row.grade_bands?.length);
 if(!items.length)return '<p class="muted small">No configured achievement bands with assessed learners are available for this selection.</p>';
 const bands=[...new Map(items.flatMap(row=>row.grade_bands).map(band=>[band.label,band])).values()];
 const width=900,left=190,right=18,top=24,rowHeight=34,bottom=36,plotWidth=width-left-right,height=top+items.length*rowHeight+bottom;
 const grid=[0,25,50,75,100].map(value=>{const x=left+plotWidth*value/100;return `<line class="za-chart-grid" x1="${x}" y1="${top-7}" x2="${x}" y2="${height-bottom}"/><text x="${x}" y="${height-8}" text-anchor="middle">${value}%</text>`;}).join('');
 const chartRows=items.map((row,index)=>{let offset=0;const y=top+index*rowHeight;const segments=bands.map((band,bandIndex)=>{const count=Number(row.grade_counts?.[band.label]||0),share=count/row.assessed*100,x=left+plotWidth*offset/100;offset+=share;if(!share)return '';return `<rect x="${x}" y="${y+3}" width="${Math.max(.5,plotWidth*share/100)}" height="20" fill="${chartColors[bandIndex%chartColors.length]}"><title>${esc(row.name)} · ${esc(band.label)}: ${count} learner(s), ${share.toFixed(1)}%</title></rect>${share>=12?`<text x="${x+plotWidth*share/200}" y="${y+17}" text-anchor="middle" style="fill:white;font-size:10px">${esc(band.label)}</text>`:''}`;}).join('');const graded=bands.reduce((sum,band)=>sum+Number(row.grade_counts?.[band.label]||0),0),ungraded=Math.max(0,row.assessed-graded),share=ungraded/row.assessed*100,x=left+plotWidth*offset/100;const ungradedSegment=share?`<rect x="${x}" y="${y+3}" width="${Math.max(.5,plotWidth*share/100)}" height="20" fill="#9aa9a1"><title>${esc(row.name)} · Ungraded / outside bands: ${ungraded} learner(s), ${share.toFixed(1)}%</title></rect>${share>=12?`<text x="${x+plotWidth*share/200}" y="${y+17}" text-anchor="middle" style="fill:white;font-size:10px">Ungraded</text>`:''}`:'';return `<text x="${left-10}" y="${y+18}" text-anchor="end"><title>${esc(row.name)} · ${row.assessed} assessed</title>${esc(row.name.length>25?row.name.slice(0,23)+'…':row.name)}</text>${segments}${ungradedSegment}`;}).join('');
 const legend=bands.map((band,index)=>`<span><i style="background:${chartColors[index%chartColors.length]}"></i>${esc(band.label)}</span>`).join('')+'<span><i style="background:#9aa9a1"></i>Ungraded / outside bands</span>';
 return `<svg class="za-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="One hundred percent stacked chart of configured achievement levels by subject">${grid}${chartRows}</svg><div class="za-chart-legend">${legend}</div>`;
}
function classComparisonChart(subject){
 const items=(subject?.classes||[]).filter(row=>row.average!=null&&Number.isFinite(Number(row.average))).slice(0,18);
 if(!items.length)return '<p class="muted small">No class results to compare for this subject.</p>';
 const width=900,left=210,right=90,top=22,rowHeight=34,bottom=34,plotWidth=width-left-right,height=top+items.length*rowHeight+bottom;
 const grid=[0,25,50,75,100].map(value=>{const x=left+plotWidth*value/100;return `<line class="za-chart-grid" x1="${x}" y1="${top-6}" x2="${x}" y2="${height-bottom}"/><text x="${x}" y="${height-8}" text-anchor="middle">${value}%</text>`;}).join('');
 const bars=items.map((row,index)=>{const y=top+index*rowHeight,mean=Math.max(0,Math.min(100,Number(row.average))),barWidth=plotWidth*mean/100,label=`${row.class_name}${row.stream?' · '+row.stream:''}`;return `<text x="${left-10}" y="${y+18}" text-anchor="end"><title>${esc(label)}</title>${esc(label.length>28?label.slice(0,26)+'…':label)}</text><rect x="${left}" y="${y+3}" width="${barWidth}" height="19" rx="5" fill="${chartColors[index%chartColors.length]}"><title>${esc(label)}: ${fmt(mean)}%, ${row.assessed} learner(s)</title></rect><text x="${Math.min(left+plotWidth+5,left+barWidth+7)}" y="${y+18}">${fmt(mean)}%</text>`;}).join('');
 return `<svg class="za-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(subject.name)} average by class and stream">${grid}${bars}</svg>`;
}
function subjectTrendChart(trends,subjects){
 const candidates=subjects.filter(subject=>trends.some(row=>String(row.subject_id)===String(subject.id))).slice(0,6);
 if(!candidates.length)return '<p class="muted small">No historical subject records are available for the selected classes.</p>';
 const periods=[...new Map(trends.map(row=>[`${row.academic_year_id}:${row.term_id}`,row])).values()].sort((a,b)=>String(a.year_label).localeCompare(String(b.year_label),undefined,{numeric:true})||Number(a.term_no)-Number(b.term_no)).slice(-8);
 if(!periods.length)return '<p class="muted small">No historical periods are available.</p>';
 const width=900,height=330,left=55,right=24,top=20,bottom=64,plotWidth=width-left-right,plotHeight=height-top-bottom;
 const grid=[0,25,50,75,100].map(value=>{const y=top+plotHeight*(1-value/100);return `<line class="za-chart-grid" x1="${left}" y1="${y}" x2="${width-right}" y2="${y}"/><text x="${left-9}" y="${y+4}" text-anchor="end">${value}%</text>`;}).join('');
 const xAt=index=>periods.length===1?left+plotWidth/2:left+plotWidth*index/(periods.length-1);
 const periodLabels=periods.map((period,index)=>`<text x="${xAt(index)}" y="${height-bottom+19}" text-anchor="middle"><title>${esc(period.year_label)} ${esc(period.term_name)}</title>${esc(`${period.year_label} ${String(period.term_name||'').replace(/term\s*/i,'T')}`)}</text>`).join('');
 const series=candidates.map((subject,seriesIndex)=>{
  const color=chartColors[seriesIndex%chartColors.length],values=periods.map(period=>trends.find(row=>String(row.subject_id)===String(subject.id)&&String(row.term_id)===String(period.term_id)));
  let path='',started=false;
  const points=values.map((row,index)=>{if(!row||row.average==null){started=false;return '';}const x=xAt(index),y=top+plotHeight*(1-Math.max(0,Math.min(100,Number(row.average)))/100);path+=`${started?'L':'M'}${x},${y} `;started=true;return `<circle class="za-chart-point" cx="${x}" cy="${y}" r="5" fill="${color}"><title>${esc(subject.name)} · ${esc(periods[index].year_label)} ${esc(periods[index].term_name)}: ${fmt(row.average)}% (${row.assessed} learner(s))</title></circle>`;}).join('');
  return `<path class="za-chart-line" d="${path}" stroke="${color}"/>${points}`;
 }).join('');
 const legend=candidates.map((subject,index)=>`<span><i style="background:${chartColors[index%chartColors.length]}"></i>${esc(subject.name)}</span>`).join('');
 return `<svg class="za-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Historical term-average trends for up to six subjects">${grid}${periodLabels}${series}</svg><div class="za-chart-legend">${legend}</div><p class="za-chart-note">Term averages combine available marks across assessments; missing periods are left blank. Showing up to six subjects and the latest eight terms.</p>`;
}
function csv(name,heads,rows){const q=v=>'"'+String(v??'').replace(/"/g,'""').replace(/[\r\n]+/g,' ')+'"';const text=[heads,...rows].map(row=>row.map(q).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function excel(title,headers,rows){const response=await fetch(`/api/communications/${encodeURIComponent(sid())}/analytics-export.xlsx`,{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('token'),'Content-Type':'application/json'},body:JSON.stringify({title,headers,rows})});if(!response.ok){let message=`Excel export failed (HTTP ${response.status}).`;try{message=(await response.json()).error||message;}catch{}throw Error(message);}const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');link.href=url;link.download=`zelimu-${selected}-analytics.xlsx`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function commonControls(){return `<div class="za-v5-controls"><button class="za-v5-btn secondary" id="zaBackWorkspaces">← All workspaces</button><button class="za-v5-btn" id="zaLoad">Refresh ${esc(selected==='merit'?'merit':'analysis')}</button><button class="za-v5-btn secondary" id="zaCsv">Export this view (CSV)</button><button class="za-v5-btn secondary" id="zaExcel">Export this view (Excel)</button></div>`;}
function openWorkspaceDetail(){root.classList.add('za-workspace-open');out.hidden=false;}
function returnToWorkspaces(){root.classList.remove('za-workspace-open');out.hidden=false;out.innerHTML='<p>Select one of the eight workspaces to open its analysis here.</p>';}
async function loadAssessmentOptions(){const c=context();assessments=[];if(!c.year||!c.term)return;const raw=await get(`/api/assessments/${sid()}/${c.year}/${c.term}`);const rows=Array.isArray(raw)?raw:(raw.assessments||[]);const seen=new Set();assessments=rows.filter(a=>!c.cls||!a.class_id||String(a.class_id)===String(c.cls)).filter(a=>{const key=String(a.id);if(seen.has(key))return false;seen.add(key);return true;});}

async function subjectDeviationRegister(){
  const c=context();
  const holder=$('zaSubjectDeviation');
  if(!holder)return;

  if(!c.cls){
    holder.innerHTML='<p>Select a class above to view learner deviations.</p>';
    return;
  }

  try{
    const setup=await get(
      `/api/merit-flex/${sid()}/setup?`+
      new URLSearchParams({
        academic_year_id:c.year,
        term_id:c.term,
        class_id:c.cls
      })
    );

    const available=setup.assessments||[];
    const subjectIds=[...new Set(
      available.filter(a=>a.subject_id).map(a=>String(a.subject_id))
    )];

    const subjects=await Promise.all(subjectIds.map(async id=>{
      const data=await get(
        `/api/merit-flex/${sid()}/preview?`+
        new URLSearchParams({
          academic_year_id:c.year,
          term_id:c.term,
          class_id:c.cls
        })
      ).catch(()=>null);
      return data?.subjects?.find(x=>String(x.id)===id)||
        {id,name:available.find(a=>String(a.subject_id)===id)?.subject_name||id};
    }));

    const unique=new Map(subjects.map(x=>[String(x.id),x]));

    holder.innerHTML=`
      <div class="za-v5-controls">
        <label>Subject
          <select id="zaDevSubject">
            ${options([...unique.values()],x=>x.name)}
          </select>
        </label>
        <label>Previous examination
          <select id="zaDevPrevious"></select>
        </label>
        <label>Current examination
          <select id="zaDevCurrent"></select>
        </label>
        <button class="za-v5-btn" id="zaDevRun">
          Compare examinations
        </button>
      </div>
      <div id="zaDevResults"></div>`;

    const subjectSelect=$('zaDevSubject');
    const previous=$('zaDevPrevious');
    const current=$('zaDevCurrent');

    function refresh(){
      const subject=subjectSelect.value;
      const exams=available.filter(a=>
        !a.subject_id||String(a.subject_id)===subject
      ).sort((a,b)=>
        Number(a.assessment_order??999)-
        Number(b.assessment_order??999)
      );

      previous.innerHTML=options(exams,a=>a.name);
      current.innerHTML=options(exams,a=>a.name);
      if(exams.length>1){
        previous.selectedIndex=0;
        current.selectedIndex=1;
      }
    }

    subjectSelect.onchange=refresh;
    refresh();

    $('zaDevRun').onclick=async()=>{
      const results=$('zaDevResults');
      results.textContent='Calculating learner deviations…';

      try{
        const q=new URLSearchParams({
          academic_year_id:c.year,
          term_id:c.term,
          class_id:c.cls,
          subject_id:subjectSelect.value,
          previous_assessment_id:previous.value,
          current_assessment_id:current.value
        });

        const data=await get(
          `/api/subject-deviation/${sid()}?${q}`
        );

        const heads=[
          'Admission','Learner','Previous','Current','DEV'
        ];

        const rows=(data.rows||[]).map(r=>[
          r.admission_no||'—',
          r.learner_name,
          fmt(r.previous),
          fmt(r.current),
          r.deviation==null?'—':
            (r.deviation>0?'+':'')+fmt(r.deviation)
        ]);

        const x=data.summary||{};

        results.innerHTML=
          kpis([
            ['Learners',x.learners??0],
            ['Compared',x.compared??0],
            ['Improved',x.improved??0],
            ['Declined',x.declined??0],
            ['Unchanged',x.unchanged??0],
            ['Previous mean',fmt(x.previous_mean)],
            ['Current mean',fmt(x.current_mean)],
            ['Mean deviation',
              x.mean_deviation==null?'—':
              (x.mean_deviation>0?'+':'')+fmt(x.mean_deviation)]
          ])+
          table(heads,rows)+
          '<button class="za-v5-btn secondary" id="zaDevCsv">'+
          'Download deviation CSV</button>';

        $('zaDevCsv').onclick=()=>csv(
          'zelimu-subject-deviation.csv',heads,rows
        );
      }catch(e){
        results.textContent=e.message;
      }
    };
  }catch(e){
    holder.textContent=e.message;
  }
}

function render(data){cached=data;const r=data||{},o=r.overall||{};let html='';let exportRows=[],exportHeads=[];
if(selected==='subjects'){
 const rows=r.subjects||[],learners=r.learners||[],trends=r.trends||[],flags=r.interventions||[];
 const selectedAssessment=assessments.some(a=>String(a.id)===String(subjectAssessmentId))?subjectAssessmentId:'';
 const selectedClassSubject=rows.find(subject=>String(subject.id)===String(classChartSubjectId))||rows[0]||null;
 classChartSubjectId=selectedClassSubject?.id||'';
 const assessmentOptions=[{id:'',name:'All assessments · average available marks'},...assessments];
 const assessmentLabel=a=>a.id?`${a.name}${a.assessment_type?' · '+a.assessment_type:''}`:a.name;
 const gradeRows=rows.flatMap(subject=>{
  const rowsForSubject=(subject.grade_bands||[]).map(band=>{
   const count=Number(subject.grade_counts?.[band.label]||0);
   return [subject.name,band.label,count,subject.assessed?`${(count*100/subject.assessed).toFixed(1)}%`:'—',band.descriptor||''];
  });
  const graded=(subject.grade_bands||[]).reduce((sum,band)=>sum+Number(subject.grade_counts?.[band.label]||0),0);
  const ungraded=Math.max(0,Number(subject.assessed||0)-graded);
  if(ungraded)rowsForSubject.push([subject.name,'Ungraded / outside bands',ungraded,subject.assessed?`${(ungraded*100/subject.assessed).toFixed(1)}%`:'']);
  return rowsForSubject;
 });
 const classRows=rows.flatMap(subject=>(subject.classes||[]).map(item=>[subject.name,item.class_name,item.stream||'—',fmt(item.average),item.assessed]));
 const learnerTable=`<div class="za-v5-scroll"><table class="za-v5-table"><thead><tr>${['Learner','Admission no.','Class / stream','Subject','Mean (%)','Configured grade','Assessment marks'].map(label=>`<th>${esc(label)}</th>`).join('')}</tr></thead><tbody>${learners.length?learners.map(item=>`<tr><td><button type="button" class="zaOpenLearner" data-learner-id="${esc(item.learner_id)}">${esc(item.learner_name)}</button></td>${[item.admission_no,item.class_name+(item.stream?' · '+item.stream:''),item.subject_name,fmt(item.average),item.grade||'—',item.assessments.map(mark=>`${mark.assessment_name}: ${fmt(mark.percentage)}%`).join(' · ')].map(value=>`<td>${esc(value)}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="7">No learner subject results for this selection.</td></tr>`}</tbody></table></div>`;
 html=`<div class="za-v5-controls"><label>Assessment
  <select id="zaSubjectAssessment">${assessmentOptions.map(a=>`<option value="${esc(a.id)}" ${String(a.id)===String(selectedAssessment)?'selected':''}>${esc(assessmentLabel(a))}</option>`).join('')}</select>
 </label><span class="muted small">Averages are descriptive means of the available marks; they are not weighted term merit.</span></div>`;
 html+=kpis([
  ['Subjects in scope',o.subjects??rows.length],
  ['Learners with marks',o.assessed_learners??0],
  ['Mean across learner-subject results',o.mean==null?'—':`${fmt(o.mean)}%`],
  ['Assessment coverage',o.coverage==null?'—':`${fmt(o.coverage)}%`],
  ['Highest subject',rows[0]?.average==null?'—':`${rows[0].name} · ${fmt(rows[0].average)}%`],
  ['Lowest subject',rows.length&&rows[rows.length-1].average!=null?`${rows[rows.length-1].name} · ${fmt(rows[rows.length-1].average)}%`:'—'],
  ['Subjects below target',rows.filter(x=>x.target!=null&&x.average!=null&&x.average<x.target).length]
 ]);
 if(Number(r.enrollment_fallback_count)>0)html+=`<p class="notice">Historical enrollment records were missing for ${Number(r.enrollment_fallback_count)} learner(s). Their saved marks are included, but coverage can only be calculated against the learners evidenced by enrollments or marks.</p>`;
 if(!learners.length&&rows.length)html+='<p class="notice">No saved marks or active historical enrollment records were found for this selection. Confirm the academic year, term, and assessment before concluding that marks are missing.</p>';
 if(rows.some(x=>x.assessed>0&&x.assessed<5))html+='<p class="notice">Small sample warning: a subject with fewer than five assessed learners should not be treated as representative of the whole grade or school.</p>';
 html+=panel('Subject performance',table(['Subject','Mean (%)','Highest (%)','Lowest (%)','Assessed','Expected','Not assessed','Coverage','Target','Vs target'],rows.map(x=>[
  x.name,fmt(x.average),fmt(x.highest),fmt(x.lowest),x.assessed,x.expected,x.not_assessed,x.coverage==null?'—':`${fmt(x.coverage)}%`,
  x.target==null?'—':`${fmt(x.target)}%`,x.target_variance==null?'—':`${Number(x.target_variance)>=0?'+':''}${fmt(x.target_variance)}`
 ])));
 html+=panel('Subject averages · mean and target',subjectBarChart(rows));
 html+=panel('Assessment coverage · assessed learners / expected',coverageChart(rows));
 html+=panel('Achievement levels by subject',gradeDistributionChart(rows))+panel('Grade distribution details',gradeRows.length?table(['Subject','Achievement level','Learners','Share of assessed','Descriptor'],gradeRows):'<p class="muted small">No applicable grading bands are configured for this selection.</p>');
 html+=panel('Class and stream comparison',`<div class="za-v5-controls"><label>Subject<select id="zaClassChartSubject">${rows.map(subject=>`<option value="${esc(subject.id)}" ${String(subject.id)===String(classChartSubjectId)?'selected':''}>${esc(subject.name)}</option>`).join('')}</select></label></div>${classComparisonChart(selectedClassSubject)}${table(['Subject','Class','Stream','Mean (%)','Assessed'],classRows)}`);
 html+=panel('Historical performance trends · all recorded assessments',subjectTrendChart(trends,rows)+table(['Academic year','Term','Subject','Mean (%)','Learners'],trends.map(x=>[x.year_label,x.term_name,x.subject_name,fmt(x.average),x.assessed])));
 html+=panel('Learner-level subject analysis',learnerTable);
 html+=panel('Evidence for academic follow-up',table(['Type','Subject','Observation'],flags.map(x=>[x.type.replaceAll('_',' '),x.subject_name,x.message])));
 html+='<div class="za-v5-controls"><button class="za-v5-btn secondary" id="zaGradeCsv">Export grade distribution (CSV)</button><button class="za-v5-btn secondary" id="zaClassCsv">Export class comparison (CSV)</button><button class="za-v5-btn secondary" id="zaLearnerCsv">Export learner detail (CSV)</button><button class="za-v5-btn secondary" id="zaTrendCsv">Export trend detail (CSV)</button><button class="za-v5-btn secondary" id="zaSubjectPrint">Print / Save as PDF</button></div>';
 subjectAssessmentId=selectedAssessment;
 exportHeads=['Subject','Mean (%)','Highest (%)','Lowest (%)','Assessed','Expected','Not assessed','Coverage (%)','Target (%)','Difference from target'];
 exportRows=rows.map(x=>[x.name,x.average,x.highest,x.lowest,x.assessed,x.expected,x.not_assessed,x.coverage,x.target,x.target_variance]);
}
else if(selected==='classes'){const rows=r.streams||[];html=kpis([['Classes / streams',rows.length],['Mean (%)',fmt(o.mean_mark)]])+panel('Class and stream averages',bars(rows,'class_name','average'))+panel('Comparison table',table(['Class','Stream','Average (%)'],rows.map(x=>[x.class_name,x.stream||'—',fmt(x.average)])))+panel('Class trends',table(['Class','Term','Average (%)'],(r.class_trends||[]).map(x=>[x.class_name,x.term_name,fmt(x.average)])));exportHeads=['Class','Stream','Average (%)'];exportRows=rows.map(x=>[x.class_name,x.stream,x.average]);}
else if(selected==='school'){const rows=r.term_trends||[];html=kpis([['Learners assessed',o.learners??'—'],['School mean (%)',fmt(o.mean_mark)],['Median (%)',fmt(o.median_mark)],['Marks entered',o.mark_entries??'—']])+panel('Term-to-term school performance',table(['Term','Average (%)'],rows.map(x=>[x.term_name,fmt(x.average)])))+panel('Competency distribution',table(['Level','Learners'],Object.entries(r.proficiency_distribution||{}).map(([k,v])=>[k,v])))+panel('Gender comparison',table(['Gender','Learners','Average (%)'],(r.gender||[]).map(x=>[x.gender,x.learners,fmt(x.average)])));exportHeads=['Term','Average (%)'];exportRows=rows.map(x=>[x.term_name,x.average]);}
else if(selected==='learners'){const rows=r.learner_trajectories||[];html=kpis([['Learner trajectories',rows.length],['Top improvers',(r.top_improvers||[]).length]])+panel('Learner term progress',table(['Learner','Class','T1','T2','T3','Change'],rows.map(x=>[x.learner_name,x.class_name,...[1,2,3].map(n=>fmt((x.terms||[]).find(t=>Number(t.term_no)===n)?.average)),fmt(x.change)])))+panel('Top improvers',table(['Learner','Class','Improvement'],(r.top_improvers||[]).map(x=>[x.learner_name,x.class_name,fmt(x.change)])))+panel('Learners requiring support',table(['Learner','Class','Change'],(r.top_decliners||[]).map(x=>[x.learner_name,x.class_name,fmt(x.change)])));exportHeads=['Learner','Class','Change'];exportRows=rows.map(x=>[x.learner_name,x.class_name,x.change]);}
else if(selected==='exams'){const rows=r.assessment_comparison||[];html=kpis([['Configured assessments',assessments.length],['Assessments with results',rows.length]])+panel('Exam averages',table(['Assessment','Type','Average (%)','Entries'],rows.map(x=>[x.name,x.assessment_type,fmt(x.average),x.entries])))+panel('Assessment settings (read-only)',table(['Assessment','Type','Weight (%)','Maximum','In final'],assessments.map(x=>[x.name,x.assessment_type,x.weight??'—',x.max_mark??100,x.include_in_final===false?'No':'Yes'])))+'<p class="muted small">Assessment weights are maintained in Examination Setup. This view does not modify them.</p>';exportHeads=['Assessment','Average (%)','Entries'];exportRows=rows.map(x=>[x.name,x.average,x.entries]);}
else if(selected==='teachers'){const rows=r.teacher_performance||[];html=kpis([['Teacher/subject assignments',rows.length]])+panel('Teacher and learning-area results',table(['Teacher','Subject','Class','Average (%)','Target (%)'],rows.map(x=>[x.teacher_name||'Not assigned',x.subject_name,x.class_name,fmt(x.average),fmt(x.target_mark)])))+panel('Subject targets',table(['Subject','Target','Actual','Difference'],(r.target_vs_achievement||[]).map(x=>[x.subject_name,fmt(x.target_mark),fmt(x.achievement),fmt(x.variance)])));exportHeads=['Teacher','Subject','Class','Average (%)'];exportRows=rows.map(x=>[x.teacher_name,x.subject_name,x.class_name,x.average]);}
else if(selected==='reports'){html=kpis([['Available learner trends',(r.learner_trajectories||[]).length],['Subjects',(r.subjects||[]).length]])+panel('Academic reports',`<p>Download the selected analysis as CSV, print this workspace, or open the existing official PDF report-card module.</p><div class="za-v5-controls"><button class="za-v5-btn" id="zaPrint">Print current analysis</button><button class="za-v5-btn secondary" id="zaReportCards">Open official report cards</button></div>`)+panel('Performance overview',table(['Subject','Average (%)'],(r.subjects||[]).map(x=>[x.name,fmt(x.average)])));exportHeads=['Subject','Average (%)'];exportRows=(r.subjects||[]).map(x=>[x.name,x.average]);}
else return;
out.innerHTML=`<h3>${esc(root.querySelector('[aria-selected="true"] strong')?.textContent||'Analytics')}</h3>${commonControls()}${html}`;
const csvBtn=$('zaCsv');if(csvBtn)csvBtn.onclick=()=>csv(`zelimu-${selected}.csv`,exportHeads,exportRows);
const backBtn=$('zaBackWorkspaces');if(backBtn)backBtn.onclick=returnToWorkspaces;
const excelBtn=$('zaExcel');if(excelBtn)excelBtn.onclick=async()=>{excelBtn.disabled=true;try{await excel(`ZELIMU ${selected} analytics`,exportHeads,exportRows);}catch(e){alert(e.message);}finally{excelBtn.disabled=false;}};
$('zaLoad').onclick=load;
if($('zaSubjectAssessment'))$('zaSubjectAssessment').onchange=()=>{subjectAssessmentId=$('zaSubjectAssessment').value;load();};
if($('zaClassChartSubject'))$('zaClassChartSubject').onchange=()=>{classChartSubjectId=$('zaClassChartSubject').value;render(cached);};
out.querySelectorAll('.zaOpenLearner').forEach(button=>button.onclick=()=>typeof window.zelimuOpenLearnerProfile==='function'?window.zelimuOpenLearnerProfile(button.dataset.learnerId):alert('Learner profile is unavailable in this dashboard.'));
if($('zaGradeCsv'))$('zaGradeCsv').onclick=()=>csv('zelimu-subject-grade-distribution.csv',['Subject','Achievement level','Learners','Share of assessed','Descriptor'],(cached?.subjects||[]).flatMap(subject=>(subject.grade_bands||[]).map(band=>{const count=Number(subject.grade_counts?.[band.label]||0);return [subject.name,band.label,count,subject.assessed?count*100/subject.assessed:'',band.descriptor||''];})));
if($('zaClassCsv'))$('zaClassCsv').onclick=()=>csv('zelimu-subject-class-comparison.csv',['Subject','Class','Stream','Mean (%)','Assessed'],(cached?.subjects||[]).flatMap(subject=>(subject.classes||[]).map(item=>[subject.name,item.class_name,item.stream,item.average,item.assessed])));
if($('zaLearnerCsv'))$('zaLearnerCsv').onclick=()=>csv('zelimu-subject-learner-analysis.csv',['Learner','Admission no.','Class','Subject','Mean (%)','Grade','Assessment marks'],(cached?.learners||[]).map(x=>[x.learner_name,x.admission_no,x.class_name+(x.stream?' · '+x.stream:''),x.subject_name,x.average,x.grade,(x.assessments||[]).map(a=>`${a.assessment_name}: ${a.percentage}%`).join(' · ')]));
if($('zaTrendCsv'))$('zaTrendCsv').onclick=()=>csv('zelimu-subject-trends.csv',['Academic year','Term','Subject','Mean (%)','Learners'],(cached?.trends||[]).map(x=>[x.year_label,x.term_name,x.subject_name,x.average,x.assessed]));
if($('zaSubjectPrint'))$('zaSubjectPrint').onclick=()=>window.print();
if($('zaPrint'))$('zaPrint').onclick=()=>window.print();
if($('zaReportCards'))$('zaReportCards').onclick=()=>{const btn=document.querySelector('[data-target="reports"]');if(btn)btn.click();else alert('Open Report Cards & Results from the Academic menu.');};
}

let meritExamSelection='';

function meritGroups(items){
 const groups=new Map();
 for(const a of items){
  const name=String(a.name||'').trim();
  const key=name.toUpperCase().replace(/\s+/g,' ');
  if(!key)continue;
  if(!groups.has(key))
   groups.set(key,{key,name,order:Number(a.assessment_order??999)});
 }
 const stage=name=>{
  const normalized=String(name||'').toUpperCase().replace(/[ _-]+/g,' ');
  if(/\bOPENER\b/.test(normalized))return 10;
  const cat=/\bCAT\s*(\d+)\b/.exec(normalized);
  if(cat)return 20+Number(cat[1]);
  if(/\bMID ?TERM\b/.test(normalized))return 50;
  if(/\bEND ?TERM\b/.test(normalized))return 60;
  return 40;
 };
 return [...groups.values()].sort((a,b)=>
  stage(a.name)-stage(b.name)||
  a.order-b.order||a.name.localeCompare(b.name)
 );
}
function meritControls(){
 const groups=meritGroups(assessments);
 return `<p class="muted small">Configure included exams, CATs and weights in Examination Setup → Overall Term Merit Settings. Use this workspace to generate class rankings and the merit print view.</p><div class="za-v5-controls">
  <label>Examination
   <select id="zaAssessment">
    <option value="">Overall Term Merit</option>
    ${groups.map(g=>`<option value="${esc(g.key)}"
     ${meritExamSelection===g.key?'selected':''}>
     ${esc(g.name)}</option>`).join('')}
   </select>
  </label>
  <button class="za-v5-btn" id="zaMeritRun">
   Generate Merit
  </button>
 </div>`;
}

function meritBind(){
 const select=$('zaAssessment');
 if(select)select.onchange=()=>meritExamSelection=select.value;
 const run=$('zaMeritRun');
 if(run)run.onclick=merit;
}

function meritGrade(score,bands){
 if(score==null)return '—';
 const b=(bands||[]).find(x=>
  Number(score)>=Number(x.min_mark)&&
  Number(score)<=Number(x.max_mark)
 );
 return b?.label||'—';
}

function meritSubjectScore(row,id){
 const x=(row.subjects||[]).find(s=>
  String(s.subject_id)===String(id)
 );
 return x?.score==null?null:Number(x.score);
}

function meritCommonAverage(row,subjectIds){
 if(!row)return null;
 const scores=subjectIds.map(id=>meritSubjectScore(row,id));
 if(!scores.length||scores.some(v=>v==null))return null;
 return scores.reduce((a,b)=>a+b,0)/scores.length;
}

async function merit(){
 const c=context();
 out.hidden=false;

 if(!c.year||!c.term||!c.cls){
  out.innerHTML='<p>Select year, term and class.</p>'+
   meritControls();
  meritBind();
  return;
 }

 out.innerHTML='<p>Generating merit register…</p>';

 try{
  const base=new URLSearchParams({
   academic_year_id:c.year,
   term_id:c.term,
   class_id:c.cls
  });

  const setup=await get(
   `/api/merit-flex/${sid()}/setup?${base}`
  );

  const all=setup.assessments||[];
  const groups=meritGroups(all);

  const selected=meritExamSelection;
  const query=new URLSearchParams(base);

  if(selected){
   const group=groups.find(g=>g.key===selected);
   if(!group)throw Error('Selected examination not found.');
   query.set('assessment_name',group.name);
  }else if(!setup.profile){
   throw Error(
    'Save the overall term merit configuration in Examination Setup.'
   );
  }

  const data=await get(
   `/api/merit-flex/${sid()}/preview?${query}`
  );

  const subjects=data.subjects||[];
  const rows=(data.rows||[]).slice().sort((a,b)=>
   (a.class_rank??999999)-(b.class_rank??999999)
  );

  let previous=null;
  let previousName=null;
  let noBaselineReason=null;

  if(selected){
   const index=groups.findIndex(g=>g.key===selected);

   if(index>0){
    previousName=groups[index-1].name;
    const q=new URLSearchParams(base);
    q.set('assessment_name',previousName);
    previous=await get('/api/merit-flex/'+encodeURIComponent(sid())+'/preview?'+q);
   }else{
    const years=await get('/api/school/'+encodeURIComponent(sid())+'/academic-years');
    if(!Array.isArray(years)){
     throw Error('Unable to determine the previous academic term.');
    }

    const yearOrder=year=>{
     const match=String(year.year_label||'').match(/\d{4}/);
     if(match)return Number(match[0]);
     const date=Date.parse(year.start_date||'');
     return Number.isNaN(date)?0:date;
    };

    const periods=[];
    for(const year of years){
     const terms=await get('/api/school/'+encodeURIComponent(sid())+'/terms/'+encodeURIComponent(year.id));
     if(!Array.isArray(terms)){
      throw Error('Unable to load terms for the previous academic year.');
     }
     for(const term of terms)periods.push({year,term});
    }

    periods.sort((a,b)=>
     yearOrder(a.year)-yearOrder(b.year)||
     Number(a.term.term_no)-Number(b.term.term_no)
    );

    const currentIndex=periods.findIndex(period=>
     String(period.year.id)===String(c.year)&&
     String(period.term.id)===String(c.term)
    );
    const prior=currentIndex>0?periods[currentIndex-1]:null;

    if(!prior){
     noBaselineReason='DEV is unavailable because there is no earlier term with results.';
    }else{
     const priorQuery=new URLSearchParams({
      academic_year_id:prior.year.id,
      term_id:prior.term.id,
      class_id:c.cls
     });
     const response=await fetch(
      '/api/merit-flex/'+encodeURIComponent(sid())+'/preview?'+priorQuery,
      {headers:{Authorization:'Bearer '+localStorage.getItem('token')}}
     );
     const priorData=await response.json().catch(()=>({}));

     if(response.status===409){
      noBaselineReason='DEV is unavailable because the previous term has no saved overall merit configuration.';
     }else if(!response.ok){
      throw Error(priorData.error||'Unable to load previous-term merit results.');
     }else{
      previous=priorData;
      previousName=String(prior.year.year_label||'')+' '+
       String(prior.term.name||('Term '+prior.term.term_no))+
       ' overall merit';
     }
    }
   }
  }

  const previousMap=new Map(
   (previous?.rows||[]).map(r=>[
    String(r.learner_id),r
   ])
  );

  const previousSubjects=new Set(
   (previous?.subjects||[]).map(s=>String(s.id))
  );

  const commonSubjectIds=subjects
   .map(s=>String(s.id))
   .filter(id=>previousSubjects.has(id));

  const grading=await get(
   `/api/grading/${sid()}/systems`
  ).catch(()=>null);

  const systems=Array.isArray(grading)
   ?grading
   :grading?.systems||[];

  const classSystem=systems.find(system=>
   (system.target_class_ids||[]).some(id=>
    String(id)===String(c.cls)
   )
  );

  const bands=classSystem?.bands||[];

  const headers=[
   'POS','ADMISSION','LEARNER',
   ...subjects.map(s=>s.code||s.name),
   'TOTAL','MEAN','GRADE','DEV'
  ];

  const dataRows=rows.map(r=>{
   const scores=subjects.map(s=>
    meritSubjectScore(r,s.id)
   );

   const total=r.complete&&scores.every(x=>x!=null)
    ?scores.reduce((a,b)=>a+b,0):null;

   const old=previousMap.get(String(r.learner_id));

   const currentComparable=meritCommonAverage(
    r,commonSubjectIds
   );
   const previousComparable=meritCommonAverage(
    old,commonSubjectIds
   );

   const deviation=
    currentComparable==null||previousComparable==null
     ?null:currentComparable-previousComparable;

   return [
    r.class_rank==null?'—':
     `${r.class_rank}/${r.class_rank_total}`,
    r.admission_no||'—',
    [r.first_name,r.last_name].filter(Boolean).join(' '),
    ...subjects.map((s,i)=>{
     const subject=(r.subjects||[]).find(x=>
      String(x.subject_id)===String(s.id)
     );
     if(scores[i]==null)return '—';
     const grade=subject?.grade||
      (bands.length?meritGrade(scores[i],bands):'—');
     return `${fmt(scores[i])} ${grade==='—'?'':grade}`.trim();
    }),
    fmt(total),
    fmt(r.average),
    r.overall_grade||
     (bands.length?meritGrade(r.average,bands):'—'),
    deviation==null?'—':
     `${deviation>0?'+':''}${fmt(deviation)}`
   ];
  });

  const school=data.school||{};
  const schoolName=school.name||'ZELIMU CBC';
  const logo=String(school.logo_url||'');
  const safeLogo=logo.startsWith('data:image/')
   ?logo:'';

  const title=selected
   ?groups.find(g=>g.key===selected)?.name||selected
   :'OVERALL TERM';

  const label=id=>
   $(id)?.selectedOptions?.[0]?.textContent?.trim()||'—';

  const heading=`${title.toUpperCase()} MERIT LIST`;

  const headerHtml=`
   <div class="zelimu-merit-heading">
    ${safeLogo?`<img class="zelimu-merit-logo"
      src="${esc(safeLogo)}" alt="School logo">`:''}
    <div>
     <h2>${esc(schoolName)}</h2>
     ${school.motto?`<p>${esc(school.motto)}</p>`:''}
     <h3>${esc(heading)}</h3>
     <p>${esc(label('anYear'))} |
      ${esc(label('anTerm'))} |
      ${esc(label('anClass'))}</p>
    </div>
   </div>`;

  const note=previous&&previousName
   ?`DEV compares ${title} with ${previousName}
     using subjects with complete marks in both results.`
   :noBaselineReason||'DEV is unavailable without a preceding comparable result.';

  const documentHtml=`
   <div id="zelimuMeritDocument">
    ${safeLogo&&school.watermark_enabled!==false
      ?`<img class="zelimu-merit-watermark"
        src="${esc(safeLogo)}" alt="">`:''}
    ${headerHtml}
    <p class="zelimu-merit-summary">
     Learners: ${rows.length} |
     Ranked: ${data.summary?.complete??0} |
     Incomplete: ${data.summary?.incomplete??0}
    </p>
    ${table(headers,dataRows)}
    <p class="zelimu-merit-note">${esc(note)}</p>
    ${!data.grading_configured
      ?'<p>Grading configuration unavailable; verify grades before official use.</p>'
      :''}
   </div>`;

  out.innerHTML=`
   <h3>Merit Lists</h3>
   ${meritControls()}
   <div class="za-v5-controls">
    <button class="za-v5-btn secondary" id="zaMeritCsv">
     Download CSV
    </button>
    <button class="za-v5-btn secondary" id="zaMeritDocument">
     Open A4 Merit Document / PDF
    </button>
   </div>
   ${documentHtml}`;

  meritBind();

  $('zaMeritCsv').onclick=()=>csv(
   'zelimu-merit.csv',headers,dataRows
  );

  $('zaMeritDocument').onclick=()=>{
   const w=window.open('','_blank');
   if(!w){
    alert('Allow pop-ups to open the merit document.');
    return;
   }

   w.document.open();
   w.document.write(`<!doctype html>
    <html><head>
    <meta charset="utf-8">
    <title>${esc(heading)}</title>
    <style>
     @page{size:A4 landscape;margin:8mm}
     *{box-sizing:border-box}
     body{font-family:Arial,sans-serif;color:#173c2a;margin:0}
     .zelimu-merit-heading{
      display:flex;align-items:center;justify-content:center;
      gap:12px;text-align:center;margin-bottom:8px
     }
     .zelimu-merit-heading h2{font-size:17px;margin:2px}
     .zelimu-merit-heading h3{font-size:13px;margin:4px}
     .zelimu-merit-heading p{font-size:10px;margin:3px}
     .zelimu-merit-logo{width:55px;height:55px;object-fit:contain}
     .zelimu-merit-watermark{
      position:fixed;width:42mm;height:42mm;
      object-fit:contain;left:127.5mm;top:84mm;
      opacity:.055;z-index:-1
     }
     .zelimu-merit-summary{
      text-align:center;font-size:10px;font-weight:bold
     }
     .za-v5-scroll{overflow:visible;max-height:none}
     .za-v5-table{
      width:100%;border-collapse:collapse;
      table-layout:fixed;font-size:8px
     }
     .za-v5-table th,.za-v5-table td{
      border:1px solid #8a9b90;padding:3px 2px;
      overflow-wrap:anywhere;text-align:center
     }
     .za-v5-table th{
      background:#e8f2eb;position:static
     }
     .za-v5-table td:nth-child(3){
      text-align:left
     }
     thead{display:table-header-group}
     tr{break-inside:avoid}
     .zelimu-merit-note{font-size:9px;margin-top:8px}
     .za-v5-kpis{display:none}
     .print-button{
      padding:9px 14px;margin-bottom:12px;
      background:#087e51;color:white;border:0
     }
     @media print{.print-button{display:none}}
    </style></head><body>
    <button class="print-button" onclick="window.print()">
     Print / Save as PDF
    </button>
    ${documentHtml}
    </body></html>`);
   w.document.close();
  };

 }catch(e){
  out.innerHTML=`
   <p role="alert">${esc(e.message)}</p>
   ${meritControls()}`;
  meritBind();
 }
}

async function load(){openWorkspaceDetail();const c=context();if(!c.year||!c.term){out.innerHTML='<div class="za-v5-controls"><button class="za-v5-btn secondary" id="zaBackWorkspaces">← All workspaces</button></div><p>Select academic year and term in the filters above, then load the workspace again.</p>';$('zaBackWorkspaces').onclick=returnToWorkspaces;return;}try{out.innerHTML='<div class="za-v5-controls"><button class="za-v5-btn secondary" id="zaBackWorkspaces">← All workspaces</button></div><p>Loading verified school records…</p>';$('zaBackWorkspaces').onclick=returnToWorkspaces;await loadAssessmentOptions();if(selected==='subjects'&&subjectAssessmentId&&!assessments.some(a=>String(a.id)===String(subjectAssessmentId)))subjectAssessmentId='';if(selected==='merit'){
 out.hidden=false;
 out.innerHTML='<h3>Merit Lists</h3><div class="za-v5-controls"><button class="za-v5-btn secondary" id="zaBackWorkspaces">← All workspaces</button></div>'+meritControls();
 $('zaBackWorkspaces').onclick=returnToWorkspaces;
 meritBind();
 return;
}out.hidden=false;const qs=new URLSearchParams({academic_year_id:c.year,term_id:c.term});if(c.level)qs.set('level_id',c.level);if(c.cls)qs.set('class_id',c.cls);if(c.teacher)qs.set('teacher_id',c.teacher);if(selected==='subjects'){if(subjectAssessmentId)qs.set('assessment_id',subjectAssessmentId);render(await get(`/api/communications/${sid()}/analytics/subjects?${qs}`));}else render(await get(`/api/communications/${sid()}/analytics?${qs}`));}catch(e){out.innerHTML=`<div class="za-v5-controls"><button class="za-v5-btn secondary" id="zaBackWorkspaces">← All workspaces</button><button type="button" class="za-v5-btn" id="zaRetry">Retry</button></div><p role="alert">${esc(e.message)}</p>`;$('zaBackWorkspaces').onclick=returnToWorkspaces;$('zaRetry').onclick=load;}}
const v6Panel=document.getElementById('v6WeightedPanel');
function syncMeritPanel(){if(v6Panel)v6Panel.hidden=true;}
syncMeritPanel();
root.addEventListener('click',e=>{const b=e.target.closest('[data-za-tool]');if(!b)return;selected=b.dataset.zaTool;openWorkspaceDetail();syncMeritPanel();root.querySelectorAll('[data-za-tool]').forEach(x=>x.setAttribute('aria-selected',String(x===b)));cached=null;load();});
['anYear','anTerm','anLevel','anClass','anTeacher'].forEach(id=>$(id)?.addEventListener('change',()=>{cached=null;if(root.querySelector('[aria-selected="true"]'))load();}));
root.querySelector('[data-za-tool="school"]')?.setAttribute('aria-selected','true');
out.innerHTML='<p>Select the academic year and term above to load the School Performance workspace.</p><button type="button" class="za-v5-btn" id="zaInitialLoad">Load school performance</button>';
$('zaInitialLoad').onclick=load;
})();
