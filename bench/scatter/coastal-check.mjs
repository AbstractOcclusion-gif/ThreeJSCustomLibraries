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
