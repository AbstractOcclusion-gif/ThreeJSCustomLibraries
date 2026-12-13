import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldDocument,createWorldRuntime,readWorldDocument,writeWorldDocument} from '../../src/worldkit/index.js';
test('optional environment roundtrip, priority and medium compatibility',()=>{
 const d=createWorldDocument();d.environment={surface:'earth',windSpeed:4,windHeading:90};d.surfaceZones=[{id:'mud-zone',kind:'surface',material:'mud',x:[-10,-7]},{id:'ice-zone',kind:'surface',material:'ice',x:[-9,-8]}];
 const json=writeWorldDocument(d),w=createWorldRuntime(readWorldDocument(json));
 assert.equal(w.surfaceAt(-9.5).material,'mud');assert.equal(w.surfaceAt(-8.5).material,'ice');assert.equal(w.surfaceAt(0).material,'earth');assert.equal(w.surfaceAt(0,99),null);
 assert(w.surfaceAt(-8.5).friction<w.surfaceAt(-9.5).friction);assert.equal(w.surfaceAt(-8.5).diggable,false);
 const air=w.queryEnvironment(0,4,0);assert.equal(air.medium,'air');assert(Math.abs(air.wind.z-4)<1e-9);assert.deepEqual(air.gravity,[0,-9.81,0]);
 const water=w.queryEnvironment(-5,1,0);assert.equal(water.medium,'water');assert.equal(water.wind,null);assert.deepEqual(water.current,[0,0,0]);assert.deepEqual(w.sample(-5,1,0),{medium:'water',id:'pond',depth:water.depth,flow:0});
 assert(Math.abs(Math.hypot(...w.surfaceAt(-8.5).normal)-1)<1e-6);
 for(let i=0;i<60;i++)w.step(1/120);assert.equal(writeWorldDocument(d),json);
});
test('old documents keep existing medium shape and environment defaults',()=>{
 const w=createWorldRuntime(createWorldDocument());assert.equal(w.surfaceAt(0).material,'earth');assert.equal(w.wind.speed,0);assert.deepEqual(w.sample(0,4),{medium:'air'});
});
test('environment validation rejects bad material, bounds, duplicate ids and wind',()=>{
 const d=createWorldDocument();d.surfaceZones=[{id:'pond',kind:'surface',material:'ice',x:[-1,1]}];assert.throws(()=>writeWorldDocument(d));
 d.surfaceZones[0].id='test';d.surfaceZones[0].x=[-13,1];assert.throws(()=>writeWorldDocument(d));
 d.surfaceZones[0].x=[-1,1];d.surfaceZones[0].material='invalid';assert.throws(()=>writeWorldDocument(d));
 d.surfaceZones=[];d.environment={windSpeed:-1};assert.throws(()=>writeWorldDocument(d));
});
