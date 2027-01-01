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

import {readFileSync} from 'node:fs';
import {Matrix4,Vector3,Color} from 'three';
import {settle} from './settle.js';
import {collider,piles,bodies} from './piles.js';
import {applyPose} from './drop.js';
import {createRockBatch,readGroup,saveGroup} from './formation.js';

const sample=JSON.parse(readFileSync(new URL('./Basalt-041.json',import.meta.url)));
test('separated starts, sleep and pose round trip',()=>{
  const {seed,profile,clusters,wetness,rocks}=sample;
  const stone=createStone(seed,profile),hull=collider(stone);
  const list=piles(layout(seed,profile,rocks.length),rocks.length,clusters,seed,hull);
  for(const [i,s] of list.entries()){
    assert.ok(s.y>s.radius);
    for(const o of list.slice(0,i))assert.ok(Math.hypot(s.x-o.x,s.y-o.y,s.z-o.z)>s.radius+o.radius);
  }
  const {sleeping,frames}=settle({hull,items:bodies(list)});
  assert.equal(sleeping,list.length);
  applyPose(list,frames.at(-1));
  assert.ok(list.every(s=>s.y>0&&s.y<s.radius+1));
  const recipe=saveGroup(sample,wetness,list);
  const parsed=readGroup(JSON.parse(JSON.stringify(recipe)));
  assert.deepEqual(saveGroup(sample,wetness,parsed),recipe);
  assert.ok(parsed.some((s,i)=>s.y>list[i].radius));
  stone.dispose();
});
test('all 900 instances preserve local pose and appearance in transformed copies',()=>{
  const copies=Array.from({length:25},(_,i)=>({x:i*4,y:i*.2,z:-i,yaw:i*.33,scale:.6+i/30}));
  const {mesh,dispose}=createRockBatch(sample,copies,1);
  assert.equal(mesh.count,900);
  assert.equal(mesh.count*mesh.geometry.index.count/3,28800);
  assert.ok(mesh.boundingSphere.radius>0);
  const sites=readGroup(sample);
  const matrix=new Matrix4(),colour=new Color();
  for(const [i,copy] of copies.entries()){
    const root=new Matrix4().makeRotationY(copy.yaw).scale(new Vector3().setScalar(copy.scale)).setPosition(copy.x,copy.y,copy.z);
    for(const [j,s] of sites.entries()){
      const id=i*sites.length+j;
      const expected=new Matrix4().compose(new Vector3(s.x,s.y,s.z),s.quaternion,s.scale).premultiply(root);
      mesh.getMatrixAt(id,matrix);mesh.getColorAt(id,colour);
      assert.deepEqual(matrix.elements,expected.elements.map(Math.fround));
      assert.equal(colour.r,Math.fround(s.tint));
      assert.equal(mesh.geometry.attributes.stage.getY(id),Math.fround(s.phase));
    }
  }
  let released=0;
  for(const resource of [mesh,mesh.geometry,mesh.material,mesh.customDepthMaterial])resource.addEventListener('dispose',()=>released++);
  dispose();assert.equal(released,4);
});
test('reject invalid files before allocating scene resources',()=>{
  for(const change of [{profile:'other'},{rocks:[]},{version:2},{wetness:2},{rocks:[[0]]},
    {rocks:[sample.rocks[0].map((n,i)=>i===8?0:n)]},{rocks:Array(121).fill(sample.rocks[0])}]){
    assert.throws(()=>readGroup({...sample,...change}));
  }
  assert.throws(()=>createRockBatch(sample,[{scale:0}]));
});
