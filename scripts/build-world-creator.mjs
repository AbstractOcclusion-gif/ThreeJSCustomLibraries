// Build only the World Creator bench into an offline HTML file. Uses the pinned Vite
// toolchain and the normal editor entry; no other bench, deployment or new dependency.
import {build} from 'vite';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assembleWorldCreator} from './world-creator-offline.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const bench=resolve(root,'bench/world-creator');
const launcher=resolve(root,'bench/ui-demo.js');
// The shared panel remains intact; the cross-bench navigator has no destination
// in a one-page file. Do not mount that one side-effect entry in offline builds.
const offlineLauncher={name:'world-creator-offline-launcher',enforce:'pre',transform(code,id){if(id===launcher)return {code:'export {};',map:null};}};
const result=await build({root,configFile:false,publicDir:false,plugins:[offlineLauncher],build:{
 write:false,target:'es2022',minify:true,cssCodeSplit:false,modulePreload:false,assetsInlineLimit:()=>true,
 lib:{entry:resolve(bench,'main.js'),name:'WorldCreator',formats:['iife'],fileName:()=> 'world-creator.js'},
 rollupOptions:{output:{inlineDynamicImports:true}}
}});
const outputs=(Array.isArray(result)?result:[result]).flatMap(r=>r.output??[]);
const html=assembleWorldCreator(await readFile(resolve(bench,'index.html'),'utf8'),outputs);
const destination=resolve(process.argv[2]??resolve(root,'dist/world-creator-offline/World-Creator.html'));
await mkdir(dirname(destination),{recursive:true});await writeFile(destination,html);
console.log('Offline World Creator: '+destination+' ('+Buffer.byteLength(html)+' bytes)');
