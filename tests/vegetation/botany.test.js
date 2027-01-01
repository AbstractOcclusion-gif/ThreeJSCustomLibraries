import test from 'node:test';
import {catalogue,generate} from '../../bench/botany/catalogue.js';
import assert from 'node:assert/strict';
import {GROUND_KINDS} from '../../src/vegetation/ground-kinds.js';
import {seededRandom} from '../../src/core/hash.js';

for(const kind of Object.keys(catalogue)) test('Botany preserves the original and generates repeatable, indexable '+kind,()=>{
  const counts=[];
  const aquatic=catalogue[kind].site?.motion==='current';
  for(const mode of aquatic?['field','macro']:['old','field','macro']){
    const model=generate(kind,41,mode);
    if(mode==='old'){const original=GROUND_KINDS[kind](seededRandom(41));for(const key of ['position','color','sway'])assert.deepEqual(model[key],original[key]);}
    if(mode!=='old')assert.deepEqual(model,generate(kind,41,mode));
    counts.push(model.position.length/9);
    for(const seed of [41,42,47]){
      const {color,position,surface,joined,joins}=generate(kind,seed,mode);
      assert.equal(position.length%9,0);
      assert.equal(position.length,color.length);
      assert.ok(position.every(Number.isFinite)&&color.every(Number.isFinite));
      if(mode==='old')continue;
      assert.equal(surface.length,color.length);
      assert.ok(surface.every(Number.isFinite));
      assert.equal(joins.length,position.length/3);
      assert.ok(joins.every(k=>k>=0&&k<joined));
      const first=new Int32Array(joined).fill(-1);
      joins.forEach((k,i)=>{
        if(first[k]===-1)first[k]=i;
        else for(const values of [position,color,surface])for(let j=0;j<3;j++)
          assert.equal(values[3*i+j],values[3*first[k]+j]);
      });
    }
  }
  assert.ok(counts[0]<counts[1]&&(aquatic||counts[1]<counts[2]));
});

for(const mode of ['field','macro']) test('Botany seed ranges and lucky leaflet in '+mode,()=>{
  const clock=generate('dandelion',41,mode,true);
  assert.equal(clock.fruits.length,mode==='macro'?162:52);
  assert.equal(clock.fruits.at(-1).end,clock.position.length/3);
  assert.equal(clock.position.length,clock.surface.length);
  assert.ok(clock.position.every(Number.isFinite));
  assert.ok(generate('clover',47,mode).position.length>generate('clover',41,mode).position.length);
});
