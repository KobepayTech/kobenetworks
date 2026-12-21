import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
for(const d of ['dist/server','dist/.openai'])mkdirSync(d,{recursive:true})
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
writeFileSync('dist/server/index.js','const html='+JSON.stringify(readFileSync('index.html','utf8'))+';\n'+readFileSync('mikrotik/activation.mjs','utf8').replace(/^export /gm,'')+'\n'+
 readFileSync('payments.mjs','utf8').replace(/^import .*activation[.]mjs.*\n/,'') )
