import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLibrary,digest} from './server.mjs';

test('local pass, private catalogue, full download, resume, and expiry',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'kobe-library-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 const media=join(dir,'media'), config=join(dir,'private.json');
 await mkdir(media);
 const file=Buffer.from('synthetic download fixture');
 await writeFile(join(media,'fixture.mp4'),file);
 await writeFile(join(dir,'private.mp4'),'not for visitors');
 await symlink(join(dir,'private.mp4'),join(media,'alias.mp4'));
 const code=randomBytes(24).toString('hex');
 let time=Date.now();
 const expiresAt=time+3600000;
 await writeFile(config,JSON.stringify({media:[
  {id:'fixture',title:'One < test',file:'fixture.mp4'},
  {id:'alias',title:'Must not follow symlinks',file:'alias.mp4'},
  {id:'traverse',title:'Must not escape',file:'../private.mp4'}
 ],passes:[{hash:digest(code),expiresAt}]}));
 const server=await createLibrary({mediaDir:media,configPath:config,now:()=>time});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const get=(p,options={})=>fetch(base+p,options);
 const claim=(body,headers={})=>get('/claim',{method:'POST',body:new URLSearchParams({code:body}),redirect:'manual',headers});
 assert.doesNotMatch(await (await get('/')).text(),/fixture|private\.mp4/);
 assert.equal((await get('/files/fixture',{headers:{Range:'bytes=0-3'}})).status,403);
 assert.equal((await claim('wrong')).status,403);
 assert.equal((await claim(code,{'Sec-Fetch-Site':'cross-site'})).status,403);
 const ok=await claim(code);
 assert.equal(ok.status,303);
 assert.match(ok.headers.get('set-cookie'),/HttpOnly; SameSite=Strict; Path=\/; Max-Age=3600; Secure$/);
 const Cookie=ok.headers.get('set-cookie').split(';')[0];
 const auth={headers:{Cookie}};
 const html=await (await get('/',auth)).text();
 assert.match(html,/Included with your WiFi pass/);
 assert.match(html,/One &lt; test/);
 assert.doesNotMatch(html,/Must not escape|private\.mp4/);
 const full=await get('/files/fixture',auth);
 assert.equal(full.headers.get('content-disposition'),'attachment; filename="fixture.mp4"');
 assert.deepEqual(Buffer.from(await full.arrayBuffer()),file);
 const partial=await get('/files/fixture',{headers:{Cookie,Range:'bytes=7-14'}});
 assert.equal(partial.status,206);
 assert.equal(partial.headers.get('content-range'),`bytes 7-14/${file.length}`);
 assert.deepEqual(Buffer.from(await partial.arrayBuffer()),file.subarray(7,15));
 assert.equal((await get('/files/fixture',{method:'HEAD',...auth})).headers.get('content-length'),String(file.length));
 assert.equal((await get('/files/fixture',{headers:{Cookie,Range:'bytes=100-200'}})).status,416);
 assert.equal((await get('/files/traverse',auth)).status,404);
 assert.equal((await get('/files/alias',auth)).status,404);
 time=expiresAt;
 assert.equal((await get('/files/fixture',auth)).status,403);
 assert.equal((await claim(code)).status,403);
});
