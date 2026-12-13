import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrackJournal} from '../../src/worldkit/track-journal.js';
import {createTrackMask} from '../../src/core/track-mask.js';
test('bounded track journal supports independent readers and clear epochs',()=>{
 const j=createTrackJournal(2);j.append({x:0,z:-1});j.append({x:0,z:1});j.append({x:2,z:0});
 assert.equal(j.size,2);assert.equal(j.read(0).missed,true);assert.deepEqual(j.read(1).marks.map(m=>m.sequence),[2,3]);assert.equal(j.read(3).marks.length,0);
 j.clear();assert.equal(j.read(3).epoch,1);assert.equal(j.read(3).marks.length,0);j.append({x:5,z:0});assert.equal(j.read(3).marks[0].sequence,4);
});
test('existing mask keeps footprints local in Z and clips to their own material',()=>{
 const mask=createTrackMask({origin:[-2,-2],size:[4,4],resolution:128});
 const p={x:0,z:-1};mask.stamp(p,p,.4,1,(x,z)=>x<=0);
 assert(mask.sample(-.1,-1)>.9);assert.equal(mask.sample(.1,-1),0);assert.equal(mask.sample(-.1,1),0);
 mask.stamp({x:-.5,z:1},{x:-.5,z:1},.3,1);assert(mask.sample(-.5,1)>.9);
 mask.clear();assert.equal(mask.sample(-.1,-1),0);mask.dispose();
});
