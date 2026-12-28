// Bake each EZ-Tree once with the vegetation bench's four azimuth views.
// Development dependency: Playwright with Chromium. No GPU bake on the tablet.
import {createRequire} from 'node:module';
import {writeFileSync, readFileSync} from 'node:fs';
import {build} from 'esbuild';
const {chromium} = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import * as T from 'three';
 import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
 import {treeTemplate} from './bench/demo-flyby/ez-tree.js';
 import {bakeTreeImpostor} from './bench/vegetation/tree-impostors.js';
 const renderer=new T.WebGLRenderer({alpha:true});
 const scene=new T.Scene();
 window.bake=async ({data,name})=>{
  const glb=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  const {scene:model}=await new GLTFLoader().parseAsync(glb.buffer,'');
  const parts={};
  model.traverse(o=>{if(o.isMesh)parts[o.material.name]=o});
  const {leaves,branches}=parts;
  let tree;
  if(name==='pine'){
    const bounds=new T.Box3().setFromObject(model),size=bounds.getSize(new T.Vector3());
    const centre=bounds.getCenter(new T.Vector3());
    const width=Math.max(size.x,size.z);
    model.scale.set(2.55/width,1/size.y,2.55/width);
    model.position.set(-centre.x*model.scale.x,-bounds.min.y/size.y,-centre.z*model.scale.z);
    model.traverse(o=>{
      if(!o.isMesh)return;
      const wood=o.material.name.includes('bark');
      o.material=new T.ShaderMaterial({side:T.DoubleSide,
        vertexShader:'varying float tone;void main(){vec4 p=modelMatrix*vec4(position,1.);tone=.24+.27*p.y+.24*abs(normal.y);gl_Position=projectionMatrix*viewMatrix*p;}',
        fragmentShader:'varying float tone;void main(){gl_FragColor=vec4(vec3('+(wood?'.13':'tone')+'),1.);}'});
    });
    // Fill out the open needle sprays before mipmapping. Only duplicate
    // the crown, so all four views keep a single trunk.
    tree=new T.Group();
    tree.add(model);
    for(const angle of [1.73,3.8]){
      const layer=model.clone();
      layer.rotation.y=angle;
      layer.scale.y*=.95;
      layer.traverse(o=>{if(o.isMesh&&!o.name.toLowerCase().includes('needle'))o.visible=false});
      tree.add(layer);
    }
  }else{
  const g=treeTemplate(branches.geometry,leaves.geometry,branches.material.map.repeat);
  const material=new T.ShaderMaterial({
   side:T.DoubleSide, uniforms:{foliage:{value:leaves.material.map}},
   vertexShader:'attribute float leaf;varying vec2 tex;varying float card,y;void main(){tex=uv;card=leaf;y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'uniform sampler2D foliage;varying vec2 tex;varying float card,y;void main(){vec4 c=texture2D(foliage,tex);if(card>.5 && c.a<.42)discard;float tone=card>.5?clamp(.24+c.g*1.25+.21*y,.1,.97):.14;gl_FragColor=vec4(tone,tone,tone,1.);}'
  });
  tree=new T.Mesh(g,material);
  }
  // Fixed normalized envelope: 3 radii wide and 1.08 heights tall after padding.
  const box=new T.Box3(new T.Vector3(-1.5/1.08,0,0),new T.Vector3(1.5/1.08,1,0));
  const {atlas}=bakeTreeImpostor(renderer,scene,tree,box);
  const pixels=new Uint8Array(atlas.width*atlas.height*4);
  renderer.readRenderTargetPixels(atlas,0,0,atlas.width,atlas.height,pixels);
  const canvas=Object.assign(document.createElement('canvas'),{width:atlas.width,height:atlas.height});
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(canvas.width,canvas.height);
  for(let y=0;y<atlas.height;y++){
   let start=(atlas.height-1-y)*atlas.width*4;
   im.data.set(pixels.subarray(start,start+atlas.width*4),y*atlas.width*4);
  }
  ctx.putImageData(im,0,0);
  atlas.dispose();
  return canvas.toDataURL().split(',')[1];
 };`,
    },
    bundle: true,
    format: 'iife',
    write: false,
    define: {'import.meta.url': '"https://localhost/"'},
  });
  await page.addScriptTag({content: result.outputFiles[0].text});
  for (const name of ['oak', 'bush', 'pine']) {
    const data = readFileSync(
      name === 'pine' ? 'assets/trees/pine.glb' : 'assets/trees/ez-' + name + '-lod2.glb',
    ).toString('base64');
    const png = await page.evaluate((input) => window.bake(input), {data, name});
    writeFileSync('bench/demo-flyby/assets/' + name + '-views.png', Buffer.from(png, 'base64'));
  }
} finally {
  await browser.close();
}
