import {randomBytes,createHash} from 'node:crypto';
import {unlinkSync} from 'node:fs';
import {lstat,mkdir,readFile,realpath,rename,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {stdin,stdout} from 'node:process';
import {createInterface} from 'node:readline/promises';
import {getStamp,idFormat,sections,stampName} from './approved-drives.mjs';

const home=process.env.KOBE_MEDIA_SERVER_HOME||join(process.env.LOCALAPPDATA||'','KobeMediaServer');
const registry=join(home,'approved-drives.json'), live=join(home,'library.json'), pilot=join(home,'preview-only-'+process.pid+'.json');
const digest=v=>createHash('sha256').update(v).digest('hex');
const newId=()=>randomBytes(16).toString('hex');
const quoteJson=v=>JSON.stringify(v,null,2)+'\n';
const ensureFile=async(path,value)=>writeFile(path,quoteJson(value),{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e;});
const save=async(path,value)=>{
 const tmp=path+'.'+newId()+'.tmp';
 try{await writeFile(tmp,quoteJson(value),{flag:'wx',mode:0o600});await rename(tmp,path);}
 finally{await rm(tmp,{force:true});}
};
const rejectLink=async(path)=>{
 const info=await lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(info&&info.isSymbolicLink())throw Error('Linked folders or files are not supported.');
 return info;
};
async function initialize(){
 if(!process.env.LOCALAPPDATA&&!process.env.KOBE_MEDIA_SERVER_HOME)throw Error('Run from your Windows account.');
 await mkdir(home,{recursive:true});
 for(const path of [registry,live,pilot])await rejectLink(path);
 await ensureFile(registry,[]);
 await ensureFile(live,{passes:[]});
}

async function register(){
 const rl=createInterface({input:stdin,output:stdout});
 try{
   const input=(await rl.question('Which drive should KobeMedia use? Enter its drive letter, for example E: ')).trim().toUpperCase();
   if(!/^[C-Z]:?$/.test(input))throw Error('Enter one drive letter only.');
   const volume=input[0]+':\\';
   const root=await realpath(volume);
   const folder=join(root,'KobeMedia');
   const known=JSON.parse(await readFile(registry,'utf8'));
   if(!Array.isArray(known)||known.length>20||known.some(id=>typeof id!=='string'||!idFormat.test(id)))throw Error('The approved-drive file is not valid.');
   const existing=await getStamp(root);
   if(!known.includes(existing)&&known.length>=20)throw Error('This setup supports up to 20 approved drives.');
   if((await rl.question('Approve only '+folder+' for streaming? Type YES to continue: ')).trim().toUpperCase()!=='YES'){
     console.log('Drive not approved.');return;
   }
   await rejectLink(folder);
   await mkdir(folder,{recursive:true});
   if(resolve(await realpath(folder)).toLowerCase()!==resolve(folder).toLowerCase())throw Error('Choose an ordinary folder on the drive.');
   for(const section of Object.values(sections)){
     const path=join(folder,section);
     await rejectLink(path);
     await mkdir(path,{recursive:true});
   }
   const marker=join(folder,stampName), marked=await rejectLink(marker);
   let id=existing;
   if(!id&&marked)throw Error('An unrecognized marker is already on this drive. It was not changed.');
   if(!id){id=newId();await writeFile(marker,id+'\n',{flag:'wx'});}
   if(!known.includes(id))await save(registry,[...known,id]);
   console.log('Approved: '+folder+'\nPut media in Movies, Series, or Music. Future reconnects are detected automatically (allow about 20 seconds).');
 } finally{rl.close();}
}

async function start(localTest){
 const {createLibrary}=await import('./server.mjs');
 const port=localTest?8790:8789;
 let code;
 if(localTest){
   code=randomBytes(24).toString('hex');
   process.once('exit',()=>{try{unlinkSync(pilot);}catch{}});
   await save(pilot,{passes:[{hash:digest(code),accountId:'operator-loopback-preview',expiresAt:Date.now()+60*60*1000}]});
 }
 const server=await createLibrary({configPath:localTest?pilot:live,approvedRegistry:registry,secureCookie:!localTest});
 server.on('error',err=>{console.error(err.code==='EADDRINUSE'?'The server is already running or the port is in use.':err.message);process.exitCode=1;});
 server.listen(port,'127.0.0.1',()=>{
   if(localTest){
     console.log('PC-only preview: http://127.0.0.1:'+port+'/');
     console.log('Temporary preview code (1 hour): '+code);
     console.log('Paste it into the preview on this PC. It will not work on the customer server.');
   }else{
     console.log('Media server running at 127.0.0.1:'+port+'. Connect your private HTTPS gateway to this loopback address.');
     console.log('Only operator-issued paid-plan passes are accepted. This does not activate PalmPesa automatically.');
   }
   console.log('Leave this window open to keep the server running.');
 });
}

try{
 if(process.platform!=='win32')throw Error('This launcher is for Windows.');
 if(Number(process.versions.node.split('.')[0])<22)throw Error('Install Node.js 22 or newer, then run this again.');
 await initialize();
 const mode=process.argv[2];
 if(mode==='drive')await register();
 else if(mode==='preview'||mode==='serve')await start(mode==='preview');
 else throw Error('Choose the drive, preview, or server launcher.');
}catch(e){console.error(e.message);process.exitCode=1;}
