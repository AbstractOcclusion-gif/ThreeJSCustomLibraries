import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ORBIT, direction, eastAt, northAt, nav} from '../../bench/demo-earth/navigation.js';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {crossing, globePoint} from '../../bench/demo-earth/france/travel.js';
import {ZONES} from '../../bench/demo-earth/france/zones.js';

const pose = (lat, lon, km, tilt = 0) => {
  const up = direction(lat, lon);
  return {up, east: eastAt(up), north: northAt(up), km, tilt, roll: 0};
};

test('every zone is a valid launch', () => {
  const names = new Set();
  for (const z of Object.values(ZONES).flat()) {
    assert.ok(Math.abs(z.lat) < 84 && Math.abs(z.lon) <= 180, z.name);
    assert.ok(z.heading >= 0 && z.heading < 360 && z.agl >= 150 && z.agl <= 3500, z.name);
    assert.ok(z.hour >= 0 && z.hour < 24, z.name);
    names.add(z.name);
  }
  assert.equal(names.size, Object.values(ZONES).flat().length);
});

test('a tap finds the ground under it and misses beside the planet', () => {
  const s = Object.assign(nav(), pose(-20, 170, 9000));
  const [lat, lon] = globePoint(s, 0.5, 0.5, 1.6);
  assert.ok(Math.hypot(lat + 20, lon - 170) < 1e-6);
  const right = globePoint(s, 0.6, 0.5, 1.6),
    top = globePoint(s, 0.5, 0.4, 1.6);
  assert.ok(right[1] > 170 || right[1] < -170);
  assert.ok(top[0] > -20);
  assert.equal(globePoint(s, 0.001, 0.001, 1.6), null);
});

test('a crossing starts at the camera, stays outside the planet and ends above the target', () => {
  for (const [from, to] of [
    [pose(43.5, 2.5, 0.8, 1.4), pose(-20, -80, 2, 1.5)],
    [pose(43.5, 2.5, 0.8, 1.4), pose(43.6, 1.4, 1, 1.5)],
    [pose(10, 20, 30000), pose(-10, -160, 1, 1.5)],
  ]) {
    const s = nav(),
      trip = crossing(from, to);
    trip.pose(s, 0);
    assert.ok(s.up.distanceTo(from.up) < 1e-6 && Math.abs(s.km - from.km) < 1e-6 * from.km);
    assert.ok(Math.abs(s.tilt - from.tilt) < 1e-9);
    for (let t = 0; t < trip.seconds; t += 0.05) {
      trip.pose(s, t);
      assert.ok(s.km > 0.5 && Math.abs(s.up.length() - 1) < 1e-6 && Math.abs(s.up.dot(s.north)) < 1e-6);
    }
    assert.ok(trip.pose(s, trip.seconds));
    assert.ok(s.up.distanceTo(to.up) < 1e-6 && s.north.distanceTo(to.north) < 1e-6);
    assert.ok(s.km <= ORBIT + 1 && s.tilt < 1e-9);
  }
});

test('fast travel waits above the ground until its height is known', () => {
  let ready = false;
  const stream = {
    pages: new Map(),
    update() {},
    sample: () => (ready ? {h: 300, z: 14, p: {origins: {dem: 'test'}}} : null),
  };
  const f = new Journey({lat: 45, lon: 6, heading: 90, agl: 700}, stream);
  Object.assign(f, {orbit: 1, apex: 2000});
  const stick = {x: 0, y: 0, throttle: 0};
  for (let i = 0; i < 100; i++) f.advance(0.1, stick);
  assert.ok(f.orbit > 0 && !f.started);
  ready = true;
  for (let i = 0; i < 20; i++) f.advance(0.1, stick);
  assert.equal(f.orbit, 0);
  assert.equal(f.sim.pos.y, 1000);
});
