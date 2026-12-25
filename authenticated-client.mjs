// Route-scoped provider client for the existing signed-in app session. No service key or REST table reads.
const KEYS={Employees:'name number ref',Leave:'from name number ref status to type',Attendance:'checkIn checkOut day name number outNext ref',Activity:'action entity time',Accommodation:'inDate name number outDate ref',Fleet:'contractExpiry name number ref registrationExpiry','Gate pass':'authority gateExpiry kind number ref vehicleExpiry',Planning:''};
const DECISION={employee:new Set(['Employees','Attendance','Leave']),'gate-pass-officer':new Set(['Gate pass']),'project-manager':new Set(['Employees','Attendance','Leave','Activity','Accommodation','Fleet','Planning']),'division-manager':new Set(['Employees','Attendance','Leave','Activity','Accommodation','Fleet','Planning'])};
const own=(x,k)=>Object.hasOwn(x,k);const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&(Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x);
const text=x=>typeof x==='string'&&x.trim()&&x.length<=180&&!/[\u0000-\u001f\u007f]/.test(x);
const matches=(row,k)=>Object.keys(row).sort().join(' ')===k;
const time=x=>x===null||(/^(?:[01]\d|2[0-3]):[0-5]\d$|^NP$/.test(x));
function validRow(screen,r){if(!r||!matches(r,KEYS[screen]))return false;
 if(screen==='Activity')return text(r.entity)&&text(r.action)&&typeof r.time==='string'&&Number.isFinite(Date.parse(r.time));
 if(!/^[a-f0-9]{64}$/.test(r.ref)||!/^\d{1,24}$/.test(r.number))return false;
 if(screen==='Gate pass')return text(r.authority)&&['person','vehicle'].includes(r.kind)&&(r.gateExpiry===null||date(r.gateExpiry))&&(r.vehicleExpiry===null||date(r.vehicleExpiry));
 if(!text(r.name))return false;
 if(screen==='Leave')return text(r.type)&&text(r.status)&&date(r.from)&&date(r.to)&&r.from<=r.to;
 if(screen==='Attendance')return date(r.day)&&time(r.checkIn)&&time(r.checkOut)&&typeof r.outNext==='boolean';
 if(screen==='Accommodation')return (r.inDate===null||date(r.inDate))&&(r.outDate===null||date(r.outDate));
 if(screen==='Fleet')return (r.registrationExpiry===null||date(r.registrationExpiry))&&(r.contractExpiry===null||date(r.contractExpiry));return screen==='Employees';
}
export function createAuthenticatedRoleReview({client,getSessionIdentity}){
 if(!client||typeof client.rpc!=='function'||typeof getSessionIdentity!=='function')throw Error('Authenticated client required');
 let active=null,serial=0,inFlight=null;
 const clear=()=>{active=null;serial++;inFlight?.abort();inFlight=null;};
 function select(x){clear();const identity=getSessionIdentity();if(!identity||!x||Object.keys(x).sort().join(' ')!=='role scope'||!own(DECISION,x.role)||(['project-manager','division-manager'].includes(x.role)?!text(x.scope):x.scope!==null))throw Error('Invalid role scope');active=Object.freeze({role:x.role,scope:x.scope,identity});return [...DECISION[x.role]];}
 async function read(screen,options={}){
  const c=active;if(!c||c.identity!==getSessionIdentity()||!DECISION[c.role].has(screen))throw Error('Review not available');
  if(!options||typeof options!=='object'||Object.keys(options).some(k=>!['dates','filter','cursor'].includes(k)))throw Error('Invalid options');
  const dateRange=options.dates??null,filter=options.filter??'',cursor=options.cursor??null;
  if(typeof filter!=='string'||filter.length>80||/[\u0000-\u001f\u007f]/.test(filter)||cursor!==null&&(typeof cursor!=='string'||!/^\d{1,4}\.\d{10}\.[a-f0-9]{64}$/.test(cursor)))throw Error('Invalid page or filter');
  const windowed=['project-manager','division-manager'].includes(c.role)&&['Leave','Attendance'].includes(screen);
  if(windowed?(!dateRange||!matches(dateRange,'from to')||!date(dateRange.from)||!date(dateRange.to)||dateRange.from>dateRange.to||Date.parse(dateRange.to)-Date.parse(dateRange.from)>30*86400000):dateRange!==null)throw Error('Invalid review dates');
  inFlight?.abort();const controller=new AbortController();inFlight=controller;const epoch=++serial;
  let q=client.rpc('hrmgr_prospective_role_read',{p_request:{role:c.role,scope:c.scope,screen,...(windowed?dateRange:{}),...(filter.trim()?{filter}:{}),...(cursor?{cursor}:{})}});if(typeof q.abortSignal==='function')q=q.abortSignal(controller.signal);
  const {data:r,error}=await q;if(controller.signal.aborted||serial!==epoch||active!==c||getSessionIdentity()!==c.identity)return null;
  if(error||!r||!matches(r,'page role rows scope screen status')||r.role!==c.role||r.scope!==c.scope||r.screen!==screen||!['available','person-required','placeholder','narrow-filter-required','refresh-required'].includes(r.status)||!Array.isArray(r.rows)||r.rows.length>50||!r.rows.every(x=>validRow(screen,x)))throw Error('Review could not be verified');
  if(r.status!=='available'){if(r.page!==null||r.rows.length)throw Error('Review could not be verified');return r;}
  const p=r.page,o=cursor?Number(cursor.split('.')[0]):0;
  if(!p||!matches(p,'end filtered nextCursor start total')||p.filtered!==!!filter.trim()||!Number.isSafeInteger(p.total)||p.total<0||p.total>2000||p.start!==(p.total?o+1:0)||p.end!==o+r.rows.length||p.end>p.total||(p.end<p.total?typeof p.nextCursor!=='string'||!new RegExp('^'+p.end+'\\.[0-9]{10}\\.[a-f0-9]{64}$').test(p.nextCursor):p.nextCursor!==null))throw Error('Review could not be verified');
  return r;
 }
 return Object.freeze({select,read,close:clear});
}
