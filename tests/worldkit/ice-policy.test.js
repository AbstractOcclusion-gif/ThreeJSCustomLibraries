import test from 'node:test';
import assert from 'node:assert/strict';
import {SECTION_ICE,impactEnergy,createIceBodyBridge,validateBasinIce} from '../../src/worldkit/ice-policy.js';
test('impact energy and frozen settings',()=>{assert.equal(impactEnergy(8,4),64);assert(impactEnergy(8,2)<SECTION_ICE.breakEnergy);assert(impactEnergy(8,4)>SECTION_ICE.breakEnergy);assert.throws(()=>validateBasinIce({frozen:true,breakEnergy:0}));assert.throws(()=>impactEnergy(-1,4));});
test('ice support bridge attaches and removes exactly its own bodies',()=>{
 const a={},b={},s=createIceBodyBridge(),one=new Set(),two=new Set(),world=set=>({addBody:v=>set.add(v),removeBody:v=>set.delete(v)});
 s.addBody(a);s.addBody(b);s.attach(world(one));assert.equal(one.size,2);s.removeBody(a);assert(!one.has(a));s.attach(world(two));assert.equal(one.size,0);assert(two.has(b));s.clear();assert.equal(two.size,0);assert.equal(s.size,0);
});
