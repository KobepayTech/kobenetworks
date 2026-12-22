import {receipts,clipPath,prepareClips,planList,paymentScript,payForm,paymentService,expiry} from './discovery.mjs';
import http from 'node:http';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {open,readFile,realpath,stat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {createDriveCatalog,listRoots,safeMediaPath} from './drive-catalog.mjs';
import {discoverApproved,getStamp} from './approved-drives.mjs';
import {browseScript,positionScript} from './browse-client.mjs';
import {dataBalanceView} from './pass-balance.mjs';

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; media-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'"};
const cookie='kw_library';
export const digest=code=>createHash('sha256').update(code).digest('hex');
const passPattern=/^[a-f0-9]{48}$/;
const idPattern=/^[a-z0-9][a-z0-9-]{0,59}$/;
const safeFile=/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,175}\.mp4$/i;
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const send=(res,status,body='',extra={})=>{res.writeHead(status,{...headers,'Content-Type':'text/plain; charset=utf-8',...extra});res.end(body);};
const page=(inner)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Watch movies and listen to music</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}body{font:16px system-ui;margin:0;background:#101012;color:#fff}
main{max-width:72rem;margin:auto;padding:clamp(1rem,4vw,3rem)}header{display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-bottom:1.5rem}
small,.muted{color:#bdbdc5}h1{font-size:clamp(2rem,5vw,4rem);margin:.4rem 0}p{line-height:1.55}
.hero,.sign-in{border-radius:1.2rem;padding:clamp(1.2rem,5vw,3rem);background:linear-gradient(120deg,#33232c,#19191e 70%);margin:0 0 1.75rem}.sign-in{max-width:34rem}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:1rem}.card{border-radius:1rem;overflow:hidden;background:#1e1e22;padding-bottom:1rem}.card a.title{display:block;color:#fff;padding:0 1rem;font-weight:700}.card p{margin:.4rem 1rem}.cover{display:grid;place-content:center;aspect-ratio:16/9;color:#fff;background:linear-gradient(135deg,#472746,#183354);overflow:hidden;margin-bottom:.8rem}.card:nth-child(2n) .cover{background:linear-gradient(125deg,#522724,#41476a)}.cover img{width:100%;height:100%;object-fit:cover;display:block}.cover:has(img){display:block}
a.action,button{background:#b7193b;color:white;border:0;border-radius:.6rem;padding:.68rem 1.05rem;min-height:44px;display:inline-flex;align-items:center;text-decoration:none;font:inherit;font-weight:700;cursor:pointer}
a.secondary,button.secondary{background:#303035}a{color:#efedf7}.actions{display:flex;align-items:center;flex-wrap:wrap;gap:.65rem}input{width:100%;font:inherit;margin:.6rem 0 1rem;padding:.7rem;color:#fff;background:#18181b;border:1px solid #65656b;border-radius:.5rem}
video{display:block;width:100%;aspect-ratio:16/9;background:#000;border-radius:.8rem;margin:1rem 0}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #cdd5ff;outline-offset:3px}form{margin:0}[role=alert]{color:#ffb4bd}

dialog{margin:auto;background:#f5efe2;color:#202922;border:1px solid #d5cdbb;border-radius:1.1rem;width:min(calc(100% - 1.5rem),30rem);padding:1.4rem}
dialog::backdrop{background:#121a16b5}dialog h2{margin:.1rem 0 .55rem;font-size:1.7rem}dialog p{margin:.45rem 0 .8rem}dialog input{background:#fff;color:#202922}
dialog .actions{margin:.75rem 0}dialog a.action{background:#21563e}dialog .secondary{color:#fff}dialog .balance{margin:.3rem}
.pass-balances{display:flex;flex-wrap:wrap;gap:.6rem;margin:.9rem 0}.pass-balances div{background:#292f2a;border-radius:.4rem;padding:.5rem .7rem}.pass-balances dt{font-size:.9rem}.pass-balances dd{margin:0;color:#f8e9bd;font-weight:700}
@media(max-width:520px){dialog{margin:auto auto max(.6rem,env(safe-area-inset-bottom));width:calc(100% - 1rem)}}
[hidden]{display:none!important}select{width:100%;color:white;background:#191827;padding:.8rem;border-radius:.7rem;font:inherit}.card .action{margin:10px 0 0 12px}.card audio,.card video{width:100%}dialog{max-height:90dvh;overflow:auto}a.action:not(.secondary),button:not(.secondary){background:#b9ff65;color:#101621;border-radius:32px}.card{background:#1c1932}body{background:linear-gradient(#211739,#0b0a14 30rem);min-height:100vh}</style><main><header><a href="/" aria-label="KobeWiFi home"><b>KobeWiFi</b></a><small>MOVIES &amp; MUSIC</small></header>${inner}</main></html>`;
const mediaIntent=value=>typeof value==='string'&&idPattern.test(value)?value:'';
const checkoutLink=(base,titleId)=>{
 if(typeof base!=='string'||!base||base.length>1024)return '';
 try{
  const u=new URL(base);
  if(u.protocol!=='https:'||u.username||u.password||u.hash)return '';
  u.searchParams.delete('resume_title');
  if(titleId)u.searchParams.set('resume_title',titleId);
  return u.href;
 }catch{return '';}
};
const claimForm=(switching=false,titleId='')=>`<form method="post" action="/claim"><input type="hidden" name="title" value="${titleId}"><label>Already paid? Enter your library code<input name="code" required maxlength="48" autocomplete="off" spellcheck="false"></label><button>${titleId?'Open selected title':'Open library'}</button>${switching?'<button class="secondary" name="transfer" value="yes">Switch to this device</button>':''}</form>`;
const login=(switching=false,titleId='',purchase='')=>`<section class="sign-in"><h1>Watch and listen on KobeWiFi</h1><p>Included with an active WiFi pass. No separate streaming charge.</p>${purchase?`<a class="action" href="${escape(purchase)}">Go to checkout</a>`:''}${claimForm(switching,titleId)}</section>`;
const purchaseSheet=(base,direct)=>`<dialog id="pass-gate" aria-labelledby="gate-title"><h2 id="gate-title">Get a WiFi pass to play</h2>
<p>Selected: <b id="gate-selection"></b></p><p>Music and movies are included with an active pass.</p>
${direct?payForm:base?`<p><a class="action" data-checkout="${escape(base)}" href="${escape(base)}">Go to checkout</a></p>`:'<p>Online checkout isn’t available at this site yet.</p>'}
${claimForm()}<p><button class="secondary" type="button" data-close>Keep browsing</button></p></dialog><script src="/browse.js" defer></script>`;
const balancePanel=(pass,now)=>{
 const balance=dataBalanceView(pass,now);
 return balance?`<dl class="pass-balances" aria-label="Data remaining"><div><dt>Roaming (internet)</dt><dd>${escape(balance.roaming)}</dd></div><div><dt>Streaming (local)</dt><dd>${escape(balance.streaming)}</dd></div></dl>`:'';
};
const posterType=file=>/\.webp$/i.test(file)?'image/webp':/\.png$/i.test(file)?'image/png':'image/jpeg';
const safePoster=/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,175}\.(?:jpe?g|webp|png)$/i;
const category=item=>typeof item.genre==='string'&&item.genre.trim()?item.genre.trim().slice(0,50):'Local films';
const blurb=item=>typeof item.description==='string'?escape(item.description.slice(0,400)):'';
const playerCheck=`const player=document.querySelector('video,audio'),warning=document.querySelector('#notice');
let ticker=setInterval(async()=>{try{const r=await fetch('/session',{cache:'no-store'});if(r.status!==403)return;clearInterval(ticker);player.pause();player.removeAttribute('src');player.load();warning.textContent='This pass moved to another device or expired. Return to the library to sign in.';}catch{}},4000);`;

async function catalogue(entries,view,q,pageNumber,{guest=false,checkout='',balances='',guestArtwork=false,cache,root,direct}={}){
  const label={all:'Movies and music',movies:'Movies',series:'Series',music:'Music'}[view];
  const nav='<nav class="actions" aria-label="Library sections">'+Object.entries({all:'All',movies:'Movies',series:'Series',music:'KobeMusic'}).map(([kind,name])=>`<a class="action ${view===kind?'':'secondary'}" ${view===kind?'aria-current="page"':''} href="/?view=${kind}">${name}</a>`).join('')+'</nav>';
  const search=`<form method="get" action="/" role="search"><input name="view" type="hidden" value="${view}"><label>Search ${label.toLowerCase()}<input type="search" name="q" value="${escape(q)}" maxlength="100"></label><button class="secondary">Search</button></form>`;
  const filtered=entries.filter(x=>(view==='all'||(x.kind||'movies')===view)&&(!q||[x.title,x.group,category(x)].some(t=>t?.toLowerCase().includes(q.toLowerCase()))));
  const count=filtered.length, size=48, pages=Math.max(1,Math.ceil(count/size)), current=Math.min(pages,pageNumber);
  const groups=Map.groupBy(filtered.slice((current-1)*size,current*size),x=>x.group||category(x));
  const samples=new Set();
  if(cache)await Promise.all([...groups.values()].flat().map(async m=>{if(await clipPath(cache,m,root))samples.add(m.id)}));
  const sample=m=>samples.has(m.id)?'<details><summary style="cursor:pointer;padding:14px">Preview</summary><'+(m.kind==='music'?'audio':'video')+' controls playsinline preload="none" src="/preview/'+m.id+'"></'+(m.kind==='music'?'audio':'video')+'></details>':'';
  const href=n=>'/?'+escape(new URLSearchParams({view,q,page:String(n)}).toString());
  const pagination=pages>1?`<p class="actions">${current>1?`<a href="${href(current-1)}">Previous page</a>`:''} Page ${current} of ${pages} ${current<pages?`<a href="${href(current+1)}">Next page</a>`:''}</p>`:'';
  const pick=m=>guest?` data-pick="${m.id}" data-title="${escape(m.title)}"`:'';
  return `<h1>${label}</h1>${nav}${balances}<p class="muted"><b>INCLUDED WITH YOUR WIFI PASS</b></p>${search}`+
    (count?[...groups].map(([name,items])=>`<section><h2>${escape(name)}</h2><div class="cards">${items.map(m=>`<article class="card"><a class="cover" href="/watch/${m.id}"${pick(m)} aria-label="Play ${escape(m.title)}">${m.poster&&(!guest||guestArtwork)?`<img src="/poster/${m.id}" alt="" loading="lazy">`:'<span aria-hidden="true">▶</span>'}</a><a class="title" href="/watch/${m.id}"${pick(m)}>${escape(m.title)}</a>${sample(m)}<a class="action" href="/watch/${m.id}"${pick(m)}>▶ Play</a></article>`).join('')}</div></section>`).join(''):`<p>${q?'No matches.':'No titles available in this section.'}</p>`)+pagination+(guest?purchaseSheet(checkout,direct):'');
}
function selectRange(value,size){
  if(!value)return null;
  const m=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!m||(!m[1]&&!m[2]))return false;
  const start=m[1]?Number(m[1]):Math.max(size-Number(m[2]),0);
  const stop=m[1]&&m[2]?Math.min(Number(m[2]),size-1):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(stop)||start>=size||start>stop)return false;
  return [start,stop];
}

export async function createLibrary({mediaDir,configPath,secureCookie=true,now=Date.now,maxTransfers=16,approvedRegistry,volumes,payments=null,buildOnly=false}){
  const config=await realpath(resolve(configPath));
  const initial=JSON.parse(await readFile(config,'utf8'));
  const sections=listRoots(initial.mediaFolders??[],config);
  const drives=createDriveCatalog(async()=>[...sections,...await discoverApproved(approvedRegistry,volumes)]);
  if(!mediaDir&&!sections.length&&!approvedRegistry)throw Error('Set mediaFolders in the config or set KOBE_MEDIA_ROOT.');
  const root=mediaDir?await realpath(mediaDir):null;
  // This file contains authorization records and must not be inside the media directory.
  if(root&&(config===root||dirname(config)===root||config.startsWith(root+'/')||config.startsWith(root+'\\')))throw Error('Keep the private config outside the media directory.');
  const orders=new Map();
  const ledger=payments?await receipts(config+'.receipts.sqlite'):null;
  ledger?.clean(now());
  const cache=initial.previewFolder&&!buildOnly?await realpath(initial.previewFolder):null;
  if(buildOnly){
    if(!initial.previewFolder)throw Error('Set previewFolder to a private cache directory.');
    const manual=root?(initial.media||[]).filter(m=>m&&safeFile.test(m.file)&&idPattern.test(m.id)).map(m=>({...m,kind:'movies'})):[];
    return prepareClips(initial.previewFolder,[...manual,...await drives()],root);
  }
  const active=new Map(); // Account identifier -> one active browser session.
  const sessions=new Map(); // Random session hash -> browser session state.
  let openTransfers=0;
  const invalidate=(session)=>{
    if(!session)return;
    sessions.delete(session.tokenHash);
    if(session.paidPass)ledger?.remove(session.tokenHash);
    if(active.get(session.account)===session)active.delete(session.account);
    for(const stream of session.streams)stream.destroy(Error('Device session ended'));
  };
  const render=(res,inner,status=200)=>send(res,status,page(inner),{'Content-Type':'text/html; charset=utf-8'});
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://local.invalid');
      const cfg=JSON.parse(await readFile(config,'utf8'));
      const manual=root&&Array.isArray(cfg.media)?cfg.media.filter(m=>m&&idPattern.test(m.id)&&typeof m.title==='string'&&m.title.length>0&&m.title.length<=120&&safeFile.test(m.file)).map(m=>({...m,kind:'movies',poster:safePoster.test(m.poster)?m.poster:null})):[];
      const passes=new Map((Array.isArray(cfg.passes)?cfg.passes:[]).filter(p=>p&&
        /^[a-f0-9]{64}$/.test(p.hash)&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>now()).map(p=>[p.hash,p]));
      for(const session of sessions.values())if(session.paidPass?session.paidPass.expiresAt<=now():!passes.has(session.passHash))invalidate(session);
      const code=req.headers.cookie?.match(/(?:^|;\s*)kw_library=([a-f0-9]{48})(?:;|$)/)?.[1];
      let session=code?sessions.get(digest(code)):null;
      if(!session&&code&&ledger){
        const tokenHash=digest(code),receipt=ledger.get(tokenHash,now());
        if(receipt?.paidPass){
          session={...receipt,streams:new Set()};
          sessions.set(tokenHash,session);active.set(session.account,session);
        }
      }
      const pass=session&&(session.paidPass||passes.get(session.passHash));
      if(url.pathname==='/browse.js'&&req.method==='GET')return send(res,200,browseScript+(payments?paymentScript:''),{'Content-Type':'application/javascript; charset=utf-8'});
      if(payments&&req.method==='POST'&&['/payment/start','/payment/check'].includes(url.pathname)){
        const json=(body,status=200,cookies=[])=>send(res,status,JSON.stringify(body),{'Content-Type':'application/json','Set-Cookie':cookies});
        if(req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))return json({},403);
        let raw='';
        for await(const chunk of req){raw+=chunk;if(raw.length>2048)return json({},413);}
        let data;try{data=JSON.parse(raw)}catch{return json({},400)}
        const suffix='; SameSite=Strict; Path=/'+(secureCookie?'; Secure':'');
        const clear=['kw_order=; HttpOnly; Max-Age=0'+suffix,'kw_pending=; Max-Age=0'+suffix];
        const key=req.headers.cookie?.match(/(?:^|;\s*)kw_order=([a-f0-9]{48})(?:;|$)/)?.[1];
        let order=key&&orders.get(key),cookies=[];
        if(key&&!order){
          const saved=ledger.get(digest(key),now());
          if(saved?.title){order=saved;orders.set(key,order)}
        }
        if(order&&now()-order.created>86400000){orders.delete(key);order=null}
        if(url.pathname.endsWith('start')){
          if(pass||order)return json({},409);
          const {title,plan,name,email,phone}=data||{};
          if(!Number.isInteger(plan)||!planList[plan]||!mediaIntent(title)||typeof name!=='string'||!name.trim()||name.length>255||typeof email!=='string'||email.length>254||!/^\S+@[^@\s]+\.\S+$/.test(email)||typeof phone!=='string'||!/^0[67]\d{8}$/.test(phone))return json({},400);
          if(![...manual,...await drives()].some(x=>x.id===title))return json({},404);
          for(const [k,v] of orders)if(now()-v.created>86400000)orders.delete(k);
          if(orders.size>=10000)return json({},429);
          const secret=randomBytes(24).toString('hex');
          order={id:'KW-'+randomUUID(),title,plan,created:now()};orders.set(secret,order);ledger.clean(now());ledger.save(digest(secret),order,now()+86400000);
          cookies=['kw_order='+secret+'; HttpOnly; Max-Age=86400'+suffix,'kw_pending=1; Max-Age=86400'+suffix];
          try{await payments('start',{id:order.id,plan,name,email,phone});return json({pending:true},202,cookies)}
          catch{return json({},503,cookies)}
        }
        if(!order)return json({empty:true},200,clear);
        if(order.busy)return json({pending:true},202);
        order.busy=true;
        try{
          const row=await payments('check',{id:order.id});
          const [label,price]=planList[order.plan];
          if(row.id!==order.id||row.amount!==price||row.plan!==label)return json({},409);
          if(['DECLINED','REJECTED','CANCELLED','FAILED'].includes(row.state)){orders.delete(key);ledger.remove(digest(key));return json({failed:true},200,clear)}
          if(row.state!=='COMPLETED'||!Number.isSafeInteger(row.verified)||row.verified<order.created-60000||row.verified>now()+60000)return json({pending:true},202);
          const expiresAt=expiry(row.verified,order.plan);
          if(expiresAt<=now()){orders.delete(key);ledger.remove(digest(key));return json({empty:true},200,clear)}
          const token=randomBytes(24).toString('hex'),tokenHash=digest(token),account='payment:'+order.id;
          const current={account,tokenHash,passHash:tokenHash,streams:new Set(),paidPass:{paid:true,active:true,priceTsh:price,expiresAt}};
          if(session)invalidate(session);
          invalidate(active.get(account));active.set(account,current);sessions.set(tokenHash,current);orders.delete(key);
          ledger.save(tokenHash,{account,tokenHash,passHash:tokenHash,paidPass:current.paidPass},expiresAt);
          ledger.remove(digest(key));
          return json({path:'/watch/'+order.title+'?resume=1'},200,[...clear,cookie+'='+token+'; HttpOnly; Max-Age='+Math.ceil((expiresAt-now())/1000)+suffix]);
        }catch{return json({},503)}finally{order.busy=false}
      }
      if(url.pathname==='/player.js'&&req.method==='GET')return send(res,200,playerCheck+'\n'+positionScript,{'Content-Type':'application/javascript; charset=utf-8'});
      if(url.pathname==='/session'&&req.method==='GET')return send(res,pass?204:403);
      if(url.pathname==='/claim'&&req.method==='POST'){
        if(req.headers['sec-fetch-site']==='cross-site'||!(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return send(res,403,'Invalid request');
        let raw='';
        for await(const chunk of req){raw+=chunk;if(raw.length>256)return send(res,413,'Request too large');}
        const form=new URLSearchParams(raw), entered=form.get('code'), titleId=mediaIntent(form.get('title'));
        const returnPath=titleId?'/watch/'+titleId+'?resume=1':'/';
        const claim=entered&&passPattern.test(entered)?passes.get(digest(entered)):null;
        if(!claim||claim.expiresAt<=now())return render(res,'<p role="alert">Code is invalid or expired.</p>'+login(false,titleId,checkoutLink(cfg.checkoutUrl,titleId)),403);
        const account=typeof claim.accountId==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(claim.accountId)?'account:'+claim.accountId:'pass:'+claim.hash;
        const previous=active.get(account);
        if(previous&&previous===session&&session.passHash===claim.hash)return send(res,303,'',{'Location':returnPath});
        if(previous&&previous!==session&&form.get('transfer')!=='yes')return render(res,'<p role="alert">This pass is already open on another device. Re-enter the code and choose “Switch to this device” to sign that device out.</p>'+login(true,titleId,checkoutLink(cfg.checkoutUrl,titleId)),409);
        if(session)invalidate(session);
        invalidate(previous);
        const token=randomBytes(24).toString('hex'), tokenHash=digest(token);
        const current={account,passHash:claim.hash,tokenHash,streams:new Set()};
        sessions.set(tokenHash,current);
        active.set(account,current);
        const seconds=Math.ceil((claim.expiresAt-now())/1000);
        return send(res,303,'',{'Location':returnPath,'Set-Cookie':`${cookie}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${secureCookie?'; Secure':''}`});
      }
      if(url.pathname==='/'&&req.method==='GET'){
        if(!pass&&cfg.browseBeforePass!==true)return render(res,login());
        const requested=url.searchParams.get('view');
        const view=['all','movies','series','music'].includes(requested)?requested:'all';
        const q=(url.searchParams.get('q')||'').slice(0,100).trim();
        const pageNumber=Math.max(1,Number.parseInt(url.searchParams.get('page'),10)||1);
        return render(res,await catalogue([...manual,...await drives()],view,q,pageNumber,{guest:!pass,cache,root,direct:!!payments,checkout:checkoutLink(cfg.checkoutUrl,''),balances:balancePanel(pass,now()),guestArtwork:cfg.browseBeforePass===true&&cfg.browseArtwork===true}));
      }
      const match=/^\/(files|stream|watch|poster|preview)\/([a-z0-9-]+)$/.exec(url.pathname);
      if(!match||!['GET','HEAD'].includes(req.method))return send(res,404,'Not found');
      const [,mode,id]=match;
      const guestCover=(mode==='preview'&&(!!pass||cfg.browseBeforePass===true))||mode==='poster'&&cfg.browseBeforePass===true&&cfg.browseArtwork===true;
      if(!pass&&!guestCover)return mode==='watch'?render(res,login(false,mediaIntent(id),checkoutLink(cfg.checkoutUrl,mediaIntent(id))),403):send(res,403,'An active KobeWiFi pass is required.');
      const item=manual.find(m=>m.id===id)??(await drives()).find(m=>m.id===id);
      if(!item||(item.driveId&&await getStamp(item.volume)!==item.driveId))return send(res,404,'Not found');
      if(mode==='watch'){
        if(req.method!=='GET')return send(res,405,'Use GET');
        const resume=url.searchParams.get('resume')==='1';
        const auto=resume?' autoplay':'';
        const player=item.kind==='music'?`<audio controls preload="metadata" src="/stream/${id}"${auto}></audio>`:
          `<video controls playsinline preload="metadata" src="/stream/${id}"${auto}${item.poster?` poster="/poster/${id}"`:''}></video>`;
        return render(res,`<p><a href="/?view=${item.kind}">← Browse library</a></p><h1>${escape(item.title)}</h1><p>${blurb(item)||escape(item.group||'')}</p><p id="notice" role="alert"></p>${resume?'<p class="muted">If playback doesn’t start, tap Play below.</p>':''}${player}${item.root?'':`<a class="action secondary" href="/files/${id}">Download MP4</a>`}<script src="/player.js" defer></script>`);
      }
      // Scanned folders are streaming-only. Manual legacy downloads retain their existing behavior.
      if(mode==='files'&&item.root)return send(res,404,'Not found');
      if(mode==='poster'&&!item.poster)return send(res,404,'Not found');
      let file;
      if(mode==='preview'){file=await clipPath(cache,item,root)}else if(item.root){
        file=await safeMediaPath(item.root,mode==='poster'?item.poster:item.file);
      }else{
        const candidate=join(root,mode==='poster'?item.poster:item.file);
        file=await safeMediaPath(root,candidate);
      }
      if(!file)return send(res,404,'Not found');
      const meta=await stat(file).catch(e=>{if(['ENOENT','ENOTDIR','EIO','ENODEV'].includes(e.code))return null;throw e;});
      if(!meta?.isFile()||meta.size===0||(mode==='poster'&&meta.size>5_000_000))return send(res,404,'Not found');
      if(!guestCover&&(pass.expiresAt<=now()||active.get(session.account)!==session))return send(res,403,'Pass expired or moved.');
      const range=selectRange(req.headers.range,meta.size);
      if(range===false)return send(res,416,'Invalid range',{'Content-Range':'bytes */'+meta.size});
      const [start,end]=range||[0,meta.size-1];
      if(req.method==='GET'&&(openTransfers>=maxTransfers||(!guestCover&&session.streams.size>=2)))return send(res,429,'The library is busy. Try again shortly.',{'Retry-After':'5'});
      const fd=req.method==='GET'?await open(file,'r').catch(()=>null):null;
      if(req.method==='GET'&&!fd)return send(res,404,'Not found');
      if(req.method==='GET'&&((!guestCover&&(pass.expiresAt<=now()||active.get(session.account)!==session||session.streams.size>=2))||openTransfers>=maxTransfers)){
        await fd.close();
        return send(res,!guestCover&&(pass.expiresAt<=now()||active.get(session.account)!==session)?403:429,'Try reopening the library.');
      }
      res.writeHead(range?206:200,{...headers,'Content-Type':mode==='poster'?posterType(file):mode==='preview'?(item.kind==='music'?'audio/mp4':'video/mp4'):(item.mime||'video/mp4'),'Content-Length':end-start+1,
        'Accept-Ranges':'bytes',...(mode==='files'?{'Content-Disposition':`attachment; filename="${item.id}.mp4"`}:{}),
        ...(range?{'Content-Range':`bytes ${start}-${end}/${meta.size}`}:{})});
      if(req.method==='HEAD')return res.end();
      const stream=fd.createReadStream({start,end});
      openTransfers++;
      session?.streams.add(stream);
      const timer=setTimeout(()=>stream.destroy(Error('WiFi pass expired')),guestCover?15000:Math.min(2**31-1,Math.max(1,pass.expiresAt-now())));
      try{await pipeline(stream,res);}catch{if(!res.destroyed)res.destroy();}finally{clearTimeout(timer);openTransfers--;session?.streams.delete(stream);}

    }catch{if(!res.headersSent)send(res,503,'Local library unavailable.');else res.destroy();}
  });
  server.once('close',()=>ledger?.close());
  return server;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {KOBE_MEDIA_ROOT,KOBE_LIBRARY_CONFIG,KOBE_LIBRARY_HOST='127.0.0.1',KOBE_LIBRARY_PORT='8789',KOBE_LIBRARY_TEST_HTTP,KOBE_APPROVED_DRIVES}=process.env;
  if(!KOBE_LIBRARY_CONFIG)throw Error('Set KOBE_LIBRARY_CONFIG.');
  if(KOBE_LIBRARY_TEST_HTTP==='1'&&KOBE_LIBRARY_HOST!=='127.0.0.1')throw Error('HTTP test mode is loopback only.');
  const buildOnly=process.argv.includes('--prepare-previews');
  const server=await createLibrary({payments:buildOnly?null:paymentService(process.env),buildOnly,mediaDir:KOBE_MEDIA_ROOT,configPath:KOBE_LIBRARY_CONFIG,secureCookie:KOBE_LIBRARY_TEST_HTTP!=='1',approvedRegistry:KOBE_APPROVED_DRIVES});
  if(buildOnly){console.log(server);if(server.failed)process.exitCode=1;}else server.listen(Number(KOBE_LIBRARY_PORT),KOBE_LIBRARY_HOST,()=>console.log('KobeWiFi local library listening on '+KOBE_LIBRARY_HOST+':'+KOBE_LIBRARY_PORT));
}


