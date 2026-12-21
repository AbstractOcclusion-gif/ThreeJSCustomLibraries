import {Script} from 'node:vm'
import {buildBridge} from './bridge-build.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
const root=new URL('.',import.meta.url),seen=new Set(),parts=[]
function collect(url){
 if(seen.has(url.href))return
 seen.add(url.href)
 const js=readFileSync(url,'utf8').replace(/^(?:import .*?|export \* )from ['"](.+?)['"];?$/gm,(_,path)=>{collect(new URL(path,url));return ''})
 parts.push(js.replace(/^export /gm,''))
}
collect(new URL('worker-run.mjs',root))
const thread=parts.join('\n')+'\nconst processBatch=solverLoop((msg,list)=>self.postMessage(msg,list));self.onmessage=event=>processBatch(event.data)'
parts.length=0;seen.clear()
collect(new URL('main.mjs',root))
const lite=process.argv.includes("--lite")
if(!lite)parts.unshift(process.env.WORMER_BRIDGE?readFileSync(process.env.WORMER_BRIDGE,'utf8'):process.env.WORMER_LAB?await buildBridge():'')
if(!lite)parts.splice(1,0,'// End of Creature bridge')
let html=readFileSync(new URL('index.html',root),'utf8')
if(lite)html=html.replace('Run 1 min','Run 48 s').replace('Sustained · 5 min','Sustained · 4 min').replace('V6.6j','V6.6j Lite').replace(/id="(gpu|thread)" type="checkbox" checked/g,'id="$1" type="checkbox"')
const entry='<script type="module" src="./main.mjs"></script>'
const scripts='<script type="text/plain" id="solverCode">'+thread+'</script>\n'+
 '<script>(()=>{\n"use strict";\n'+parts.join('\n')+'\n})();</script>'
if(!html.includes(entry))throw Error('Missing lab entry')
// Strict block scope also catches duplicate function declarations in a bridge.
new Script('"use strict";{\n'+parts.join('\n')+'\n}')
new Script(thread);new Script('(()=>{"use strict";\n'+parts.join("\n")+"\n})();")
writeFileSync(process.argv[2]||'WaterKit-V6.6j.html',html.replace(entry,()=>scripts))
