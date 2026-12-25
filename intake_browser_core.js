// Local-only source reader. Never send the File, name, OCR text or imported status to the server.
export function validISO(x){return /^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x}
const allowedTypes=new Set(['annual','emergency','sick','unpaid']);
const check=(employee,kind,a,z)=>{
 const n=String(employee??'').trim(),k=String(kind??'').trim().toLowerCase();
 if(!/^\d{1,12}$/.test(n)||!allowedTypes.has(k)||!validISO(a)||!validISO(z)||z<a)throw Error('Review employee, leave type and dates.');
 return {employee_no:n,leave_type:k,start:a,end:z};
};
export function pdfFields(text){
 const find=(label)=>{const a=[...text.matchAll(new RegExp('^\\s*'+label+':\\s*([^\\r\\n]+?)\\s*$','gim'))]; if(a.length!==1)throw Error('Required field missing or ambiguous.');return a[0][1].trim()};
 const day=(s)=>{if(!/^\d{2}\/\d{2}\/\d{4}$/.test(s))throw Error('Ambiguous date.');return s.split('/').reverse().join('-')};
 return [check(find('Employee No'),find('Leave Type'),day(find('Start Date')),day(find('End Date')))];
}
export async function parsePDF(buf, progress, signal){
 const u=new Uint8Array(buf); if(String.fromCharCode(...u.subarray(0,5))!=='%PDF-')throw Error('Not a PDF.');
 let task,pdf,worker,body,canvas;
 const abort=()=>{if(worker)void worker.terminate();if(task)void task.destroy().catch(()=>{})};signal?.addEventListener('abort',abort,{once:true});
 try{
  signal?.throwIfAborted();
  const lib=await import('./pdf.mjs');lib.GlobalWorkerOptions.workerSrc='./leave-intake-assets/pdf.worker.mjs';
  signal?.throwIfAborted();task=lib.getDocument({data:u.slice(),disableFontFace:true,isEvalSupported:false,useSystemFonts:false});pdf=await task.promise;
  if(pdf.numPages!==1)throw Error('Multi-page forms need manual review.');
  const page=await pdf.getPage(1); const text=await page.getTextContent();
  if(text.items.some(x=>x.str)){
   body=text.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('');
   try{return pdfFields(body)}catch(_){}finally{body=null}
  }
  const v=page.getViewport({scale:2.2}); if(v.width*v.height>6000000)throw Error('PDF page is too large for private reading.');
  canvas=document.createElement('canvas');canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);
  await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport:v}).promise;
  progress('Reading on this device…');
  worker=await Tesseract.createWorker('eng',1,{corePath:'./leave-intake-assets/tesseract-core-lstm.wasm.js',langPath:'./leave-intake-assets/',workerPath:'./leave-intake-assets/worker.min.js',cacheMethod:'none',workerBlobURL:false});
  signal?.throwIfAborted();await worker.setParameters({tessedit_pageseg_mode:'6'});
  const r=await worker.recognize(canvas);body=r.data.text;return pdfFields(body);
 }finally{
  signal?.removeEventListener('abort',abort);body=null;if(canvas){canvas.width=0;canvas.height=0;canvas=null}if(worker&&!signal?.aborted)await worker.terminate();if(worker&&signal?.aborted)void worker.terminate();if(task&&!signal?.aborted)await task.destroy();
 }
}
// Bound workbook inflation before the worksheet reader, and reject macros and external workbook links.
function inspectWorkbookZip(buf){
 const a=new Uint8Array(buf),d=new DataView(buf); let marker=-1;
 if(a.length<22||d.getUint32(0,true)!==0x04034b50)throw Error('Choose a valid XLSX workbook.');
 for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(d.getUint32(i,true)===0x06054b50){marker=i;break;}
 if(marker<0||d.getUint16(marker+4,true)||d.getUint16(marker+6,true))throw Error('Unsupported workbook container.');
 const n=d.getUint16(marker+10,true),size=d.getUint32(marker+12,true);let pos=d.getUint32(marker+16,true),total=0;
 if(n<1||n>160||pos+size>marker)throw Error('Workbook exceeds review limits.');
 for(let i=0;i<n;i++){
  if(pos+46>marker||d.getUint32(pos,true)!==0x02014b50||(d.getUint16(pos+8,true)&1))throw Error('Invalid or encrypted workbook.');
  const length=d.getUint16(pos+28,true),extra=d.getUint16(pos+30,true),comment=d.getUint16(pos+32,true);
  total+=d.getUint32(pos+24,true);if(total>24*1024*1024||pos+46+length+extra+comment>marker)throw Error('Workbook exceeds review limits.');
  const name=new TextDecoder().decode(a.subarray(pos+46,pos+46+length)).toLowerCase();
  if(name.includes('externallinks/')||name.endsWith('vbaproject.bin'))throw Error('Macros and linked workbooks are not imported.');
  pos+=46+length+extra+comment;
 }
}
export function parseWorkbook(buf){
 inspectWorkbookZip(buf);
 const wk=XLSX.read(buf,{type:'array',cellFormula:true,cellDates:false});
 if(wk.Workbook?.WBProps?.date1904||!wk.SheetNames.length||wk.SheetNames.some(s=>!['Leaves','Sick'].includes(s)))throw Error('Use a Leave workbook with Leaves or Sick sheets.');
 const output=[];
 const day=x=>{if(typeof x==='string'&&validISO(x.trim()))return x.trim();if(Number.isInteger(x)&&x>61){const v=XLSX.SSF.parse_date_code(x);if(v?.y)return [v.y,String(v.m).padStart(2,'0'),String(v.d).padStart(2,'0')].join('-')}throw Error('Ambiguous or missing date.');};
 for(const name of wk.SheetNames){
  const ws=wk.Sheets[name];if(!ws['!ref'])continue;
  const range=XLSX.utils.decode_range(ws['!ref']);if(range.e.r>1003||range.e.c>30)throw Error('Workbook needs review.');
  if(Object.entries(ws).some(([k,v])=>!k.startsWith('!')&&v?.f))throw Error('Formula cells are not imported.');
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:null});const lead=rows.findIndex((r,i)=>i<6&&r?.some(x=>String(x).trim().toLowerCase()==='employee id'));if(lead<0)throw Error('Missing Employee ID heading.');
  const h=rows[lead].map(x=>String(x??'').trim().toLowerCase());const keys=['employee id','leave type','start','end'];if(keys.some(k=>h.filter(v=>v===k).length!==1))throw Error('Invalid column layout.');
  for(const r of rows.slice(lead+1)){
    if(!r?.some(v=>v!==null&&String(v).trim()))continue;
    const v=keys.map(k=>r[h.indexOf(k)]);const item=check(v[0],v[1],day(v[2]),day(v[3]));
    if((item.leave_type==='sick')!==(name==='Sick'))throw Error('Wrong leave type for sheet.');
    const sheetStatus=String(r[h.indexOf('status')]??'').trim().toLowerCase();
    if(!['','approved','on leave','starting later'].includes(sheetStatus))throw Error('This workbook includes a status that needs the existing review path.');
    output.push(item);
  }
 }
 if(!output.length||output.length>500)throw Error('Workbook has no usable rows or exceeds review limits.');
 const result=[...new Map(output.map(x=>[JSON.stringify(x),x])).values()]; if(result.length>40)throw Error('Review up to 40 leaves at a time.');return result;
}
