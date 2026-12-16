import {buildBridge} from './bridge-build.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
const root=new URL('.',import.meta.url),seen=new Set(),parts=[]
function collect(url){
 if(seen.has(url.href))return
 seen.add(url.href)
 const js=readFileSync(url,'utf8').replace(/^import .*?from ['"](.+?)['"];?$/gm,(_,path)=>{collect(new URL(path,url));return ''})
 parts.push(js.replace(/^export /gm,''))
}
collect(new URL('main.mjs',root))
parts.unshift(process.env.WORMER_BRIDGE?readFileSync(process.env.WORMER_BRIDGE,'utf8'):process.env.WORMER_LAB?await buildBridge():'')
const html=readFileSync(new URL('index.html',root),'utf8')
writeFileSync(process.argv[2]||'WaterKit-V6.6b.html',html.replace('src="./main.mjs">',()=>'>\n'+parts.join('\n')))
