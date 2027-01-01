import {ShaderLib} from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import {terrain,meshLevel} from '../../bench/scatter/terrain/index.js';
import {makeLand,profiles} from '../../bench/scatter/terrain/land.js';
import {encode,decode,defaultLook} from '../../bench/scatter/library.js';

test('terrain recipes validate their benchmark axes and wind independently',()=>{
  const load=changes=>decode(encode('terrain',{...terrain.defaults,...changes},defaultLook));
  assert.equal(load({mode:'baked'}).recipe.wind,true);
  for(const bad of [{mode:'unknown'},{quality:[]},{scope:'grass'},{view:null},{wind:1}])assert.throws(()=>load(bad));
});

test('one continuous sampled heightfield at coincident coarse and fine vertices',()=>{
  for(const kind of Object.keys(profiles)){
    const a=makeLand(kind,41,'far'),b=makeLand(kind,41,'fine');
    for(let i=0;i<33;i++)for(let j=0;j<33;j++){
      const x=2.4*i/32-1.2,z=2.4*j/32-1.2;
      assert.ok(Math.abs(a.field.heightAt(x,z)-b.field.heightAt(x,z))<1e-6);
    }
    a.dispose();b.dispose();
  }
  assert.equal(meshLevel(2.7,'field'),'field');
  assert.equal(meshLevel(2.7,'fine'),'fine');
  assert.equal(meshLevel(7.5,'far'),'far');
  assert.equal(meshLevel(7.5,'field'),'field');
});

test('bakes once per template, preserves draw topology and releases every render target',()=>{
  const s={...terrain.defaults},object=terrain.create(s);
  const targets=new Set();
  let active=null,bakes=0;
  const renderer={
    getRenderTarget(){return active},
    setRenderTarget(target){active=target},
    render(mesh){
      const target=active;
      assert.ok(target);bakes++;
      targets.add(target);target.addEventListener('dispose',()=>targets.delete(target));
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    }
  };
  const measure=(override,distance=4)=>object.update({renderer,pbr:true,distance,override});
  const plain=measure('plain'),live=measure('live'),mixed=measure('hybrid');
  assert.equal(bakes,1);
  const baked=measure('baked');
  assert.equal(bakes,3);assert.equal(active,null);
  for(const result of [live,baked,mixed]){
    assert.equal(result.draws,4);
    assert.equal(result.triangles,plain.triangles);
  }
  assert.equal(live.vertices,mixed.vertices);
  assert.ok(baked.vertices>mixed.vertices);
  assert.equal(baked.bytes-mixed.bytes,2*256*256*8);
  const [, ,flowers,stones]=object.root.children;
  assert.ok(stones.geometry.attributes.stage.isInstancedBufferAttribute);
  for(const mesh of [flowers,stones]){
    for(const a of Object.values(mesh.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.uv.array.every(v=>v>0&&v<1));
  }
  const compile={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  flowers.material.onBeforeCompile(compile);
  assert.ok(compile.vertexShader.includes('bushWind'));
  object.animate(.25);
  assert.equal(compile.uniforms.bushWind.value.z,.25);
  object.action('wind');measure('baked');
  assert.equal(bakes,3);assert.equal(object.active,false);
  assert.equal(compile.uniforms.bushWind.value.x,0);
  assert.equal(measure('baked',1).level,'fine');
  assert.equal(bakes,5);assert.equal(targets.size,3);
  assert.equal(measure('baked',10).level,'far');
  assert.equal(targets.size,3);
  object.dispose();assert.equal(targets.size,0);
});

test('isolated scopes add up to the exact full frame without moving any instance',()=>{
  const s={...terrain.defaults},object=terrain.create(s);
  const measure=scope=>{s.scope=scope;return object.update({distance:5,pbr:true})};
  const all=measure('all'),sites=object.root.children.slice(2).map(m=>m.instanceMatrix.array.slice());
  const parts=['ground','plants','rocks'].map(measure);
  for(const key of ['triangles','count','draws','vertices'])assert.equal(all[key],parts.reduce((n,p)=>n+p[key],0));
  for(const [i,m] of object.root.children.slice(2).entries())assert.deepEqual(m.instanceMatrix.array,sites[i]);
  object.dispose();
});
