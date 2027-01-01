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

import {finishes,layout} from '../rocks/study/shape.js';
import {materials} from '../rocks/study/material.js';
import {bindShore} from '../rocks/study/shore.js';
import {ShaderLib,DataTexture} from 'three';
import {makeAsset} from './baker/runtime.js';

test('shore binding follows both mineral paints and collection aliases share a prototype',()=>{
  const sea={glsl:'// host ocean',uniforms:{tShore:{value:{}}}};
  const check=material=>{
    bindShore(material,sea);
    const shader={...ShaderLib.standard,uniforms:{}};
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.tShore,sea.uniforms.tShore);
    assert.ok(shader.fragmentShader.indexOf('roughnessFactor=mix(shine')<shader.fragmentShader.indexOf('float wet = shoreWetness'));
    assert.match(shader.fragmentShader,/float wet = shoreWetness/);
    assert.throws(()=>bindShore(material,sea));
  };
  assert.deepEqual(['alpine','desert','coast','woodland'].map(k=>finishes[k].id),[0,1,2,3]);
  assert.equal(new Set(Object.values(finishes).map(f=>f.id)).size,Object.keys(finishes).length);
  for(const entry of findTypes({collection:'shallows',source:'rocks'})){
    const s={...baker.defaults,...entry};
    const m=materials(s.kind);
    check(m.near);check(m.far);m.dispose();
    assert.equal(layout(41,s.kind,8).length,8);
    const t=generateTemplate(s);
    const a=makeAsset(t.geometry,[new DataTexture(null,256,256),new DataTexture(null,256,256)],true,t.dispose);
    check(a.material);a.dispose();
    if(s.kind!=='slab'){
      const [alias]=findTypes({collection:'pebbles',type:entry.type});
      assert.equal(prototypeKey(s),prototypeKey({...baker.defaults,...alias}));
    }
  }
});
