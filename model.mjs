export const types = ['Civil ID', 'Passport', 'Residence', 'Driving license', 'Medical certificate', 'Professional certificate'];
export const renewal = ['Not started', 'In progress', 'Submitted', 'Awaiting replacement', 'Renewed'];
export const roles = {hr:'HR officer',fleet:'Fleet officer',training:'Training lead',team:'Team lead',housing:'Housing officer',equipment:'Custody officer',payroll:'Payroll officer',owner:'Owner'};
export const documentsRoles = ['hr','hr','hr','fleet','hr','training'];
export const steps = {
  hire: [ ['identity','Civil ID and passport received','hr'], ['contract','Contract filed','hr'], ['card','Employee card created','hr'], ['induction','Safety induction recorded','team'], ['account','App account invited and approved','owner'], ['bed','Bed assignment confirmed','housing'], ['issue','Equipment handover recorded','equipment'], ['training','Training assigned','team'], ['medical','Medical certificate on file','hr'], ['roster','Project roster updated','hr'] ],
  exit: [ ['return','Equipment and custody returned','equipment'], ['clearance','Accommodation cleared and bed released','housing'], ['settlement','Final settlement prepared','payroll'], ['disable','App account disabled','owner'], ['revoke','Role permissions revoked','owner'] ]
};
export const categories = ['Phone','Radio','Tools','Safety equipment','Keys'];
export const condition = ['Good','Worn','Damaged','Needs service'];
export const todayKuwait = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const serial = x => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x ?? '')) return NaN;
  const d = new Date(x+'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === x ? +d / 86400000 : NaN;
};
export const daysLeft = (expiry, today) => serial(expiry)-serial(today);
export const bucket = d => !Number.isFinite(d) ? 'unknown' : d < 0 ? 'expired' : d <= 30 ? '0-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : 'later';
export const milestone = d => !Number.isFinite(d) || d < 0 || d > 90 ? null : d <= 30 ? 30 : d <= 60 ? 60 : 90;
export const milestoneKey = (row,d) => JSON.stringify([row.id,row.expires,milestone(d)]);
export const checked = (row, permitted) => permitted.filter(([k]) => row.done?.[k]).length;
export const rolesFor = row => steps[row.flow] ?? [];
export const trainingState = d => !Number.isFinite(d) ? 'No expiry' : d<0 ? 'Expired' : d<=30 ? 'Expiring' : 'Valid';
export const maintenanceNeeded = r => !r.returned && ['Damaged','Needs service'].includes(r.condition);
export const roleFor = r => documentsRoles[types.indexOf(r.type)];
export const viewStep = (actor,r,[, , key]) => scope(actor, r, key);
export function scope(actor,r,role){
  if(!actor?.id || actor.disabled || !r || !role) return false;
  if(actor.role==='owner') return true;
  if(r.ownerOnly) return false;
  return (actor.grants?.[role] ?? []).some(g=>g.project===r.project&&(!g.team||g.team===r.team)&&!g.exceptTeams?.includes(r.team));
}
export function canWrite(actor,r,role){return !actor?.readOnly&&scope(actor,r,role)}
export function visible(actor,area,r){
 if(area==='documents') return scope(actor,r,roleFor(r));
 if(area==='training') return scope(actor,r,'training')||scope(actor,r,'team');
 if(area==='checklists') return rolesFor(r).some(s=>viewStep(actor,r,s));
 if(area==='equipment') return scope(actor,r,'equipment');
 return false;
}
export const canOpen = (actor,area) => !!actor?.id&&!actor.disabled&&(actor.role==='owner'||({documents:documentsRoles,training:['training','team'],checklists:Object.keys(roles),equipment:['equipment']}[area]??[]).some(r=>actor.grants?.[r]?.length));
export function projectRow(actor,area,r){
 if(!visible(actor,area,r))return null;
 const shared = { ...r };
 if(area==='checklists'){
  shared.steps = rolesFor(r).filter(s=>viewStep(actor,r,s));
  shared.done = Object.fromEntries(shared.steps.filter(([k])=>r.done[k]).map(([k])=>[k,r.done[k]]));
 }
 return shared;
}
export const allowedFileTypes = ['application/pdf','image/jpeg','image/png'];
