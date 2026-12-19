import http from 'node:http';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"};
const cookie='kw_library';
export const digest=code=>createHash('sha256').update(code).digest('hex');
const passPattern=/^[a-f0-9]{48}$/;
const idPattern=/^[a-z0-9][a-z0-9-]{0,59}$/;
const safeFile=/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,175}\.mp4$/i;
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const send=(res,status,body='',extra={})=>{res.writeHead(status,{...headers,'Content-Type':'text/plain; charset=utf-8',...extra});res.end(body);};
const page=(inner)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>KobeWiFi Local Library</title><style>body{font:16px system-ui;margin:0;background:#f4f6fa;color:#172338}main{max-width:34rem;margin:8vh auto;padding:1.4rem}article{background:white;padding:1.25rem;border-radius:1rem;margin:1rem 0}a,button{background:#214baf;color:white;border:0;border-radius:.6rem;padding:.7rem 1rem;display:inline-block;text-decoration:none;font:inherit}input{width:100%;box-sizing:border-box;font:inherit;margin:.6rem 0 1rem;padding:.6rem}small{color:#526172}</style><main><small>KOBEWIFI · LOCAL LIBRARY</small>${inner}</main></html>`;
const login='<h1>Local downloads</h1><p>Included with an active KobeWiFi pass. No separate download charge.</p><article><form method="post" action="/claim"><label>Library code<input name="code" required maxlength="48" autocomplete="off" spellcheck="false"></label><button>Open library</button></form></article>';

function selectRange(value,size){
  if(!value)return null;
  const m=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!m||(!m[1]&&!m[2]))return false;
  const start=m[1]?Number(m[1]):Math.max(size-Number(m[2]),0);
  const stop=m[1]&&m[2]?Math.min(Number(m[2]),size-1):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(stop)||start>=size||start>stop)return false;
  return [start,stop];
}

export async function createLibrary({mediaDir,configPath,secureCookie=true,now=Date.now,maxTransfers=4}){
  const root=await realpath(mediaDir);
  const config=resolve(configPath);
  // This file contains authorization records and must not be inside the media directory.
  if(config===root||dirname(config)===root||config.startsWith(root+'/')||config.startsWith(root+'\\'))throw Error('Keep the private config outside the media directory.');
  const active=new Set();
  const render=(res,inner,status=200)=>send(res,status,page(inner),{'Content-Type':'text/html; charset=utf-8'});
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://local.invalid');
      const cfg=JSON.parse(await readFile(config,'utf8'));
      const entries=Array.isArray(cfg.media)?cfg.media.filter(m=>m&&idPattern.test(m.id)&&typeof m.title==='string'&&m.title.length>0&&m.title.length<=120&&safeFile.test(m.file)):[];
      const matching=(candidate)=> typeof candidate==='string'&&passPattern.test(candidate)&&Array.isArray(cfg.passes)
        ?cfg.passes.find(p=>p?.hash===digest(candidate)&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>now()):null;
      const code=req.headers.cookie?.match(/(?:^|;\s*)kw_library=([a-f0-9]{48})(?:;|$)/)?.[1];
      const pass=matching(code);
      if(url.pathname==='/claim'&&req.method==='POST'){
        if(req.headers['sec-fetch-site']==='cross-site'||!(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return send(res,403,'Invalid request');
        let raw='';
        for await(const chunk of req){raw+=chunk;if(raw.length>256)return send(res,413,'Request too large');}
        const entered=new URLSearchParams(raw).get('code');
        const claim=matching(entered);
        if(!claim)return render(res,'<p role="alert">Code is invalid or expired.</p>'+login,403);
        const seconds=Math.min(24*60*60,Math.ceil((claim.expiresAt-now())/1000));
        return send(res,303,'',{'Location':'/','Set-Cookie':`${cookie}=${entered}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${secureCookie?'; Secure':''}`});
      }
      if(url.pathname==='/'&&req.method==='GET'){
        if(!pass)return render(res,login);
        return render(res,`<h1>Local downloads</h1><p>Included with your WiFi pass. Does not use internet data.</p>${entries.map(m=>`<article><h2>${escape(m.title)}</h2><a href="/files/${m.id}">Download</a></article>`).join('')||'<article>No downloads available.</article>'}`);
      }
      const match=/^\/files\/([a-z0-9-]+)$/.exec(url.pathname);
      if(!match||!['GET','HEAD'].includes(req.method))return send(res,404,'Not found');
      if(!pass)return send(res,403,'An active KobeWiFi pass is required.');
      const item=entries.find(m=>m.id===match[1]);
      if(!item)return send(res,404,'Not found');
      const candidate=join(root,item.file), file=await realpath(candidate).catch(()=>null);
      if(!file||file!==candidate)return send(res,404,'Not found');
      const meta=await stat(file);
      if(!meta.isFile()||meta.size===0)return send(res,404,'Not found');
      if(pass.expiresAt<=now())return send(res,403,'Pass expired.');
      const range=selectRange(req.headers.range,meta.size);
      if(range===false)return send(res,416,'Invalid range',{'Content-Range':'bytes */'+meta.size});
      const [start,end]=range||[0,meta.size-1];
      if(req.method==='GET'&&(active.size>=maxTransfers||active.has(pass.hash)))return send(res,429,'Downloads are busy. Try again shortly.',{'Retry-After':'10'});
      res.writeHead(range?206:200,{...headers,'Content-Type':'video/mp4','Content-Length':end-start+1,
        'Accept-Ranges':'bytes','Content-Disposition':`attachment; filename="${item.id}.mp4"`,
        ...(range?{'Content-Range':`bytes ${start}-${end}/${meta.size}`}:{})});
      if(req.method==='HEAD')return res.end();
      active.add(pass.hash);
      const stream=createReadStream(file,{start,end});
      const timer=setTimeout(()=>stream.destroy(Error('WiFi pass expired')),Math.min(2**31-1,Math.max(1,pass.expiresAt-now())));
      try{await pipeline(stream,res);}catch{if(!res.destroyed)res.destroy();}finally{clearTimeout(timer);active.delete(pass.hash);}
    }catch{if(!res.headersSent)send(res,503,'Local library unavailable.');else res.destroy();}
  });
  return server;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {KOBE_MEDIA_ROOT,KOBE_LIBRARY_CONFIG,KOBE_LIBRARY_HOST='127.0.0.1',KOBE_LIBRARY_PORT='8789',KOBE_LIBRARY_TEST_HTTP}=process.env;
  if(!KOBE_MEDIA_ROOT||!KOBE_LIBRARY_CONFIG)throw Error('Set KOBE_MEDIA_ROOT and KOBE_LIBRARY_CONFIG.');
  if(KOBE_LIBRARY_TEST_HTTP==='1'&&KOBE_LIBRARY_HOST!=='127.0.0.1')throw Error('HTTP test mode is loopback only.');
  const server=await createLibrary({mediaDir:KOBE_MEDIA_ROOT,configPath:KOBE_LIBRARY_CONFIG,secureCookie:KOBE_LIBRARY_TEST_HTTP!=='1'});
  server.listen(Number(KOBE_LIBRARY_PORT),KOBE_LIBRARY_HOST,()=>console.log('KobeWiFi local library listening on '+KOBE_LIBRARY_HOST+':'+KOBE_LIBRARY_PORT));
}
