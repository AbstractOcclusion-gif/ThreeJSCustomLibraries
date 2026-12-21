// The bridge is bundled only into the local research HTML. Pass the absolute
// path to Unity-unveil/tools/character-lab in WORMER_LAB.
import {fileURLToPath} from 'node:url'
export async function buildBridge(){
 const {build}=await import('esbuild')
 const {REVISION}=await import('three')
 if(REVISION!=='180')throw Error('Use three@0.180.0')
 if(!process.env.WORMER_LAB)return ''
 const result=await build({entryPoints:[fileURLToPath(new URL('./wormer-bridge.mjs',import.meta.url))],alias:{wormer:process.env.WORMER_LAB},format:'iife',globalName:'Wormer',bundle:true,write:false,minify:true,legalComments:'inline'})
 return result.outputFiles[0].text
}
