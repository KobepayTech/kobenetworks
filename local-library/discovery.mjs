import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {stat,realpath,mkdir,rename,rm} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {safeMediaPath} from './drive-catalog.mjs';
const exec=promisify(execFile);

// Preview files are deliberately separate from the paid stream. Never pass a
// guest-supplied position, filename or range to a source transcoder.
export async function clipTarget(cache,item,root){
 const file=await safeMediaPath(item.root||root,item.root?item.file:join(root,item.file));
 if(!file)return null;
 const info=await stat(file);
 const key=createHash('sha256').update(JSON.stringify([item.id,file,info.size,info.mtimeMs])).digest('hex');
 return {file,clip:join(cache,key+(item.kind==='music'?'.m4a':'.mp4'))};
}
export async function clipPath(cache,item,root){
 if(!cache)return null;
 try{
  const target=await clipTarget(cache,item,root);
  return target&&await safeMediaPath(cache,target.clip);
 }catch{return null}
}
export async function prepareClips(folder,entries,root){
 await mkdir(resolve(folder),{recursive:true,mode:0o700});
 const cache=await realpath(folder);
 let made=0,failed=0;
 for(const item of entries){
  let tmp;
  try{
   if(await clipPath(cache,item,root))continue;
   const {file,clip}=await clipTarget(cache,item,root);
   const opts={timeout:90000,windowsHide:true};
   const {stdout}=await exec('ffprobe',['-v','error','-protocol_whitelist','file','-show_entries','format=duration','-of','csv=p=0',file],opts);
   const duration=Number(stdout);
   if(!Number.isFinite(duration)||duration<10)continue;
   tmp=clip+'.'+randomUUID()+'.mp4';
   const video=item.kind==='music'?['-vn']:['-map','0:v:0','-vf','scale=480:-2','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast'];
   await exec('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file','-ss',String(Math.min(20,duration*.1)),'-i',file,'-t',String(Math.min(15,duration*.2)),...video,'-map','0:a:0?','-c:a','aac','-b:a','96k','-map_metadata','-1','-map_chapters','-1','-movflags','+faststart',tmp],opts);
   await rename(tmp,clip);made++;
  }catch{failed++;if(tmp)await rm(tmp,{force:true});}
 }
 return {made,failed};
}

export const planList=[['12-hour pass',500,12],['Day pass',1000,24],['3-day pass',2500,72],['Weekly pass',5000,168],['Monthly pass',18000,null],['Semester pass (4 months)',60000,null]];
export function expiry(start,plan){
 const hours=planList[plan][2];
 if(hours)return start+hours*3600000;
 const date=new Date(start+10800000),day=date.getUTCDate();
 date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+(plan===4?1:4));
 const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
 date.setUTCDate(Math.min(day,last));return date.getTime()-10800000;
}
// Only the server contacts the restricted operator checkout. No merchant
// credentials, callback claims or client-supplied amounts enter a pass.
export function paymentService(env){
 if(!env.KOBE_CHECKOUT_ORIGIN)return null;
 const origin=new URL(env.KOBE_CHECKOUT_ORIGIN).origin;
 const site=Number(env.KOBE_SITE);
 if(!origin.startsWith('https://')||!env.KOBE_ACCESS_ID||!env.KOBE_ACCESS_SECRET||![0,1,2].includes(site))throw Error('Check private payment service settings');
 return async (op,input)=>{
  if(op==='start'){
   const info=await fetch(origin+'/api/palm',{redirect:'error',signal:AbortSignal.timeout(6000),headers:{'CF-Access-Client-Id':env.KOBE_ACCESS_ID,'CF-Access-Client-Secret':env.KOBE_ACCESS_SECRET}});
   const menu=await info.json();
   if(!info.ok||!menu.ready||planList.some(([label,price],i)=>menu.plans?.[i]?.[0]!==label||menu.plans[i][1]!==price))throw Error('Check operator price list');
  }
  const result=await fetch(origin+'/api/palm/'+op,{method:'POST',redirect:'error',signal:AbortSignal.timeout(16000),
   headers:{Origin:origin,'Content-Type':'application/json','CF-Access-Client-Id':env.KOBE_ACCESS_ID,'CF-Access-Client-Secret':env.KOBE_ACCESS_SECRET},
   body:JSON.stringify({...input,site})});
  if(!result.ok)throw Error('Check the original order before retrying');
  return result.json();
 };
}
export const payForm=`<form id="pay"><label>Choose your WiFi pass<select name="plan">${planList.map(([label,price],i)=>'<option value="'+i+'">'+label+' · TSh '+price.toLocaleString('en-US')+'</option>').join('')}</select></label>
<label>Mobile money number<input required name="phone" type="tel" placeholder="07XXXXXXXX" pattern="0[67][0-9]{8}"></label>
<label>Name<input required name="name" maxlength="255"></label>
<label>Email<input required name="email" type="email" maxlength="254"></label>
<button>Request mobile payment</button></form><p id="pay-state" role="status"></p><button type="button" id="check" hidden>Check payment</button>`;
export const paymentScript=`
const form=document.querySelector('#pay');
if(form){
 const state=document.querySelector('#pay-state'), check=document.querySelector('#check');
 let busy=false,timer,attempts=0;
 async function request(op,data={}){
  if(busy)return;
  clearTimeout(timer);busy=true;check.hidden=true;form.hidden=true;
  state.textContent='Checking payment…';
  try{
   const response=await fetch('/payment/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const result=await response.json();
   if(result.path){location.assign(result.path);return}
   if(result.empty){form.hidden=false;state.textContent='';return}
   if(result.failed){form.hidden=false;state.textContent='Payment declined. Check your details.';return}
   if(!response.ok)throw Error();
   state.textContent='Approve the request on your phone. Your selection will open after confirmation.';
   if(++attempts<36)timer=setTimeout(()=>request('check'),5500);
  }catch{state.textContent='Unable to confirm. Check the original request before paying again.'}
  finally{busy=false;check.hidden=false}
 }
 form.onsubmit=e=>{e.preventDefault();const data=Object.fromEntries(new FormData(form));data.plan=Number(data.plan);data.title=document.querySelector('#pass-gate [name=title]').value;request('start',data)};
 check.onclick=()=>request('check');
 if(document.cookie.includes('kw_pending=1'))request('check');
}`;

// Only opaque token hashes and entitlement metadata are stored here.
export async function receipts(path){
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(path);
 db.exec('CREATE TABLE IF NOT EXISTS receipt(token TEXT PRIMARY KEY, payload TEXT NOT NULL, until_ms INTEGER NOT NULL)');
 return {
  save(token,value,until){db.prepare('INSERT OR REPLACE INTO receipt VALUES(?,?,?)').run(token,JSON.stringify(value),until)},
  get(token,time){const row=db.prepare('SELECT payload FROM receipt WHERE token=? AND until_ms>?').get(token,time);return row&&JSON.parse(row.payload)},
  remove(token){db.prepare('DELETE FROM receipt WHERE token=?').run(token)},
  clean(time){db.prepare('DELETE FROM receipt WHERE until_ms<=?').run(time)},
  close(){db.close()}
 };
}
