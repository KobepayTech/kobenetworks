import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import worker from '../payments.mjs'
import {expiryMs,routerSettings,reconcilePaidPasses,getActivatedPass} from './activation.mjs'

test('passes use elapsed hours or calendar months in EAT',()=>{
 const from=Date.parse('2027-01-31T21:00:00+03:00')
 assert.equal(expiryMs({verified:from,amount:500})-from,43200000)
 assert.equal(expiryMs({verified:from,amount:18000}),Date.parse('2027-02-28T21:00:00+03:00'))
 assert.equal(expiryMs({verified:from,amount:60000}),Date.parse('2027-05-31T21:00:00+03:00'))
 assert.equal(expiryMs({verified:from,amount:42}),null)
})

test('only a verified TSh 500 payment powers one private RouterOS pass across retry and lost response',async()=>{
 const db=new DatabaseSync(':memory:')
 for(const f of ['0000_payments.sql','0001_mikrotik_passes.sql'])db.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'))
 const env={DB:{prepare(q){const s=db.prepare(q);return {bind:(...a)=>({first:()=>s.get(...a),all:()=>({results:s.all(...a)}),run:()=>({meta:{changes:s.run(...a).changes}})})}}},
   MIKROTIK_SITE:'0',MIKROTIK_REST_ORIGIN:'https://router.private.example',MIKROTIK_REST_USER:'bench',MIKROTIK_REST_PASSWORD:'test',MIKROTIK_PASS_KEY:'c'.repeat(64),
   PALMPESA_API_TOKEN:'mock',PALMPESA_CALLBACK_URL:'https://callbacks.example/payment'}
 const origin='https://console.example'
 const call=(path,body)=>worker.fetch(new Request(origin+'/api/palm/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),env)
 const id='KW-'+crypto.randomUUID(), another='KW-'+crypto.randomUUID()
 const device=new Map()
 let routerCreates=0, providerGets=0, palmStatus='PENDING', reportedAmount=500
 const old=globalThis.fetch
 globalThis.fetch=async(input,options)=>{
   const u=new URL(input)
   if(u.hostname==='palmpesa.co.tz'){
     if(options.method==='GET')providerGets++
     if(u.pathname.endsWith('/another')) throw Error('Other site must not be polled')
     return Response.json({success:true,data:{transaction_id:id,order_id:'test-order',amount:reportedAmount,currency:'TZS',status:palmStatus}},{status:options.method==='POST'?202:200})
   }
   assert.equal(u.origin,env.MIKROTIK_REST_ORIGIN)
   assert.equal(u.pathname,'/rest/ip/hotspot/user')
   assert.equal(options.redirect,'error')
   if(options.method==='PUT'){
     routerCreates++
     const item=JSON.parse(options.body)
     assert.equal(item.server,'kobe-hotspot')
     assert.equal(item.profile,'kobe-paid')
     assert.match(item.comment,/^kobe-paid:\d{10}$/)
     assert.equal(device.has(item.name),false)
     device.set(item.name,{...item,disabled:'false'})
     throw Error('Simulated response lost after RouterOS committed')
   }
   const match=device.get(u.searchParams.get('name'))
   return Response.json(match?[match]:[])
 }
 try {
   assert.equal(routerSettings({...env,MIKROTIK_REST_ORIGIN:'http://router.private.example'}),null)
   assert.equal((await call('start',{id,site:0,plan:0,name:'Test',phone:'0700000000',email:'test@example.com'})).status,200)
   db.prepare("INSERT INTO payments(id,provider,site,plan,amount,fingerprint,state,created,verified) VALUES(?,'another',1,'12-hour pass',500,'test','COMPLETED',?,?)").run(another,Date.now(),Date.now())
   await worker.scheduled({},env)
   assert.equal(routerCreates,0)
   assert.equal(providerGets,1)
   assert.equal((await call('pass',{id})).status,404)
   palmStatus='COMPLETED'
   reportedAmount=499
   db.exec('UPDATE payments SET checked=0')
   await worker.scheduled({},env)
   assert.equal(routerCreates,0)
   reportedAmount=500
   db.exec('UPDATE payments SET checked=0')
   await Promise.all([worker.scheduled({},env),worker.scheduled({},env),reconcilePaidPasses(env,routerSettings(env))])
   assert.equal(routerCreates,1)
   await worker.scheduled({},env)
   assert.equal(routerCreates,1)
   const res=await call('pass',{id})
   assert.equal(res.status,200)
   const pass=await res.json()
   const installed=device.get(pass.username)
   assert.equal(pass.password,installed.password)
   assert.equal(installed.comment,'kobe-paid:'+pass.expires/1000)
   const row=db.prepare('SELECT verified FROM payments WHERE id=?').get(id)
   assert.equal(Math.floor((row.verified+43200000)/1000)*1000,pass.expires)
   assert.equal(await getActivatedPass(env,routerSettings(env),another),null)
   db.prepare('UPDATE mikrotik_passes SET expires=? WHERE id=?').run(Math.floor(Date.now()/1000)-1,id)
   assert.equal((await call('pass',{id})).status,404)
 }finally {globalThis.fetch=old;db.close()}
})
