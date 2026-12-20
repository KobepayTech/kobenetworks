import {createHash} from 'node:crypto';
import {opendir,realpath,lstat} from 'node:fs/promises';
import {basename,extname,isAbsolute,join,parse,relative,resolve,sep} from 'node:path';

const formats={
  movies:{'.mp4':'video/mp4'},
  series:{'.mp4':'video/mp4'},
  music:{'.m4a':'audio/mp4','.mp3':'audio/mpeg'}
};
const coverExts=['.webp','.jpg','.jpeg','.png'];
const expectedMissing=e=>['ENOENT','ENOTDIR','EACCES','EPERM','EIO','ENODEV'].includes(e.code);
const cleanText=s=>s.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120);
const display=s=>cleanText(s.replace(/_/g,' '))||'Untitled';
const partsEq=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const inside=(root,path)=>{
  const rel=relative(root,path);
  return rel!==''&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);
};

export function listRoots(entries,configPath) {
  if(!Array.isArray(entries)||entries.length>20)throw Error('Set up to 20 media folders.');
  const seen=new Set();
  return entries.map(({kind,path},index)=>{
    if(!Object.hasOwn(formats,kind)||typeof path!=='string'||!isAbsolute(path))throw Error('Use absolute paths and movies, series or music.');
    const root=resolve(path);
    if(root===parse(root).root||inside(root,configPath)||partsEq(root,configPath))throw Error('Select a media folder, not an entire disk or a folder containing the library config.');
    const key=(process.platform==='win32'?root.toLowerCase():root);
    if(seen.has(key))throw Error('Do not add the same folder twice.');
    seen.add(key);
    return {kind,root,index};
  });
}
export async function safeMediaPath(root,candidate) {
  if(!inside(root,candidate))return null;
  const canonical=await realpath(candidate).catch(e=>{if(expectedMissing(e)||e.code==='ELOOP')return null;throw e;});
  return canonical&&partsEq(canonical,candidate)&&inside(root,canonical)?canonical:null;
}

export function createDriveCatalog(roots,{ttl=20_000,maxEntries=5000,maxVisited=40000}={}) {
  let cached=[], validUntil=0, running;
  async function scan() {
    const media=[];
    let visited=0;
    async function walk(root,path,segments){
      if(segments.length>8||visited>=maxVisited||media.length>=maxEntries)return;
      if(segments.length&&!(await safeMediaPath(root.root,path)))return;
      const dir=await opendir(path).catch(e=>{if(expectedMissing(e))return null;throw e;});
      if(!dir)return;
      for await(const item of dir){
        if(++visited>maxVisited||media.length>=maxEntries)break;
        if(item.name.startsWith('.')||/[\\:\u0000-\u001f]/.test(item.name)||item.isSymbolicLink())continue;
        const file=join(path,item.name);
        if(item.isDirectory()){
          await walk(root,file,[...segments,item.name]);
          continue;
        }
        const ext=extname(item.name).toLowerCase();
        const mime=formats[root.kind][ext];
        if(!item.isFile()||!mime||!(await safeMediaPath(root.root,file)))continue;
        const title=display(basename(item.name,extname(item.name)));
        const group=root.kind==='movies'?(segments[0]?display(segments[0]):'Movies'):
          root.kind==='music'?(segments.length?segments.map(display).join(' / '):'Music'):
          (segments.length?segments.map(display).join(' / '):'Series');
        const id='drive-'+createHash('sha256').update(root.kind+'\0'+(root.driveId||root.root)+'\0'+relative(root.root,file)).digest('hex').slice(0,32);
        let poster=null;
        for(const stem of [basename(file,extname(file)),root.kind==='music'?'cover':'poster']){
          for(const extension of coverExts){
            const candidate=join(path,stem+extension), info=await lstat(candidate).catch(e=>{if(expectedMissing(e))return null;throw e;});
            if(info?.isFile()&&info.size>0&&info.size<=5_000_000){poster=candidate;break;}
          }
          if(poster)break;
        }
        media.push({id,title,group,kind:root.kind,file,root:root.root,volume:root.volume,driveId:root.driveId,poster,mime,ext});
      }
    }
    for(const root of typeof roots==='function'?await roots():roots){
      const actual=await realpath(root.root).catch(e=>{if(expectedMissing(e)||e.code==='ELOOP')return null;throw e;});
      if(actual&&partsEq(actual,root.root))await walk(root,root.root,[]);
    }
    return media.sort((a,b)=>a.group.localeCompare(b.group,undefined,{numeric:true})||a.title.localeCompare(b.title,undefined,{numeric:true})||a.id.localeCompare(b.id));
  }
  return async ()=>{
    if(running)return running;
    if(Date.now()<validUntil)return cached;
    running=scan().then(result=>{cached=result;return result;}).finally(()=>{validUntil=Date.now()+ttl;running=null;});
    return running;
  };
}
