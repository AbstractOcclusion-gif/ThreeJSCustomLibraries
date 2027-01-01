import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {families,decode,encode,defaultLook} from './library.js';

const camera=new T.PerspectiveCamera(33,1.3,.001,200);
camera.position.set(1,2,4);camera.lookAt(0,.6,0);
const view={camera,height:500,pbr:true};
for(const [id,family] of Object.entries(families))test(id+' survives a shared recipe round trip and releases its model',()=>{
  const data=encode(id,structuredClone(family.defaults),{...defaultLook,light:'sunset'});
  const loaded=decode(JSON.parse(JSON.stringify(data)));
  assert.equal(loaded.look.light,'sunset');
  assert.deepEqual(loaded.recipe,data.recipe);
  const object=family.create(loaded.recipe,()=>{});
  const stats=object.update(view);
  assert.ok(stats.count>0&&stats.triangles>0&&stats.draws>0);
  assert.ok(object.frame().centre.toArray().every(Number.isFinite));
  const owned=new Set();
  object.root.traverse(node=>{if(node.geometry)owned.add(node.geometry)});
  for(const g of owned)g.addEventListener('dispose',()=>owned.delete(g));
  object.dispose();assert.equal(owned.size,0);
});

test('legacy saved groups and hedge layouts load with no active simulation',()=>{
  const rock=decode(families.rocks.defaults.saved);
  assert.equal(rock.recipe.saved.rocks.length,36);
  const group=families.rocks.create(rock.recipe,()=>{});
  assert.equal(group.busy,false);group.dispose();
  const shrub=decode({...families.hedges.defaults,schema:'three-kit/hedgerow',version:1});
  assert.equal(shrub.family,'hedges');
  assert.equal(shrub.recipe.kind,'rose');
});
test('bad files are rejected before creating meshes',()=>{
  const data=encode('plants',families.plants.defaults,defaultLook);
  for(const bad of [{version:9},{look:{}},{family:'__proto__'},{recipe:{...data.recipe,kind:'missing'}},
    {recipe:{...data.recipe,seed:-1}},{recipe:{...data.recipe,quality:'old',view:'clock'}}]){
    assert.throws(()=>decode({...data,...bad}));
  }
});
