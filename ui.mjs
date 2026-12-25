import {types,renewal,roles,roleFor,daysLeft,bucket,checked,trainingState,condition,categories,maintenanceNeeded,canWrite} from './model.mjs';
export const titles={documents:'Documents',checklists:'Onboarding & Exit',training:'Training & Certificates',equipment:'Equipment Custody'};
const subtitles={documents:'Expiry and renewals',checklists:'Staff checklists',training:'Mandatory courses, results and expiry',equipment:'What each employee holds'};
const buckets={expired:'Expired','0-30':'0-30 days','31-60':'31-60 days','61-90':'61-90 days',later:'More than 90 days',unknown:'No expiry'};
const enc=x=>String(x??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
const opt=(values,selected,all)=> (all?`<option value="">${enc(all)}</option>`:'')+values.map(v=>`<option${v===selected?' selected':''}>${enc(v)}</option>`).join('');
const date=x=>x?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(x+'T00:00:00Z')):'Not recorded';
const pill=(label,tone='neutral')=>`<span class="hp-pill" data-tone="${tone}">${enc(label)}</span>`;
const person=r=>`${enc(r.employee)} <small>(${enc(r.number)})</small>`;
const button=(text,action,id='',extra='')=>`<button type="button" data-action="${action}" data-id="${enc(id)}" ${extra}>${enc(text)}</button>`;
const empty=(s='No records match this view.')=>`<p class="hp-empty hp-card">${enc(s)}</p>`;
const expiry=(n)=> n<0?`${-n} days overdue`: n===0?'Expires today':Number.isFinite(n)?`${n} days`:'No expiry';
const recordTitle=(t,summary)=>`<div class="hp-row hp-head"><h3>${enc(t)}</h3>${summary}</div>`;
const attachment=(p,record,title)=>!p?'':p.id?button(title,'file',record,`data-file="${enc(p.id)}"`):`<small>No file recorded.</small>`;
const allStatuses=(r,today)=>{const n=daysLeft(r.expires,today);return {n,key:bucket(n),tone:n<0?'danger':n<=30?'warn':n<=60?'neutral':'good'}};
const textMatch=(text,...terms)=>terms.join(' ').toLocaleLowerCase().includes(text.trim().toLocaleLowerCase());
export function mount(root,{api,area}){
 if(!api.canOpen(area)){root.innerHTML=empty('This section is not available for this role.');return ()=>{root.replaceChildren()}}
 const write=(r,role)=> Array.isArray(r.writeRoles)&&r.writeRoles.includes(role);
 const filters={search:'',type:'',bucket:'',project:'',team:''};
 let error='',open=null, destroyed=false,busy=false;
 const noticePane=notices=>!notices.length?'':`<details class="hp-card hp-notices"><summary>${notices.length} new or unread ${notices.length===1?'reminder':'reminders'}</summary>${notices.map(n=>`<div class="hp-row"><span>${enc(n.label)} · ${enc(n.employee)} (${enc(n.number)}) · ${n.stage===0?'Expired':`${n.stage}-day stage`}</span>${button('Mark read','dismiss',n.id)}</div>`).join('')}</details>`;
 function documentPane(rows){
  const filtered=rows.filter(r=>(!filters.type||r.type===filters.type)&&textMatch(filters.search,r.employee,r.number,r.type,r.project));
  const status=filtered.map(r=>({...r,...allStatuses(r,api.today)}));
  const notices=api.reminders();
  return `${types.some(type=>api.canCreate('documents',type))?`<div class="hp-actions hp-top-action">${button('Add document','add-document')}</div>`:''}<div class="hp-kpis" aria-label="Expiry buckets">${Object.entries(buckets).slice(0,4).map(([k,v])=>`<button type="button" data-action="bucket" data-id="${k}" aria-pressed="${filters.bucket===k}"><b>${status.filter(r=>r.key===k).length}</b>${v}</button>`).join('')}</div>
    <div class="hp-filters"><label>Search<input type="search" data-filter="search" placeholder="Name or number" value="${enc(filters.search)}"></label><label>Document type<select data-filter="type">${opt(types,filters.type,'All types')}</select></label></div>
    <p class="hp-note">Access follows your role and scope. Civil ID and Residence dates come from Employees. Track their renewal status here; update the dates in Employees. </p>
    ${noticePane(notices)}
    ${Object.entries(buckets).filter(([k])=>!filters.bucket||k===filters.bucket).map(([k,label])=>{const group=status.filter(r=>r.key===k).sort((a,b)=>a.n-b.n);return !group.length?'':`<section class="hp-group"><h2>${label}</h2>${group.map(r=>`<article class="hp-card">${recordTitle(r.type,pill(expiry(r.n),r.tone))}<p>${person(r)} · ${r.n<0?'Expired':'Expires'} ${date(r.expires)}</p><div class="hp-row"><span>Follow-up: ${enc(r.responsible?.[roleFor(r)]||roles[roleFor(r)])}</span>${pill(r.n<0&&r.status==='Not started'?'Overdue':r.status,r.tone)}</div>${r.renewed?`<small>Last renewed ${date(r.renewed)}</small>`:''}${write(r,roleFor(r))?(r.legacy?button('Update renewal status','legacy-document',r.id):button('Update renewal','document',r.id)):''}</article>`).join('')}</section>`}).join('')||empty()}`;
 }
 function checklistPane(rows){
  return `<aside class="hp-card hp-callout"><b>Record completion</b><p>Tick after completing the step in the original screen. This only records completion. It never disables an account, releases a bed, changes permissions or deletes data.</p></aside>${api.canCreate('checklists')?button('Start checklist','add-checklist'):''}`+ (rows.map(r=>{
   const count=checked(r,r.steps),total=r.steps.length;
   return `<article class="hp-card hp-checklist">${recordTitle(r.flow==='hire'?'New hire':'Exit',pill(`${count} of ${total} recorded`))}<p>${person(r)} · ${r.flow==='hire'?'Joined':'Last day'} ${date(r.event)}</p><progress value="${count}" max="${total}" aria-label="${r.flow==='hire'?'New hire':'Exit'} visible steps recorded"></progress><ul>${r.steps.map(([k,label,role])=>`<li><label><input type="checkbox" data-step="${enc(k)}" data-id="${enc(r.id)}" ${r.done[k]?'checked':''} ${r.done[k]||!write(r,role)||role==='equipment'?'disabled':''}><span>${enc(label)}${role==='equipment'?' <small>Unavailable until equipment proof is enabled</small>':''}${r.done[k]?`<small>Recorded ${date(r.done[k].date)}</small>`:''}</span></label><small>${enc(r.responsible?.[role]||roles[role])}</small></li>`).join('')}</ul></article>`;
  }).join('')||empty());
 }
 function trainingPane(rows){
  const scoped=rows.filter(r=>(!filters.project||r.project===filters.project)&&(!filters.team||r.jobRole===filters.team)).map(r=>({...r,computed:trainingState(daysLeft(r.expires,api.today))}));
  const count=s=>scoped.filter(r=>r.computed===s).length;
  return `<aside class="hp-card hp-callout"><b>Needs attention</b><p><strong>${count('Expired')} expired</strong> · ${count('Expiring')} within 30 days</p></aside>${api.canCreate('training')?button('Assign course','add-training'):''}<div class="hp-filters"><label>Project<select data-filter="project">${opt([...new Set(rows.map(r=>r.project))].sort(),filters.project,'All projects')}</select></label><label>Employee role<select data-filter="team">${opt([...new Set(rows.filter(r=>!filters.project||r.project===filters.project).map(r=>r.jobRole))].sort(),filters.team,'All roles')}</select></label></div>${scoped.map(r=>`<article class="hp-card"><div class="hp-row hp-head"><h3>${person(r)}</h3>${pill(r.computed,r.computed==='Expired'?'danger':r.computed==='Expiring'?'warn':r.computed==='Valid'?'good':'neutral')}</div><p>${enc(r.title)}${r.mandatory?' · <strong>Mandatory</strong>':''}</p><p><small>${enc(r.project)} · ${enc(r.jobRole)}</small></p><p><small>Responsible: ${enc(r.responsible?.training||roles.training)}</small></p><p>${enc(r.attendance)} · ${enc(r.result)}</p><p>${r.computed==='Expired'?'Expired ':r.expires?'Expires ':''}${r.expires?date(r.expires):'No expiry recorded'}</p><div class="hp-actions"><small>No certificate verified in this screen.</small>${write(r,'training')?button('Record result','training',r.id):''}</div></article>`).join('')||empty()}`;
 }
 function equipmentPane(rows){
  const map=new Map();for(const r of rows){if(!map.has(r.number))map.set(r.number,[]);map.get(r.number).push(r)}
  const service=rows.filter(maintenanceNeeded).length;
  return `<p class="hp-note hp-outline">Items held by employees appear here. Stock quantities stay in Inventory.</p><aside class="hp-card hp-callout"><b>Needs attention</b><p><strong>${service} ${service===1?'item needs':'items need'} maintenance</strong></p></aside>${api.canCreate('equipment')?button('Record handover','issue'):''}${[...map.values()].map(group=>`<section class="hp-group"><h2>${person(group[0])} · ${group.filter(r=>!r.returned).length?`${group.filter(r=>!r.returned).length} issued`:'Return history'}</h2><div class="hp-card hp-equipment">${group.map(r=>`<article>${recordTitle(r.title,pill(r.returned?'Returned':maintenanceNeeded(r)?r.condition:'In custody',maintenanceNeeded(r)?'warn':'good'))}<p>${date(r.returned||r.issued)}${r.category?' · '+enc(r.category):''} · ${enc((r.returnProof||r.issueProof).kind)} proof · ${enc(r.condition)}</p><p><small>Responsible: ${enc(r.responsible?.equipment||roles.equipment)}</small></p><div class="hp-actions">${attachment(r.issueProof,r.id,'Handover proof')}${attachment(r.returnProof,r.id,'Return proof')}${write(r,'equipment')&&!r.returned?button('Record return','return',r.id)+(api.maintenance?button('Add maintenance','maintenance',r.id):''):''}</div>${r.events.length?`<details><summary>Maintenance log (${r.events.length})</summary><ul>${r.events.map(e=>`<li>${date(e.date)} · ${enc(e.condition)} · ${enc(e.note)}</li>`).join('')}</ul></details>`:''}</article>`).join('')}</div></section>`).join('')||empty()}`;
 }
 const fileField=(label='Proof file')=>`<label>${label}<input name="file" type="file" accept="application/pdf,image/png,image/jpeg" ${label==='Certificate file (optional)'?'':'required'}></label>`;
 const proofFields=`<label>Proof type<select name="kind">${opt(['Signature','Photo'],'Signature')}</select></label>${fileField()}`;
 const peopleOptions=people=>'<option value="">Select employee</option>'+people.map(e=>`<option value="${enc(e.id||e.number)}">${enc(e.employee)} (${enc(e.number)}) · ${enc(e.project)}</option>`).join('');
 const peopleField=people=>`<label>Find employee<input name="employeeQuery" type="search" maxlength="100" placeholder="Enter a name or number"></label>${button('Search employees','people-search')}<label>Employee<select name="number" required>${peopleOptions(people)}</select></label>`;
 const condField=r=>`<label>Condition<select name="condition">${opt(condition,r?.condition||'Good')}</select></label>`;
 function form(r){
  if(!open)return '';
  let fields='',title='';switch(open.action){
   case 'add-document':{title='Add document';const kinds=types.filter(t=>api.canCreate('documents',t));fields=`<label>Document type<select name="type">${opt(kinds,kinds[0])}</select></label>${peopleField(api.peopleFor('documents',kinds[0]))}<label>Expiry date<input name="expires" type="date" required></label>`;break;}
   case 'add-checklist':title='Start checklist';fields=`${peopleField(api.peopleFor('checklists'))}<label>Checklist<select name="flow"><option value="hire">New hire</option><option value="exit">Exit</option></select></label><label>Join date or last day<input name="event" type="date" required></label>`;break;
   case 'add-training':title='Assign course';fields=`${peopleField(api.peopleFor('training'))}<label>Course<input name="title" maxlength="100" required></label><label><input type="checkbox" name="mandatory" value="yes"> Mandatory</label><label>Expiry date (optional)<input name="expires" type="date"></label>`;break;
   case 'legacy-document':title='Update renewal status';fields=`<p>Expiry in Employees: ${date(r.expires)}. Change the date in Employees after renewal.</p><label>Renewal status<select name="status">${opt(renewal.filter(x=>x!=='Renewed'),r.status)}</select></label>`;break;
   case 'document':title='Update renewal';fields=`<label>Expiry date<input name="expires" type="date" required value="${enc(r.expires)}"></label><label>Renewal status<select name="status">${opt(renewal,r.status)}</select></label>`;break;
   case 'training':title='Record training result';fields=`<label>Attendance<select name="attendance">${opt(['Scheduled','Attended','Absent'],r.attendance)}</select></label><label>Result<select name="result">${opt(['Pending','Passed','Failed'],r.result.split(' ')[0])}</select></label><label>Score (optional, %)<input name="score" type="number" min="0" max="100" value="${enc(r.result.match(/\((\d+)%\)/)?.[1]||'')}"></label><label>Expiry date (optional)<input name="expires" type="date" value="${enc(r.expires)}"></label><p>This saves the course record only. Certificate upload is not available.</p>`;break;
   case 'issue':title='Record equipment handover';fields=`${peopleField(api.equipmentPeople())}<label>Item name<input name="title" maxlength="100" required></label><label>Category<select name="category">${opt(categories,categories[0])}</select></label>${condField(r)}${proofFields}`;break;
   case 'return':title='Record equipment return';fields=condField(r)+proofFields;break;
   case 'maintenance':title='Add maintenance entry';fields=`${condField(r)}<label>What was done or found?<textarea name="note" maxlength="500" required></textarea></label>`;break;
   case 'step':title='Record completion?';fields=`<p>Confirm this step has already been completed: <strong>${enc(r.steps.find(s=>s[0]===open.step)?.[1])}</strong>.</p><p>This records completion only.</p>`;break;
   default:return '';
  }
  return `<dialog class="hp-dialog" aria-labelledby="hp-dialog-title"><form><h2 id="hp-dialog-title">${title}</h2><div class="hp-form-fields">${fields}</div><p class="hp-form-error" role="alert">${enc(error)}</p><div class="hp-actions"><button type="button" data-action="close">Cancel</button><button type="submit">Record</button></div></form></dialog>`;
 }
 function draw(){
  if(destroyed)return;
  const rows=api.rows(area),r=open&&rows.find(x=>x.id===open.id);
  const content={documents:documentPane,checklists:checklistPane,training:trainingPane,equipment:equipmentPane}[area](rows);
  const active=document.activeElement?.dataset.filter==='search';
  const wasOpen=root.querySelector('.hp-notices')?.open;
  root.innerHTML=`<div class="hp"><header class="hp-hero"><div><h1>${enc(titles[area])}</h1><p>${enc(subtitles[area])}</p></div><span aria-hidden="true">HM</span></header><div class="hp-content">${content}${error&&!open?`<p role="alert">${enc(error)}</p>`:''}</div>${open&&(!open.id||r)?form(r):''}</div>`;
  if(wasOpen&&root.querySelector('.hp-notices'))root.querySelector('.hp-notices').open=true;
  const d=root.querySelector('dialog');if(d){d.showModal();d.addEventListener('cancel',ev=>{ev.preventDefault();if(!busy)close()});}else if(active){const input=root.querySelector('[data-filter="search"]');input?.focus();input?.setSelectionRange(input.value.length,input.value.length);}
 }
 let returnFocus=null;
 function close(){open=null;error='';draw();if(returnFocus){const match=[...root.querySelectorAll('[data-action],[data-step]')].find(n=>n.dataset.action===returnFocus.action&&n.dataset.id===returnFocus.id&&n.dataset.step===returnFocus.step);match?.focus();returnFocus=null;}}
 async function applyForm(f){
  let p=Object.fromEntries(new FormData(f));
  const part=p.file?.size?{name:p.file.name,bytes:p.file}:null;
  switch(open.action){
   case 'add-document':await api.addDocument(p);break;
   case 'add-checklist':await api.addChecklist(p);break;
   case 'add-training':await api.addTraining(p);break;
   case 'legacy-document':await api.updateLegacyDocument(open.id,p.status,api.rows().find(r=>r.id===open.id)?.expires);break;
   case 'document':await api.updateDocument(open.id,p.status,p.expires);break;
   case 'training':await api.recordTraining(open.id,{...p,file:part});break;
   case 'issue':await api.issue({...p,proof:part&&{...part,kind:p.kind}});break;
   case 'return':await api.returnItem(open.id,part&&{...part,kind:p.kind},p.condition);break;
   case 'maintenance':await api.maintenance(open.id,p.note,p.condition);break;
   case 'step':await api.recordStep(open.id,open.step);break;
  }
 }
 let personSearch=0;
 async function updatePeople(f){
  const seq=++personSearch,box=f.elements.number,old=box.value,term=f.elements.employeeQuery.value;
  box.disabled=true;
  try{const rows=await api.searchPeople(area,f.elements.type?.value,term);if(seq!==personSearch||destroyed||!f.isConnected)return;box.innerHTML=peopleOptions(rows);if(rows.some(r=>(r.id||r.number)===old))box.value=old;f.querySelector('.hp-form-error').textContent=rows.length?'':'No employees match your access and search.';}
  catch(e){if(seq===personSearch&&!destroyed&&f.isConnected){box.innerHTML=peopleOptions([]);f.querySelector('.hp-form-error').textContent=e.message;}}
  finally{if(seq===personSearch)box.disabled=false;}
 }
 async function click(e){const b=e.target.closest('[data-action]');if(!b)return;const {action,id,key,file}=b.dataset;
  try{if(busy)return;if(action==='close') {close();return}
   if(action==='people-search'){await updatePeople(b.form);return;}
   if(action==='bucket'){filters.bucket=filters.bucket===id?'':id;draw();root.querySelector(`[data-action="bucket"][data-id="${CSS.escape(id)}"]`)?.focus();return;}
   if(action==='dismiss'){busy=true;b.disabled=true;try{await api.dismiss(id,key);if(!destroyed){draw();root.querySelector('.hp-notices summary')?.focus();}}finally{busy=false}return;}
   if(action==='file'){const blob=await api.attachment(area,id,file);if(destroyed)return;if(!blob)throw Error('The file is no longer available to this session.');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='hrmgr-private-proof';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
   returnFocus={...b.dataset};open={action,id};error='';draw();
  }catch(ex){error=ex.message;draw()}
 }
 function change(e){const b=e.target;if(open?.action==='add-document'&&b.name==='type'){updatePeople(b.form);return;}if(b.matches('[data-step]')){returnFocus={...b.dataset};open={action:'step',id:b.dataset.id,step:b.dataset.step};draw();return}if(!b.matches('select[data-filter]'))return;filters[b.dataset.filter]=b.value;if(b.dataset.filter==='project')filters.team='';draw();root.querySelector(`[data-filter="${b.dataset.filter}"]`)?.focus();}
 function input(e){if(e.target.dataset.filter==='search'){filters.search=e.target.value;draw();}}
 async function submit(e){e.preventDefault();if(busy||e.target.elements.number?.disabled)return;busy=true;const b=e.target.querySelector('[type=submit]');if(b)b.disabled=true;try{await applyForm(e.target);if(!destroyed)close()}catch(ex){if(!destroyed){error=ex.message;e.target.querySelector('.hp-form-error').textContent=error;}}finally{busy=false;if(b)b.disabled=false;}}
 root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('input',input);root.addEventListener('submit',submit);
 draw();
 return ()=>{destroyed=true;root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',input);root.removeEventListener('submit',submit);root.replaceChildren()};
}
