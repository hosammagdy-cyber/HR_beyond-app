import {mountRolePilot} from './role-pilot-ui.mjs';
const pad=v=>String(v).padStart(2,'0');
export function kuwaitReviewWindow(now=new Date()){
 const v=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));const today=new Date(Date.UTC(Number(v.year),Number(v.month)-1,Number(v.day)));const from=new Date(today.getTime()-30*86400000);
 const f=d=>`${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;return{from:f(from),to:f(today)};
}
export function openOwnerRolePilot({client,currentSession,scopeCatalog,origin}){
 const identity=currentSession();if(!identity||!origin?.isConnected||document.getElementById('hr-role-pilot'))return false;
 const dialog=document.createElement('dialog'),host=document.createElement('div'),close=document.createElement('button');dialog.id='hr-role-pilot';dialog.setAttribute('aria-label','View as Role');dialog.style.cssText='width:min(660px,calc(100% - 24px));max-height:92dvh;overflow:auto;border:0;border-radius:15px;padding:16px;background:var(--bg,#f2f5fa);color:var(--ink,#162f49)';
 close.type='button';close.className='sec';close.textContent=document.documentElement.lang==='ar'?'إغلاق':'Close';dialog.append(close,host);document.body.append(dialog);
 const pilot=mountRolePilot({container:host,client,getSessionIdentity:currentSession,scopeCatalog,initialWindow:()=>kuwaitReviewWindow(),previewKind:'live-limited',language:document.documentElement.lang});
 let timer=0;function clean(){clearInterval(timer);pilot.close();dialog.remove();if(origin.isConnected)origin.focus({preventScroll:true});}dialog.addEventListener('close',clean,{once:true});close.onclick=()=>dialog.close();
 try{dialog.showModal();timer=setInterval(()=>{if(!dialog.isConnected){clean();return}if(currentSession()!==identity||!origin.isConnected)dialog.close()},250);}catch(_){clean();return false;}return true;
}
