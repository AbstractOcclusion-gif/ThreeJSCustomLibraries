import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assembleWorldCreator} from '../../scripts/world-creator-offline.js';
const html='<html><head></head><body><aside id="error" hidden></aside><script type="module" src="./main.js"></script></body></html>';
const js={type:'chunk',isEntry:true,imports:[],dynamicImports:[],referencedFiles:[],code:'(()=>{const a="</script>";})();'};
const css={type:'asset',fileName:'world-creator.css',source:'body{color:red}'};
test('offline World Creator embeds script, styles and startup guard',()=>{
 const out=assembleWorldCreator(html,[js,css]);
 assert.match(out,/<style>body\{color:red\}<\/style>/);assert.ok(out.includes('unhandledrejection'));
 assert.ok(out.includes('<\\/script>'));assert.ok(!out.includes('src="./main.js"'));
 assert.equal((out.match(/<script>/g)??[]).length,2);
});
test('offline assembly refuses extra dependencies and missing entry',()=>{
 assert.throws(()=>assembleWorldCreator(html,[{...js,imports:['external.js']},css]),/self-contained/);
 assert.throws(()=>assembleWorldCreator(html,[js,css,{type:'asset',fileName:'image.png',source:''}]),/External output/);
 assert.throws(()=>assembleWorldCreator(html,[js,{...js,isEntry:false}]),/self-contained/);
 assert.throws(()=>assembleWorldCreator('<html></html>',[js]),/HTML entry/);
});
