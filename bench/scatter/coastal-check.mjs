import test from 'node:test';
import assert from 'node:assert/strict';
import {findTypes,prototypeKey,collections} from './catalogue.js';
import {TERRAIN_BIOMES} from '../../src/terrain/biomes.js';

test('collection references resolve once, and only generator inputs change file keys',()=>{
  const all=findTypes();
  assert.equal(new Set(all.map(e=>e.type)).size,all.length);
  for(const [collection,c] of Object.entries(collections)){
    const entries=findTypes({collection});
    assert.equal(entries.length,c.types.length);
    for(const e of entries){
      assert.equal(findTypes({type:e.type})[0],e);
      for(const biome of e.biomes){
        assert.ok(Object.hasOwn(TERRAIN_BIOMES,biome));
        assert.ok(findTypes({biome}).includes(e));
      }
    }
  }
  assert.equal(findTypes({collection:'__proto__'}).length,0);
  assert.equal(findTypes({biome:'swash'}).length,0);
  const recipe={source:'plants',kind:'dandelion',quality:'field',seed:41};
  const key=prototypeKey(recipe);
  for(const change of [{seed:42},{clock:true},{quality:'fine'}])assert.notEqual(key,prototypeKey({...recipe,...change}));
  assert.equal(key,prototypeKey({...recipe,wet:20,view:'group',light:'day'}));
});

import {generateTemplate,baker} from './baker/index.js';
import {seaFlow,SURF} from '../demo-diorama/sea-plants.js';
import {currentWind} from '../botany/breeze.js';
import {Vector3} from 'three';
test('swell and current drive the common wind input, with fixed roots',()=>{
  const wind={value:new Vector3()},time=SURF.period/4,current={x:1,z:2};
  const flow=seaFlow({},time,current);
  currentWind(wind,time,true,current);
  assert.deepEqual(wind.value.toArray().slice(0,2),[flow.x,flow.z]);
  assert.ok(flow.z<0);
  currentWind(wind,time,false);
  assert.equal(wind.value.x,0);assert.equal(wind.value.y,0);
  for(const entry of findTypes({collection:'shallows',source:'plants'})){
    for(const quality of ['field','fine']){
      const t=generateTemplate({...baker.defaults,...entry,quality});
      const g=t.geometry;
      assert.equal(g.boundingBox.min.y,0);
      assert.ok(g.attributes.normal.array.every(Number.isFinite));
      assert.ok(g.boundingBox.max.y>0);
      t.dispose();
    }
  }
});
