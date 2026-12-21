const kwID=/^KW-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
export function expiryMs(row) {
 const hour=3600000, times={500:12,1000:24,2500:72,5000:168}
 if(!Number.isSafeInteger(row.verified)||row.verified<=0) return null
 if(Object.hasOwn(times,row.amount)) return row.verified+times[row.amount]*hour
 const months=row.amount===18000?1:row.amount===60000?4:0
 if(!months) return null
 const eat=3*hour, d=new Date(row.verified+eat), day=d.getUTCDate()
 d.setUTCDate(1)
 d.setUTCMonth(d.getUTCMonth()+months)
 d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()))
 return d.getTime()-eat
}
export function routerSettings(e) {
 try {
  const url=new URL(e.MIKROTIK_REST_ORIGIN)
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash) return null
  const siteText=e.MIKROTIK_SITE
  if(!/^[0-2]$/.test(siteText??'')||!e.MIKROTIK_REST_USER||e.MIKROTIK_REST_USER.includes(':')||
   !e.MIKROTIK_REST_PASSWORD||!/^[0-9a-f]{64}$/.test(e.MIKROTIK_PASS_KEY??'')) return null
  const authority=btoa(e.MIKROTIK_REST_USER+':'+e.MIKROTIK_REST_PASSWORD)
  return {site:Number(siteText),url:url.origin,authority,key:e.MIKROTIK_PASS_KEY}
 }catch{return null}
}
async function passSecret(id,key) {
 const enc=new TextEncoder()
 const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode('kobewifi/hotspot/pass/v1/'+id))).slice(0,16),v=>v.toString(16).padStart(2,'0')).join('')
}
async function routerRequest(config,path,opts={}) {
 return fetch(config.url+'/rest/'+path,{...opts,redirect:'error',signal:AbortSignal.timeout(7000),
   headers:{Authorization:'Basic '+config.authority,'Content-Type':'application/json',Accept:'application/json'}})
}
async function lookupUser(config,username) {
 const query=new URLSearchParams({name:username,'.proplist':'name,server,profile,comment,disabled'})
 const r=await routerRequest(config,'ip/hotspot/user?'+query)
 if(!r.ok) throw new Error('Router lookup failed')
 const rows=await r.json()
 if(!Array.isArray(rows)||rows.length>1||rows.some(row=>row.name!==username)) throw new Error('Unexpected RouterOS lookup')
 return rows[0]
}
async function ensureUser(config,row,id,now) {
 const name=row.username
 const password=await passSecret(id,config.key)
 const expected={name,server:'kobe-hotspot',profile:'kobe-paid',comment:'kobe-paid:'+row.expires}
 let found=await lookupUser(config,name)
 if(!found){
  const remaining=row.expires-Math.max(Math.floor(Date.now()/1000),now)
  if(remaining<=0) return false
  try {
   const r=await routerRequest(config,'ip/hotspot/user',{method:'PUT',body:JSON.stringify({...expected,password,'limit-uptime':remaining+'s',disabled:'no'})})
   if(!r.ok) throw new Error('Router create not acknowledged')
  } catch { /* Read back even if the request committed but its response was lost. */ }
  found=await lookupUser(config,name)
 }
 if(!found) return false
 return Object.entries(expected).every(([k,v])=>found[k]===v)&&['false','no',false].includes(found.disabled)
}
async function keyId(config){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(config.key))),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function reconcilePaidPasses(e,config,nowMs=Date.now()) {
 const sql=(q,...args)=>e.DB.prepare(q).bind(...args)
 const rows=await sql(`SELECT p.id,p.amount,p.verified FROM payments p LEFT JOIN mikrotik_passes a ON a.id=p.id
   WHERE p.site=? AND p.verified IS NOT NULL AND p.state='COMPLETED' AND p.provider IS NOT NULL
     AND p.verified>? AND p.verified<=?
     AND p.amount IN (500,1000,2500,5000,18000,60000)
     AND (a.id IS NULL OR (a.activated IS NULL AND a.leased_until<=? AND a.expires>?))
   ORDER BY p.verified,p.id LIMIT 8`,config.site,nowMs-124*86400000,nowMs,nowMs,Math.floor(nowMs/1000)).all()
 const keyVersion=await keyId(config)
 let provisioned=0
 for(const row of rows.results){
  if(!kwID.test(row.id)) continue
  const now=Math.max(nowMs,Date.now()), expires=Math.floor(expiryMs(row)/1000)
  if(!expires) continue
  await sql('INSERT OR IGNORE INTO mikrotik_passes(id,site,username,expires,key_id) VALUES(?,?,?,?,?)',row.id,config.site,'kw-'+row.id.slice(3).replaceAll('-',''),expires,keyVersion).run()
  if(expires<=Math.floor(now/1000)) continue
  const lease=crypto.randomUUID()
  const claimed=await sql(`UPDATE mikrotik_passes SET lease=?,leased_until=? WHERE id=? AND site=? AND key_id=?
    AND activated IS NULL AND leased_until<=? AND expires>?`,lease,now+55000,row.id,config.site,keyVersion,now,Math.floor(now/1000)).run()
  if(Number(claimed.meta?.changes??claimed.changes)!==1) continue
  const pass=await sql('SELECT username,expires FROM mikrotik_passes WHERE id=? AND lease=?',row.id,lease).first()
  if(!pass) continue
  try {
   const installed=await ensureUser(config,pass,row.id,Math.floor(now/1000))
   const done=Date.now()
   if(installed&&done<pass.expires*1000) {
    const result=await sql('UPDATE mikrotik_passes SET activated=?,lease=NULL WHERE id=? AND lease=? AND leased_until>?',done,row.id,lease,done).run()
    provisioned+=Number(result.meta?.changes??result.changes)
    if(Number(result.meta?.changes??result.changes)===1)continue
   }
  }catch{ /* Never log router credentials or provider payloads. */ }
  await sql('UPDATE mikrotik_passes SET lease=NULL,leased_until=? WHERE id=? AND lease=? AND activated IS NULL',Date.now()+180000,row.id,lease).run()
 }
 return provisioned
}
export async function getActivatedPass(e,config,id) {
 if(!kwID.test(id)) return null
 const row=await e.DB.prepare('SELECT username,expires FROM mikrotik_passes WHERE id=? AND site=? AND key_id=? AND activated IS NOT NULL AND expires>?')
   .bind(id,config.site,await keyId(config),Math.floor(Date.now()/1000)).first()
 if(!row) return null
 return {username:row.username,password:await passSecret(id,config.key),expires:row.expires*1000}
}
