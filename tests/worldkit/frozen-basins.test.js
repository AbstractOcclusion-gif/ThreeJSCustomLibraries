import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {World,Material} from 'cannon-es';
import {createWorldDocument,createWorldRuntime,writeWorldDocument} from '../../src/worldkit/index.js';
import {createFrozenBasins} from '../../bench/world-creator/frozen-basins.js';
test('actual frozen basin slab and collision layer open a breach without changing water',()=>{
 const d=createWorldDocument();d.terrain=[[-12,-1],[12,-1]];d.objects=[];d.water=[{id:'pond',kind:'basin',x:[-3,3],level:1,ice:{frozen:true,breakEnergy:40}}];d.links=[];d.boundaries=[];
 const before=writeWorldDocument(d),runtime=createWorldRuntime(d),volume=runtime.water.volume;
 const scene=new THREE.Scene(),world=new World(),ice=createFrozenBasins({scene,runtime,doc:d});
 try{
  ice.attach(world,new Material());assert(world.bodies.length>0);const intact=world.bodies[0];assert(ice.owns(intact));assert.equal(ice.impact(intact,{x:0,z:0,mass:8,speed:2}),false);
  assert(ice.impact(intact,{x:0,z:0,mass:8,speed:4}));assert.equal(ice.reading,'Ice breaches 1');assert.equal(ice.breakAt(0,0),false);
  assert(world.bodies.every(b=>!(Math.abs(b.position.x)<b.shapes[0].halfExtents.x&&Math.abs(b.position.z)<b.shapes[0].halfExtents.z)),'center is unsupported');
  assert.equal(runtime.water.volume,volume);assert.equal(runtime.water.balance,0);assert.equal(writeWorldDocument(d),before);
  ice.detach();assert.equal(world.bodies.length,0);ice.attach(world,new Material());assert(world.bodies.length>0);
 }finally{ice.dispose();}
 assert.equal(world.bodies.length,0);assert.equal(scene.children.length,0);
});
test('frozen basin schema rejects sea ice and excessive grids',()=>{
 const d=createWorldDocument();d.water.find(w=>w.kind==='sea').ice={frozen:true,breakEnergy:40};assert.throws(()=>writeWorldDocument(d));
});

test('kinematic host shares ice height and fracture without attaching Cannon world',()=>{
 const d=createWorldDocument();d.terrain=[[-12,-1],[12,-1]];d.objects=[];d.water=[{id:'pond',kind:'basin',x:[-3,3],level:1,ice:{frozen:true,breakEnergy:40}}];d.links=[];d.boundaries=[];
 const runtime=createWorldRuntime(d),before=writeWorldDocument(d),volume=runtime.water.volume,scene=new THREE.Scene(),ice=createFrozenBasins({scene,runtime,doc:d});
 try{assert(ice.heightAt(0,0)>1);assert.equal(ice.heightAt(5,0),null);assert.equal(ice.impactAt(0,0,{mass:8,speed:2}),false);assert(ice.impactAt(0,0,{mass:8,speed:4}));assert.equal(ice.heightAt(0,0),null);assert(ice.heightAt(2,0)>1);assert.equal(runtime.water.volume,volume);assert.equal(writeWorldDocument(d),before);}finally{ice.dispose();}
 assert.equal(scene.children.length,0);
});
