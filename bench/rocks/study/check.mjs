import {createStone,layout,detailFor,LEVELS,PIXELS,finishes} from './shape.js';
import assert from 'node:assert/strict';
import test from 'node:test';
for(const profile in finishes)test(profile+' shares the previous shape across levels',()=>{
  for(const seed of [1,41,79]){
    const rock=createStone(seed,profile);
    let previous,removed=0;
    for(let i=0;i<LEVELS;i++){
      const g=rock.level(i),pos=g.attributes.position,parent=g.attributes.parentPosition;
      g.addEventListener('dispose',()=>removed++);
      assert.equal(rock.level(i),g);
      assert.equal(g.index.count/3,8*4**i);
      assert.equal(pos.count,4*4**i+2);
      assert.ok(pos.array.every(Number.isFinite));
      assert.ok(g.attributes.normal.array.every(Number.isFinite));
      const edges=new Map();
      for(let j=0;j<g.index.count;j+=3)for(let k=0;k<3;k++){
        const a=g.index.array[j+k],b=g.index.array[j+(k+1)%3];
        const e=Math.min(a,b)*65536+Math.max(a,b);
        edges.set(e,(edges.get(e)||0)+1);
      }
      assert.ok([...edges.values()].every(n=>n===2));
      if(previous){
        const p=previous.attributes.position;
        assert.deepEqual(pos.array.slice(0,p.array.length),p.array);
        for(let j=0;j<previous.index.count;j+=3){
          const a=previous.index.array[j],b=previous.index.array[j+1],c=previous.index.array[j+2];
          const sub=g.index.array.subarray(j*4,j*4+12);
          assert.deepEqual([sub[0],sub[4],sub[8]],[a,b,c]);
          for(const [newId,start,end] of [[sub[1],a,b],[sub[5],b,c],[sub[2],c,a]])
            for(let d=0;d<3;d++)assert.ok(Math.abs(parent.array[newId*3+d]-.5*(p.array[start*3+d]+p.array[end*3+d]))<1e-6);
        }
      }
      previous=g;
    }
    const duplicate=createStone(seed,profile);
    assert.deepEqual(duplicate.level(5).attributes.position.array,previous.attributes.position.array);
    duplicate.dispose();rock.dispose();assert.equal(removed,LEVELS);
  }
});
test('scatter prefix, roots and sizes are repeatable',()=>{
  const all=layout(41,'coast',120);
  assert.equal(all.length,120);
  assert.deepEqual(layout(41,'coast',24),all.slice(0,24));
});
test('projected size selects a continuous, bounded level',()=>{
  assert.equal(detailFor(0),0);
  assert.equal(detailFor(9000),LEVELS);
  for(const [i,n] of PIXELS.entries()){
    assert.equal(detailFor(n),i);
    assert.ok(Math.abs(detailFor(n+.0001)-detailFor(n-.0001))<.001);
  }
});
