import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3, Vector4} from 'three';
import {orbitalMotion} from '../../bench/demo-earth/weather/june.js';

function trace(seconds, altitude = 12100, marine = false) {
  const o = new Vector4();
  const t = orbitalMotion(new Vector3(), o, seconds, altitude, marine);
  return {o, t};
}

test('Globe detail uses seconds from the weather archive and two bounded wind traces', () => {
  const {o,t} = trace(9.5 * 3600);
  assert.deepEqual(t.toArray(), [1800, -1800, .5]);
  assert.equal(o.x, 0);
  assert.equal(o.y, 0);
  assert.ok(o.z !== 0);
  assert.deepEqual(trace(0), trace(86400));
  assert.deepEqual(trace(9.5*3600), trace(9.5*3600, 400));
});

test('Hourly trace replacement preserves the surviving field including at midnight', () => {
  for (let h=1;h<=24;h++) {
    const left=trace(h*3600-.001), right=trace(h*3600);
    assert.deepEqual(left.o.toArray().slice(2), right.o.toArray().slice(0,2));
    assert.ok(Math.abs(left.t.y-right.t.x)<.00101);
    assert.ok(left.t.z>.99999999);
    assert.equal(right.t.z,0);
  }
});

test('One Sky and the near volume get no second wind displacement', () => {
  for (const [km, marine] of [[400,true],[205,false],[12,false],[0,false]]) {
    const {o,t} = trace(42000,km,marine);
    assert.equal(o.lengthSq()+t.lengthSq(),0);
  }
  assert.equal(trace(1800,302.5).t.x,900);
});

test('Archive motion enters above 205 km and saturates at 400 km, independent of site distance', () => {
  for (const km of [204.999,205,205.001,399.999,400,400.001]) {
    const {o,t}=trace(34200,km);
    const x=Math.max(0,Math.min(1,(km-205)/195));
    const weight=x*x*(3-2*x);
    if(km<=205) assert.equal(o.lengthSq()+t.lengthSq(),0);
    else assert.deepEqual(t.toArray(),[1800*weight,-1800*weight,.5]);
    assert.equal(trace(34200,km,true).t.lengthSq(),0);
  }
});
