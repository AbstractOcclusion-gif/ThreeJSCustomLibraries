import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionGroundTint,groupSectionWater} from '../../src/worldkit/three/section-look.js';
test('textured soil keeps its albedo instead of multiplying by dark palette',()=>{
 const dark=[.08,.04,.02],t=sectionGroundTint(dark,true);
 assert(t.every(v=>v>=.65&&v<=1));assert(t[0]>t[1]&&t[1]>t[2]);
 assert.deepEqual(sectionGroundTint([1,1,1],true),[1,1,1]);
 assert(sectionGroundTint(dark,false)[0]>dark[0]);
});
test('independent optics for small scenes, shared budget for large scenes',()=>{
 const a={},b={},c={},d={};assert.deepEqual(groupSectionWater([a,b],'per-basin'),[[a],[b]]);
 assert.deepEqual(groupSectionWater([a,b,c,d],'per-basin'),[[a,b,c,d]]);
 assert.deepEqual(groupSectionWater([a,b],'shared'),[[a,b]]);
 assert.deepEqual(groupSectionWater([],'per-basin'),[]);
});
