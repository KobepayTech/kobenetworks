import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from './payments.mjs'
new Function(readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0])
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_payments.sql','utf8'))
const env={DB:{prepare(q){let s=db.prepare(q);return {all:()=>({results:s.all()}),bind:(...a)=>({first:()=>s.get(...a),run:()=>s.run(...a)})}}}}
const origin='https://test.example',id='KW-'+crypto.randomUUID()
let input={id,name:'Test',email:'test@example.com',phone:'0700000000',plan:1,site:0,amount:1}
const call=(path,data)=>worker.fetch(new Request(origin+'/api/palm'+path,data?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)}:{}),env)
let count=0,d={transaction_id:id,order_id:'P123',currency:'TZS',amount:1000,status:'COMPLETED'}
globalThis.fetch=async(url,opts)=>{
 count++
 if(opts.body){let b=JSON.parse(opts.body);assert.equal(b.amount,1000);assert.equal(b.phone,'255700000000')}
 return Response.json({success:true,data:d},{status:opts.body?202:200})
}
assert.equal((await call('/start',input)).status,503)
env.PALMPESA_API_TOKEN='fake';env.PALMPESA_CALLBACK_URL='https://hooks.example/callback'
assert.equal((await (await call('/start',input)).json()).state,'INITIATING')
await call('/start',input)
assert.equal(count,1)
assert.equal((await call('/start',{...input,plan:2})).status,409)
async function check(){db.exec('UPDATE payments SET checked=0');return call('/check',{id})}
for(let [k,v] of Object.entries({amount:1,currency:'USD',transaction_id:'bad',order_id:'bad'})){
 let prev=d[k];d[k]=v;assert.equal((await check()).status,502);d[k]=prev
}
for(let state of ['PENDING','AMBIGUOUS','EXPIRED','COMPLETED']){
 d.status=state;let o=await(await check()).json();assert.equal(o.state,state);assert.equal(!!o.verified,state==='COMPLETED')
}
let n=count;await check();assert.equal(count,n)
let list=await(await call('')).json();assert.equal(list.records.length,1);assert.equal(list.records[0].fingerprint,undefined)
console.log('PalmPesa mock checks passed')
