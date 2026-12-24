import test from 'node:test';
import assert from 'node:assert/strict';
import {bracket, HOURS, lookup, tracedCover} from '../../bench/demo-earth/weather/june.js';
import {direction, eastAt, northAt, RADIUS} from '../../bench/demo-earth/navigation.js';
import {flybyFrame} from '../../bench/demo-earth/weather/flyby-field.js';

const field = Uint8Array.from({length: 36*193*193*4}, (_, i) => (i*31 + Math.floor(i/127)) % 256);
test('low deck traces both times through seams, poles and unequal time slots', () => {
  for (const [lat, lon] of [[43,5.25],[0,45],[0,180],[-45,-90],[35.264,45],[90,0],[-90,72]]) {
    const p = direction(lat, lon), wind = [-13, 9];
    const e = eastAt(p).multiplyScalar(Math.min(1, Math.hypot(p.x,p.y)/.00001));
    const n = northAt(p).multiplyScalar(Math.min(1, Math.hypot(p.x,p.y)/.00001));
    for (const h of [...HOURS, 3, 7.5, 10.1, 15, 20.25]) {
      const slots = bracket(h), [a,b,t] = slots;
      function at(slot) {
        const d = (HOURS[slot]-h)*3.6/RADIUS;
        const q = p.clone().addScaledVector(e,d*wind[0]).addScaledVector(n,d*wind[1]).normalize();
        return lookup(field,q,slot,0,0)/255;
      }
      const expected = (1-t)*at(a)+t*at(b);
      assert.ok(Math.abs(tracedCover(field,p,slots,wind)-expected)<1e-10);
      assert.equal(tracedCover(field,p,slots,[0,0]),
        (1-t)*(lookup(field,p,a,0,0)/255)+t*(lookup(field,p,b,0,0)/255));
    }
  }
});
test('opposite loops rejoin the same regional wind and cloud origin', () => {
  const end = sign => {
    const f = flybyFrame();
    for(let i=0;i<=600;i++){
      const d = sign * .65 * Math.sin(Math.PI * i/600);
      f.move(direction(43+d,5.25), i, [-6+d,2-d], 1, true);
    }
    return [...f.centre,...f.wind,...f.east,...f.south];
  };
  assert.deepEqual(end(-1),end(1));
});

import {marinePose} from '../../bench/demo-earth/flight/mediterranean.js';
import {cloudRun, positionView} from '../../bench/demo-earth/flight/atlantic.js';
import {Vector3} from 'three';

test('cloud route closes at the original orbital pose, with a guarded sea leg', () => {
  const state = {up:new Vector3(),east:new Vector3(),north:new Vector3()};
  const run = cloudRun(state);
  run.start((s,t)=>positionView(s,marinePose(t)),72);
  const orbit = state.up.clone(), axis = state.east.clone();
  for(let i=1;i<=7200;i++){
    const [lat,lon,height,tilt,bearing] = marinePose(i/100);
    assert.ok([lat,lon,height,tilt,bearing].every(Number.isFinite));
    assert.ok(height >= .45-1e-10 && height <= 400+1e-10);
    assert.ok(direction(lat,lon).dot(orbit) > .999997);
  }
  run.advance(46);
  assert.ok(Math.abs(state.km-.45) < 1e-8);
  run.toggle();
  run.advance(20);
  assert.equal(run.paused,true);
  assert.ok(Math.abs(state.km-.45) < 1e-8);
  run.toggle();
  run.advance(26);
  assert.equal(run.active,false);
  assert.ok(state.up.distanceTo(orbit)<1e-9 && state.east.distanceTo(axis)<1e-9);
  assert.ok(Math.abs(state.km-400)<1e-9);
});

test('each deck uses its own coverage channel at the recorded endpoints', () => {
  const p = direction(-19,179.6);
  for (const h of HOURS) for (let k=0;k<3;k++) {
    assert.equal(tracedCover(field,p,bracket(h),[17,3],k),
      lookup(field,p,HOURS.indexOf(h),0,k)/255);
  }
});
