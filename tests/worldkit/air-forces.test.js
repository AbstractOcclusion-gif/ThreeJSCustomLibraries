import test from 'node:test';
import assert from 'node:assert/strict';
import {airDragForce,WORLD_AIR} from '../../src/worldkit/air-forces.js';
test('air force follows relative velocity, area, exposure and capped acceleration',()=>{
 const wind={x:4,z:0},body={wind,velocity:[0,0,0],mass:2,area:.5};
 const f=airDragForce(body);assert(f[0]>0);assert.equal(f[1],0);assert.equal(f[2],0);
 assert.deepEqual(airDragForce({...body,velocity:[4,0,0]}),[0,0,0]);
 assert(airDragForce({...body,velocity:[8,2,0]})[0]<0);
 assert(airDragForce({...body,velocity:[0,2,0]})[1]<0);
 assert.equal(airDragForce({...body,exposure:0})[0],0);
 assert.equal(airDragForce({...body,area:1})[0],2*f[0]);
 assert(Math.hypot(...airDragForce({...body,wind:{x:200,z:200}}))<=body.mass*WORLD_AIR.maxAcceleration+1e-9);
 assert.throws(()=>airDragForce({...body,mass:0}));
});
