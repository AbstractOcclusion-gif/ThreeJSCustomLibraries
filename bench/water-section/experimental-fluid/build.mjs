import {readFileSync,writeFileSync} from 'node:fs';
const root=new URL('.',import.meta.url),read=n=>readFileSync(new URL(n,root),'utf8');
const modules=['../../../src/water-section/experimental-fluid/fluid.js','scene.js','../../../src/water-section/experimental-fluid/particle-index.js','../../../src/water-section/experimental-fluid/domain.js','../../../src/water-section/experimental-fluid/surface.js','../../../src/water-section/experimental-fluid/effects.js','../../../src/water-section/experimental-fluid/optics.js','renderer.js'].map(n=>read(n).replace(/^import .*;\n/gm,'').replace(/^export /gm,'')).join('\n');
if(!process.argv[2])throw Error('Provide an output HTML path outside the source tree');
writeFileSync(process.argv[2],read('page.template.html').replace('/* MODULES */',()=>modules));
