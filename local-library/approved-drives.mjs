import {lstat,readFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';

export const stampName='.kobe-media-id';
export const idFormat=/^[0-9a-f]{32}$/;
export const sections={movies:'Movies',series:'Series',music:'Music'};

export function windowsVolumes(){
  if(process.platform!=='win32')return [];
  return Array.from({length:24},(_,i)=>String.fromCharCode(67+i)+':\\');
}

export async function getStamp(volume) {
  try {
    const base=join(volume,'KobeMedia'), stamp=join(base,stampName);
    if(!(await lstat(base)).isDirectory()||(await lstat(base)).isSymbolicLink())return null;
    const info=await lstat(stamp);
    if(!info.isFile()||info.size>64)return null;
    const canonical=await realpath(stamp);
    if(process.platform==='win32'?canonical.toLowerCase()!==stamp.toLowerCase():canonical!==stamp)return null;
    const id=(await readFile(stamp,'utf8')).trim();
    return idFormat.test(id)?id:null;
  } catch{return null;}
}

export async function discoverApproved(registryPath,volumes=windowsVolumes) {
  if(!registryPath)return [];
  const approved=await readFile(registryPath,'utf8').then(JSON.parse).catch(()=>[]);
  if(!Array.isArray(approved)||approved.length>20)return [];
  const allowed=new Set(approved.filter(x=>typeof x==='string'&&idFormat.test(x)));
  if(!allowed.size)return [];
  const found=await Promise.all(volumes().map(async volume=>({volume,id:await getStamp(volume)})));
  const count=new Map();
  for(const {id} of found)if(allowed.has(id))count.set(id,(count.get(id)||0)+1);
  return found.flatMap(({volume,id})=>count.get(id)===1?Object.entries(sections).map(([kind,folder])=>({
    kind,root:join(volume,'KobeMedia',folder),volume,driveId:id
  })):[]);
}
