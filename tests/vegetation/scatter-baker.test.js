import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {baker,bakeTemplate,fromSource} from '../../bench/scatter/baker/index.js';
import {encode,decode,defaultLook,families} from '../../bench/scatter/library.js';
import {writeAsset,readAsset} from '../../bench/scatter/baker/file.js';
import {atlasSize} from '../../bench/scatter/baker/bake.js';
import {MAX_VERTICES} from '../../bench/scatter/baker/runtime.js';

function renderer(){
  const initial={name:'host'},targets=new Set();
  return {
    active:initial,initial,targets,bakes:0,
    getRenderTarget(){return this.active},
    setRenderTarget(t){this.active=t},
    render(mesh){
      this.bakes++;
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      const target=this.active;
      assert.equal(target.textures.length,2);
      targets.add(target);target.addEventListener('dispose',()=>targets.delete(target));
    },
    async readRenderTargetPixelsAsync(target,x,y,w,h,buffer,face,i){
      assert.ok(targets.has(target));return buffer.fill(40+i);
    }
  };
}
const recipe=(source,kind)=>({...baker.defaults,source,kind,quality:'field'});
const preset=s=>encode('baker',s,defaultLook);
test('Hybrid is the new terrain default and explicit Live recipes are preserved',()=>{
  const s=families.terrain.defaults;
  assert.equal(s.mode,'hybrid');
  assert.equal(decode(encode('terrain',{...s,mode:'live'},defaultLook)).recipe.mode,'live');
});
test('all catalogues use the same generator, atlas, batch and release flow',()=>{
  const r=renderer();
  let total=0;
  for(const source of ['plants','hedges','rocks'])for(const kind of Object.keys(families[source].items)){
    const state=recipe(source,kind);
    const asset=bakeTemplate(r,decode(preset(state)).recipe);
    assert.equal(r.active,r.initial);
    assert.equal(r.bakes,++total);
    assert.equal(asset.target.width<=512,true);
    const {position,uv}=asset.geometry.attributes;
    assert.equal(uv.count,position.count);
    assert.ok(uv.array.every(v=>Number.isFinite(v)&&v>0&&v<1));
    const a=asset.createBatch(5),b=asset.createBatch(9);
    assert.equal(a.geometry,b.geometry);assert.equal(a.material,b.material);
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    a.material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('microMap'));
    asset.configure(false,.43);
    assert.equal(shader.uniforms.relief.value,0);
    if(source==='rocks'){
      assert.equal(shader.uniforms.water.value,.43);
      assert.ok(shader.fragmentShader.includes('dFdx(q)'));
    }else{
      assert.ok(shader.fragmentShader.includes('weedsLeafTransmission'));
      asset.setWind({x:1,z:2},3);
      assert.deepEqual(shader.uniforms.bushWind.value.toArray(),[1,2,3]);
      assert.equal(a.customDepthMaterial,b.customDepthMaterial);
    }
    const root=new T.Group();root.add(a,b);asset.dispose();asset.dispose();
    assert.equal(root.children.length,0);assert.equal(r.targets.size,0);
    assert.throws(()=>asset.createBatch());
  }
  assert.equal(total,20);
});
test('binary export contains independent surface maps and loads without a renderer or a rebake',async()=>{
  const r=renderer(),s=recipe('plants','dandelion'),original=bakeTemplate(r,s);
  const bytes=await (await writeAsset(r,original,preset(s))).arrayBuffer();
  const {asset,preset:saved}=readAsset(bytes);
  assert.deepEqual(decode(saved).recipe,s);
  assert.deepEqual(asset.images.map(t=>t.image.data[0]),[40,41]);
  for(const name of ['position','normal','uv'])
    assert.deepEqual(asset.geometry.attributes[name].array,original.geometry.attributes[name].array);
  const obj=baker.create(s,null,null,asset);
  assert.equal(obj.root.geometry,asset.geometry);
  s.view='group';obj.frame();
  const {triangles,count,draws}=obj.update({pbr:true});
  assert.equal(draws,1);assert.equal(count,100);assert.ok(triangles<=160000);
  obj.action('wind');obj.animate(.5);obj.dispose();original.dispose();
  assert.equal(r.bakes,1);
  assert.throws(()=>readAsset(bytes.slice(0,-1)));
  const invalid=bytes.slice(0);new Float32Array(invalid,4096,1)[0]=Infinity;
  assert.throws(()=>readAsset(invalid));
  assert.throws(()=>readAsset(new ArrayBuffer(16)));
});
test('recipe validation, bake limits and failed GPU work keep the host safe',()=>{
  for(const changes of [{kind:'rose'},{clock:true,kind:'fern'},{wet:400},{source:'constructor'},{quality:'ultra'}])
    assert.throws(()=>decode(preset({...baker.defaults,...changes})));
  assert.equal(atlasSize(MAX_VERTICES/3,true),1024);
  assert.throws(()=>atlasSize(MAX_VERTICES/3+1,true));
  const r=renderer();r.render=()=>{throw Error('interrupted')};
  assert.throws(()=>bakeTemplate(r,recipe('rocks','alpine')),/interrupted/);
  assert.equal(r.active,r.initial);
  const clock=fromSource('plants',{...families.plants.defaults,view:'clock'});
  assert.equal(clock.clock,true);assert.equal(clock.quality,'fine');
});

import {findTypes,prototypeKey} from '../../bench/scatter/catalogue.js';

test('Field and Fine coastal files keep all attributes, live controls and a bounded preview without rebaking',async()=>{
  const keys=new Set();
  for(const entry of findTypes({collection:'shallows'}))for(const quality of ['field','fine']){
    const r=renderer(),s={...recipe(entry.source,entry.kind),quality};
    keys.add(prototypeKey(s));
    const a=bakeTemplate(r,s);
    const buffer=await (await writeAsset(r,a,preset(s))).arrayBuffer();
    const {asset,preset:saved}=readAsset(buffer);
    for(const key of ['position','normal','uv']){
      const attr=asset.geometry.attributes[key];
      assert.ok(attr.array.every(Number.isFinite));
      assert.deepEqual(attr.array,a.geometry.attributes[key].array);
    }
    const state=decode(saved).recipe;
    const object=baker.create(state,null,r,asset);
    assert.equal(object.asset,asset);
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    asset.material.onBeforeCompile(shader);
    state.view='group';object.frame();
    const stats=object.update({pbr:true});
    assert.ok(stats.triangles<=160000&&stats.count<=100);
    assert.equal(stats.draws,1);
    if(entry.motion==='current'){
      const depth={uniforms:{},vertexShader:T.ShaderLib.depth.vertexShader};
      asset.depth.onBeforeCompile(depth);
      assert.equal(depth.uniforms.bushWind,shader.uniforms.bushWind);
      assert.match(depth.vertexShader,/max\(0\.,position.y\)/);
      object.animate(1);
      assert.notEqual(shader.uniforms.bushWind.value.y,0);
      object.action('wind');object.update({pbr:true});
      assert.equal(shader.uniforms.bushWind.value.y,0);
    }else{
      state.wet=85;object.update({pbr:true});
      assert.equal(shader.uniforms.water.value,.85);
    }
    assert.equal(r.bakes,1);
    let freed=0;
    for(const image of asset.images)image.addEventListener('dispose',()=>freed++);
    object.dispose();asset.dispose();a.dispose();
    assert.equal(freed,2);assert.equal(r.targets.size,0);
  }
  assert.equal(keys.size,12);
});
