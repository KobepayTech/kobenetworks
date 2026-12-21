import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {render} from './render-install.mjs'
const template=readFileSync(new URL('./install-first-site.rsc',import.meta.url),'utf8')
const good=JSON.parse(readFileSync(new URL('./site.example.json',import.meta.url),'utf8'))
test('render keeps interlock and disabled services, changes only the site settings',()=>{
 const generated=render(template,{...good,guestPrefix:'172.20.4',loginHost:'Login.Example.Net'})
 assert.match(generated,/:local guestRange 172\.20\.4\.0\/24;/)
 assert.match(generated,/:local loginHost "login\.example\.net";/)
 assert.match(generated,/:local approve "REVIEW_REQUIRED";/)
 assert.match(generated,/\/ip dhcp-server add[^\n]*disabled=yes/)
 assert.match(generated,/\/ip hotspot add[^\n]*disabled=yes/)
 assert.match(generated,/name="kobe-paid" shared-users=1/)
 assert.doesNotMatch(generated,/\/system reset-configuration|\/system reboot|\/ip service (enable|set)|\/ip hotspot enable/)
})
const bad=[
 {guestPort:'ether1'},
 {guestPort:'ether2"; :put 1;'},
 {guestPrefix:'172.32.0'},
 {guestPrefix:'010.0.0'},
 {loginHost:'https://example.net'},
 {webCert:'REPLACE_ME'}
]
for(const value of bad)test('rejects invalid '+JSON.stringify(value),()=>assert.throws(()=>render(template,{...good,...value})))
