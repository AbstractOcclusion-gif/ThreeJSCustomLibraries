import test from 'node:test';
import assert from 'node:assert/strict';
import {createSurfaceContactTracker} from '../../src/worldkit/contact-tracker.js';
test('rolling contact spacing, idle protection, landing and reset',()=>{
 const marks=[],t=createSurfaceContactTracker(p=>{marks.push(p);return true;});
 const c={x:0,y:0,z:0,radius:.28,dt:1/120,impactSpeed:0};
 assert(t.update(c));for(let i=0;i<120;i++)assert.equal(t.update(c),false);assert.equal(marks.length,1);
 assert.equal(t.update({...c,x:.1}),false);assert(t.update({...c,x:.25}));
 assert(t.update({...c,x:.25,impactSpeed:4}));assert.equal(marks.at(-1).impact,true);
 assert.equal(t.update({...c,x:.25,impactSpeed:4}),false);t.update(null,.5);
 assert(t.update({...c,x:.25,impactSpeed:4}));t.update(null,0,true);assert(t.update(c));
});
