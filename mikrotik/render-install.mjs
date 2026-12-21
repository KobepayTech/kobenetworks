import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
export function render(template, config) {
 const port=/^[A-Za-z0-9_-]{1,31}$/
 const names=[config.wanPort,config.guestPort,config.adminPort]
 if(names.some(v=>typeof v!=='string'||!port.test(v))||new Set(names).size!==3)throw Error('Choose three distinct interface names')
 if(typeof config.webCert!=='string'||!port.test(config.webCert)||config.webCert==='REPLACE_ME')throw Error('Set the TLS certificate name')
 if(typeof config.loginHost!=='string'||config.loginHost.length>253||!/^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(config.loginHost))throw Error('Set the TLS DNS host')
 const o=String(config.guestPrefix??'').split('.')
 if(o.length!==3||o.some(n=>!/^(?:0|[1-9]\d{0,2})$/.test(n)||Number(n)>255)||!(o[0]==='10'||(o[0]==='172'&&Number(o[1])>=16&&Number(o[1])<=31)||(o[0]==='192'&&o[1]==='168')))throw Error('Choose an unused private /24 as three octets')
 const p=o.join('.')
 const m={wanPort:'"'+names[0]+'"',guestPort:'"'+names[1]+'"',adminPort:'"'+names[2]+'"',webCert:'"'+config.webCert+'"',loginHost:'"'+config.loginHost.toLowerCase()+'"',guestRange:p+'.0/24',gatewayIP:p+'.1',gatewayCIDR:p+'.1/24',dhcpRange:'"'+p+'.20-'+p+'.250"'}
 for(const [name,value] of Object.entries(m)){
  const key=new RegExp('^([ \\t]*:local '+name+' )[^;\\n]+;','gm')
  if([...template.matchAll(key)].length!==1)throw Error('Unrecognized installer field: '+name)
  template=template.replace(key,(_,s)=>s+value+';')
 }
 return template
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==3)throw Error('Usage: node mikrotik/render-install.mjs site.json > install-site.rsc')
  const site=JSON.parse(await readFile(process.argv[2],'utf8'))
  process.stdout.write(render(await readFile(new URL('./install-first-site.rsc',import.meta.url),'utf8'),site))
 }catch(error){console.error(error.message);process.exitCode=1}
}
