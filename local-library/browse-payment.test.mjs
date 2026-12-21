import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {runInNewContext} from 'node:vm';
import {randomBytes} from 'node:crypto';
import {createLibrary,digest} from './server.mjs';
import {dataBalanceView} from './pass-balance.mjs';
import {browseScript,positionScript} from './browse-client.mjs';

test('library is browseable on guest network without opening protected media',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'kobe-guest-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const music=join(dir,'music'), movies=join(dir,'movies'), configPath=join(dir,'private.json');
 await mkdir(music);await mkdir(movies);
 await writeFile(join(music,'Morning.mp3'),'test audio');
 await writeFile(join(music,'Morning.jpg'),'artwork fixture');
 await writeFile(join(movies,'Evening.mp4'),'test video');
 const code=randomBytes(24).toString('hex');
 const now=Date.now();
 const config={browseBeforePass:true,browseArtwork:true,checkoutUrl:'https://checkout.kobewifi.example/pay',mediaFolders:[{kind:'music',path:music},{kind:'movies',path:movies}],passes:[{hash:digest(code),expiresAt:now+60_000,paid:true,active:true,priceTsh:18000,roamingRemainingBytes:3e9,streamingRemainingBytes:100e9}]};
 const save=()=>writeFile(configPath,JSON.stringify(config));await save();
 const app=await createLibrary({configPath,now:()=>now,secureCookie:false});
 await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>app.close(resolve)));
 const base='http://127.0.0.1:'+app.address().port;
 const get=(p,headers={})=>fetch(base+p,{headers});
 const page=await(await get('/?view=music')).text();
 assert.match(page,/Morning/);assert.doesNotMatch(page,/Evening|3 GB|100 GB|test audio/);
 assert.match(page,/<dialog id="pass-gate"/);
 const [,id]=page.match(/data-pick="([^"]+)"/);
 assert.match(await(await get('/?view=movies')).text(),/Evening/);
 assert.equal((await get('/stream/'+id)).status,403);
 assert.equal((await get('/files/'+id)).status,403);
 assert.equal(await(await get('/poster/'+id)).text(),'artwork fixture');
 const gate=await get('/watch/'+id+'?resume=1&paid=true');
 assert.equal(gate.status,403);assert.match(await gate.text(),new RegExp('resume_title='+id));
 assert.equal((await fetch(base+'/claim',{method:'POST',body:new URLSearchParams({code:'a'.repeat(48),title:id}),redirect:'manual'})).status,403);
 const claim=await fetch(base+'/claim',{method:'POST',body:new URLSearchParams({code,title:id}),redirect:'manual'});
 assert.equal(claim.status,303);assert.equal(claim.headers.get('location'),'/watch/'+id+'?resume=1');
 const Cookie=claim.headers.get('set-cookie').split(';')[0];
 assert.match(await(await get(claim.headers.get('location'),{Cookie})).text(),/<audio controls/);
 const accountPage=await(await get('/?view=music',{Cookie})).text();
 assert.match(accountPage,/Roaming \(internet\).*3 GB.*Streaming \(local\).*100 GB/s);
 assert.doesNotMatch(accountPage,/data-pick=/);
 config.passes[0].priceTsh=5000;
 await save();
 assert.doesNotMatch(await(await get('/?view=music',{Cookie})).text(),/Data remaining|3 GB|100 GB/);
 config.checkoutUrl='https://checkout.example@unrelated.example/pay';
 config.browseArtwork=false;await save();
 assert.doesNotMatch(await(await get('/?view=music')).text(),/unrelated\.example/);
 assert.equal((await get('/poster/'+id)).status,403);
});

test('pass balance is opt-in, active, honestly metered and strictly above TSh 5,000',()=>{
 const p={paid:true,active:true,priceTsh:5001,expiresAt:200,roamingRemainingBytes:3e9,streamingRemainingBytes:100e9};
 assert.deepEqual(dataBalanceView(p,100),{roaming:'3 GB',streaming:'100 GB'});
 for(const v of [500,1000,2500,5000])assert.equal(dataBalanceView({...p,priceTsh:v},100),null);
 for(const alt of [{active:false},{paid:false},{expiresAt:100},{streamingRemainingBytes:undefined},{streamingRemainingBytes:-1},{roamingRemainingBytes:Infinity}])
  assert.equal(dataBalanceView({...p,...alt},100),null);
 assert.equal(dataBalanceView({...p,roamingRemainingBytes:0},100).roaming,'0 GB');
});

test('browser opens the gate with the same title and saves the same-tab player position',()=>{
 let click,shown=0;const selection={},hidden={},checkout={dataset:{checkout:'https://checkout.example/pay'}},close={addEventListener(){}};
 const popup={showModal(){shown++},querySelector(s){return {'#gate-selection':selection,'[name=title]':hidden,'[data-checkout]':checkout,'[data-close]':close}[s]}};
 runInNewContext(browseScript,{URL,document:{querySelector(){return popup},addEventListener(_,fn){click=fn}}});
 let prevented=0;
 click({button:0,preventDefault(){prevented++},target:{closest(){return {dataset:{pick:'song-7',title:'Morning'}}}}});
 assert.equal(shown,1);assert.equal(prevented,1);assert.equal(selection.textContent,'Morning');assert.equal(hidden.value,'song-7');
 assert.equal(new URL(checkout.href).searchParams.get('resume_title'),'song-7');
 const storage=new Map([['kobe:position:v1:song-7','32.8']]), events={};
 const player={readyState:1,duration:96,currentTime:0,addEventListener(n,cb){events[n]=cb}};
 runInNewContext(positionScript,{player,location:{pathname:'/watch/song-7'},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
 assert.equal(player.currentTime,32.8);
 player.currentTime=39.4;events.pause();assert.equal(storage.get('kobe:position:v1:song-7'),'39.4');
 events.ended();assert.equal(storage.size,0);
});
