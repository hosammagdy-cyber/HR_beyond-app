const keys={'Passport':'passport','Driving license':'driving_license','Medical certificate':'medical_certificate','Professional certificate':'professional_certificate'};
const condition=s=>s.toLowerCase().replaceAll(' ','_');
import {mount} from './ui.mjs';
export function createAuthenticatedStaffProvider({client,currentAccount}){
 if(!client?.rpc||!client?.storage||typeof currentAccount!=='function')throw Error('Existing HRMgr session connection is required.');
 const bucket='hrmgr-staff-ops-private';let cap=null,epoch=0;
 const validAreas=new Set(['documents','checklists','training']);
 const fail=()=>new Error('This action is unavailable for the current HRMgr session.');
 const clear=()=>{epoch++;cap=null;};
 const ctx=async(account,signal)=>{
  if(!account||currentAccount()!==account||signal?.aborted)throw fail();
  const {data,error}=await client.auth.getSession();
  if(error||data?.session?.user?.id!==account||currentAccount()!==account||signal?.aborted)throw fail();
 };
 const call=async(account,method,args,signal)=>{
  await ctx(account,signal);let req=client.rpc(method,args);if(signal)req=req.abortSignal(signal);
  const {data,error}=await req;if(error||currentAccount()!==account||signal?.aborted)throw fail();return data;
 };
 const rpc=(account,name,payload={},signal)=>call(account,'hrmgr_staff_op',{p_actor:account,p_action:name,p_input:payload},signal);
 const filePath=(key,area,parent)=>typeof key==='string'&&new RegExp(`^${area}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(png|jpeg|pdf)$`).test(key)&&key.split('/')[1]===parent;
 return {grant:()=>cap,clear,async connect(){
  const generation=++epoch,account=currentAccount();if(cap?.account!==account)cap=null;
  const ctrl=new AbortController();let timer;
  const timebox=new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(fail());},2500)});
  try{
   const row=await Promise.race([call(account,'hrmgr_staff_scope',{p_actor:account},ctrl.signal),timebox]);if(generation!==epoch||currentAccount()!==account)return false;
   const areas=row?.areas;
   if(!Array.isArray(areas)||!areas.length||!areas.every(a=>validAreas.has(a))){cap=null;return false;}
   let centralExpiry=false;
   // Production-shaped candidate keeps the Civil ID/Residence cutover code inert.
   // Revisit only after the old-client gate and explicit approval. No producer/claim is invoked here.
   if(generation!==epoch||currentAccount()!==account)return false;
   if(cap&&cap.account===account&&cap.centralExpiry===centralExpiry&&cap.areas.join(',')===areas.join(',')){cap.until=Date.now()+120000;return true;}
   cap={account,areas:Object.freeze([...areas]),centralExpiry,until:Date.now()+120000};return true;
  }catch(_){if(generation===epoch)cap=null;return false;}finally{clearTimeout(timer);}
 },
 async prepare({account:who,area,signal}){
  const grant=cap,account=who;if(!grant||grant.account!==account||currentAccount()!==account||!grant.areas.includes(area)||signal.aborted)return null;
  const ok=()=>!signal.aborted&&grant===cap&&Date.now()<grant.until&&currentAccount()===account;
  const use=async(name,payload)=>{if(!ok())throw fail();return rpc(account,name,payload,signal)};
  const refresh=()=>use('snapshot',{p_area:area});const sync=()=>Promise.resolve([]); // All replacement reminders remain off in this release candidate.
  let [state,choice,notices]=await Promise.all([refresh(),use('people',{p_area:area}),sync()]);
  async function mutate(name,args){await use(name,args);if(ok())[state,notices]=await Promise.all([refresh(),sync()]);}
  const slot=(a,t)=>a==='documents'?keys[t]:a;
  const eligible=(a,t)=>choice.rows.filter(r=>r.slots.includes(slot(a,t)));
  async function searchPeople(a,t,term){return (await use('people',{p_area:a,p_query:term,p_slot:slot(a,t)})).rows;}
  const api={get today(){return state.today},canOpen:a=>a===area,rows:()=>state.rows,metadataOnly:true,reminders:()=>notices,dismiss:(id)=>mutate('alert_read',{p_id:id,p_area:area}),peopleFor:eligible,equipmentPeople:()=>eligible('equipment'),searchPeople,canCreate:(a,t)=>choice.slots.includes(slot(a,t)),
   addDocument:p=>mutate('add_document',{p_person:p.number,p_category:keys[p.type],p_expiry:p.expires}),
   addChecklist:p=>mutate('add_checklist',{p_person:p.number,p_flow:p.flow,p_event:p.event}),
   addTraining:p=>mutate('add_training',{p_person:p.number,p_course:p.title,p_mandatory:p.mandatory==='yes',p_expires:p.expires||null}),
   async updateDocument(id,status,expires){const states={'Not started':'not_started','In progress':'pending','Submitted':'submitted','Awaiting replacement':'awaiting_replacement','Renewed':'not_started'};if(status==='Renewed'&&state.rows.find(r=>r.id===id)?.expires===expires)throw Error('Enter a new expiry when recording a renewal.');return mutate('renew',{p_id:id,p_expiry:expires,p_status:states[status],p_is_renewal:status==='Renewed'});},
   updateLegacyDocument:(id,status,expires)=>mutate('legacy_renewal',{p_record:id,p_current_expiry:expires,p_status:{'Not started':'not_started','In progress':'pending','Submitted':'submitted','Awaiting replacement':'awaiting_replacement'}[status]}),
   recordStep:(id,step)=>mutate('record_step',{p_id:step}),
   recordTraining:(id,p)=>mutate('apply_training',{p_id:id,p_attendance:p.attendance.toLowerCase(),p_result:p.result.toLowerCase(),p_score:p.score===''?null:Number(p.score),p_expires:p.expires||null,p_expiry_supplied:true}),
  };
  return (root,{active})=>{if(!active()||!ok())return;return mount(root,{area,api});};
 }};
}
