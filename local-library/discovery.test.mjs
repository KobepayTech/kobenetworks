import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync as exec} from 'node:child_process';
import {createLibrary} from './server.mjs';
import {paymentScript,paymentService} from './discovery.mjs';
test('guest movie and music samples, scoped checkout and paid playback',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'kobe-samples-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const music=join(dir,'music'),movies=join(dir,'movies'),configPath=join(dir,'site.json');
 await mkdir(music);await mkdir(movies);
 const cfg={mediaFolders:[{kind:'music',path:music},{kind:'movies',path:movies}],browseBeforePass:true,previewFolder:join(dir,'samples')};
 await writeFile(configPath,JSON.stringify(cfg));
 exec('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=240x136:r=5','-t','20','-c:v','libx264',join(movies,'Morning.mp4')]);
 exec('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=380','-t','20',join(music,'Morning Song.mp3')]);
 assert.deepEqual(await createLibrary({configPath,buildOnly:true}),{made:2,failed:0});
 let amount=500,clock=Date.now(),state='PENDING',starts=0;
 const payments=async(op,{id})=>{
  if(op==='start')starts++;
  return {id,state,amount,verified:clock,plan:'12-hour pass'};
 };
 let server=await createLibrary({configPath,payments,secureCookie:false,now:()=>clock});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>server.close());
 let base='http://127.0.0.1:'+server.address().port;
 const get=(path,Cookie='')=>fetch(base+path,{headers:{Cookie}});
 const page=await(await get('/?q=morning')).text();
 assert.match(page,/Request mobile payment/);assert.doesNotMatch(page,/KTV|without data/i);
 const ids=[...page.matchAll(/src="\/preview\/([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,2);
 for(const id of ids){
  const res=await get('/preview/'+id);assert.equal(res.status,200);
  const path=join(dir,id+'.mp4');await writeFile(path,new Uint8Array(await res.arrayBuffer()));
  const sec=Number(exec('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',path]));
  assert.ok(sec>3&&sec<5);
  assert.equal((await get('/stream/'+id)).status,403);
  assert.equal((await fetch(base+'/preview/'+id,{headers:{Range:'bytes=0-12'}})).status,206);
 }
 const post=(op,body,Cookie='')=>fetch(base+'/payment/'+op,{method:'POST',headers:{'content-type':'application/json',Cookie},body:JSON.stringify(body)});
 const data={title:ids[1],plan:0,phone:'0700000000',name:'Test',email:'test@example.com'};
 const first=await post('start',data);assert.equal(first.status,202);
 const cookie=first.headers.get('set-cookie').split(';')[0];
 assert.equal((await post('start',data,cookie)).status,409);assert.equal(starts,1);
 assert.equal((await post('check',{paid:true},cookie)).status,202);
 amount=1;state='COMPLETED';assert.equal((await post('check',{},cookie)).status,409);
 amount=500;const result=await post('check',{title:ids[0]},cookie);
 assert.equal((await result.json()).path,'/watch/'+ids[1]+'?resume=1');
 const auth=result.headers.getSetCookie().at(-1).split(';')[0];
 assert.equal((await get('/stream/'+ids[1],auth)).status,200);
 await new Promise(r=>server.close(r));server=await createLibrary({configPath,payments,secureCookie:false,now:()=>clock});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 assert.equal((await get('/session',auth)).status,204);
 clock+=43200001;assert.equal((await get('/stream/'+ids[1],auth)).status,403);
 new Function(paymentScript);
});
test('stale operator rates stop checkout before a mobile request',async()=>{
 const service=paymentService({KOBE_ACCESS_ID:'test',KOBE_ACCESS_SECRET:'test',KOBE_SITE:'0',KOBE_CHECKOUT_ORIGIN:'https://example.invalid'});
 const saved=globalThis.fetch;let n=0;
 try{globalThis.fetch=async()=>{n++;return Response.json({ready:true,plans:[['Quick pass',200]]})};
 await assert.rejects(service('start',{}),/price list/);assert.equal(n,1)}finally{globalThis.fetch=saved}
});
