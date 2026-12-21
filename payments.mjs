import {routerSettings,reconcilePaidPasses,getActivatedPass} from './mikrotik/activation.mjs'
// Private operator console. Do not expose this Worker without access control.
const base='https://palmpesa.co.tz/api/v2/async/payments'
const plans=[['12-hour pass',500],['Day pass',1000],['3-day pass',2500],['Weekly pass',5000],['Monthly pass',18000],['Semester pass (4 months)',60000]]
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
const error=(message,status=400)=>reply({error:message},status)
const summary=({id,provider,plan,site,amount,state,created,verified})=>({id,provider,plan,site,amount,state,created,verified})
const ready=e=>!!e.PALMPESA_API_TOKEN?.trim() && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^\s#]+$/i.test(e.PALMPESA_CALLBACK_URL||'')
async function handle(req,e){
 const url=new URL(req.url), path=url.pathname
 if(path==='/'||path==='/index.html')return new Response(html,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})
 if(path==='/api/palm'&&req.method==='GET'){
  const rows=await e.DB.prepare('SELECT * FROM payments ORDER BY created DESC LIMIT 50').all()
  return reply({ready:ready(e),token:!!e.PALMPESA_API_TOKEN,callback:!!e.PALMPESA_CALLBACK_URL,plans,routerSite:routerSettings(e)?.site??null,records:rows.results.map(summary)})
 }
 if(!['/api/palm/start','/api/palm/check','/api/palm/pass'].includes(path))return error('Unknown route',404)
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return error('Invalid request',403)
 if(!ready(e))return error('PalmPesa configuration incomplete',503)
 const b=await req.json().catch(()=>null)
 if(!b||typeof b.id!=='string'||!/^KW-[a-f0-9-]{36}$/.test(b.id))return error('Invalid order')
 const sql=(q,...args)=>e.DB.prepare(q).bind(...args)
 const lookup=()=>sql('SELECT * FROM payments WHERE id=?',b.id).first()
 let row=await lookup(),body
 if(path.endsWith('/pass')){
  const config=routerSettings(e)
  if(!config)return error('Router activation is not configured',503)
  const pass=await getActivatedPass(e,config,b.id)
  return pass?reply(pass):error('Activated pass unavailable',404)
 }
 if(path.endsWith('/start')){
  const {site,plan,name,phone,email,id}=b
  if(!Number.isInteger(site)||site<0||site>2||!Number.isInteger(plan)||!plans[plan]||
    typeof name!=='string'||!name.trim()||name.length>255||typeof phone!=='string'||!/^0[67]\d{8}$/.test(phone)||
    typeof email!=='string'||email.length>254||!/^\S+@[^@\s]+\.\S+$/.test(email))return error('Check the customer details')
  const [label,amount]=plans[plan]
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([id,phone,email,name,site,plan,amount]))))).join('-')
  let reserved=false
  if(!row){
   const insert=await sql("INSERT OR IGNORE INTO payments(id,site,plan,amount,fingerprint,state,created) SELECT ?,?,?,?,?,'SUBMITTING',? WHERE (SELECT count(*) FROM payments WHERE created>?)<10",id,site,label,amount,fingerprint,Date.now(),Date.now()-60000).run()
   reserved=Number(insert.meta?.changes??insert.changes)===1
   row=await lookup()
   if(!row)return error('Wait a minute before trying again',429)
  }
  if(row.fingerprint!==fingerprint)return error('Order details changed. Check the original order.',409)
  if(row.provider)return reply(summary(row))
  if(!reserved)return error('Order pending or uncertain. Check the original transaction in PalmPesa before making another request.',409)
  body=JSON.stringify({transaction_id:id,phone:'255'+phone.slice(1),name,email,amount,currency:'TZS',callback_url:e.PALMPESA_CALLBACK_URL,buyer_remarks:'KobeWiFi '+label})
 }else{
  if(!row)return error('Order not found',404)
  if(!row.provider)return error('Check the merchant dashboard before retrying the original request.',409)
  if(row.verified||!await reserveCheck(e,row,4500))return reply(summary(await lookup()))
 }
 const issue=await reconcileProvider(row,e,body)
 return issue??reply(summary(await lookup()))
}
async function reserveCheck(e,row,interval) {
 const now=Date.now()
 const result=await e.DB.prepare('UPDATE payments SET checked=? WHERE id=? AND verified IS NULL AND checked<=?')
  .bind(now,row.id,now-interval).run()
 return Number(result.meta?.changes??result.changes)===1
}
async function reconcileProvider(row,e,body) {
 const sql=(q,...args)=>e.DB.prepare(q).bind(...args)
 const r=await fetch(body?base:base+'/'+encodeURIComponent(row.provider),{method:body?'POST':'GET',redirect:'error',body,signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+e.PALMPESA_API_TOKEN.trim(),Accept:'application/json','Content-Type':'application/json'}})
 if(!r.ok)return error([401,403].includes(r.status)?'Check PalmPesa credentials and merchant approval.':'PalmPesa could not confirm this request. Check the original order.',502)
 const payload=await r.json(),d=payload.data
 if(!payload.success||!d||d.transaction_id!==row.id||d.amount!==row.amount||d.currency!=='TZS'||typeof d.order_id!=='string'||!/^[-_a-zA-Z0-9]{1,191}$/.test(d.order_id)||(!body&&row.provider!==d.order_id))return error('Payment identity or amount mismatch',502)
 const state=body?'INITIATING':d.status
 if(!/^(INITIATING|PENDING|COMPLETED|AMBIGUOUS|CANCELLED|EXPIRED|INITIATION_FAILED|FAILED|REJECTED|DECLINED|TIMEOUT)$/.test(state))return error('Unconfirmed status',502)
 await sql('UPDATE payments SET provider=?,state=?,verified=? WHERE id=? AND verified IS NULL AND (provider IS NULL OR provider=?)',d.order_id,state,state==='COMPLETED'?Date.now():null,row.id,d.order_id).run()
 return null
}
export default {
 async fetch(req,e){try{return await handle(req,e)}catch{return error('Service unavailable. Verify the original order before retrying.',503)}},
 async scheduled(_event,e){
  const config=routerSettings(e)
  if(!config) return
  if(ready(e)){
   const now=Date.now()
   const pending=await e.DB.prepare(`SELECT * FROM payments WHERE site=? AND provider IS NOT NULL AND verified IS NULL
     AND state IN ('INITIATING','PENDING','AMBIGUOUS','EXPIRED','TIMEOUT') AND created>?
     AND checked<=CASE WHEN created>? THEN ? ELSE ? END ORDER BY checked,created LIMIT 8`)
    .bind(config.site,now-48*3600000,now-15*60000,now-55000,now-15*60000).all()
   // Bound concurrent provider work so polling does not stall already paid activations.
   await Promise.allSettled(pending.results.map(async row=>{
    if(await reserveCheck(e,row,now-row.created<15*60000?55000:15*60000))
     await reconcileProvider(row,e)
   }))
  }
  return reconcilePaidPasses(e,config)
 }
}
