import {DAWN, dawnFlight, dawnFloor} from '../../bench/demo-earth/flight/dawn.js';
import {nav} from '../../bench/demo-earth/navigation.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector2, Vector3, Vector4} from 'three';
import {shaftBaseKm, setShaftLayer} from '../../bench/demo-earth/weather/shaft-layer.js';
import {AIR_TWEAKS} from '../../bench/demo-earth/weather/sun-columns.js';
import {createHeightFog} from '../../bench/demo-earth/weather/height-fog.js';

test('Shaft haze follows the basin in metres with a bounded extension towards cloud base', () => {
  const dry = shaftBaseKm(.49, 1000, 2, 0), wet = shaftBaseKm(.49, 1000, 2, 1);
  assert.ok(dry > 1.49 && wet > dry && wet < 2);
  assert.equal(shaftBaseKm(.49, 1000, 1, 1), 1.49);
  assert.equal(shaftBaseKm(.49, NaN, 20, 1), .49 + .65);
  assert.equal(shaftBaseKm(.49, -440, .2, 1), .49);
  assert.equal(shaftBaseKm(.49, 8000, 1, 1), 3.49);
});

test('Altitude, dry air, clear sky and the Lab reference have independent effects', () => {
  const u = {terrainAir: {}, airMedium: {value: new Vector4()}, skyRain: {value: 0}, cloudLift: {value: .9}};
  function sample(s = {}, sky = {}, enabled = true) {
    setShaftLayer(u, {...AIR_TWEAKS, terrainAir: enabled}, {km: 1, ...s}, 320, {localLow: .4, ...sky});
    const {x,y,z,w} = u.airMedium.value;
    assert.deepEqual([x,z,w], [.049,.9,.51]);
    return [u.terrainAir.value, y];
  }
  const wet = sample({}, {dewSpreadC: 0});
  assert.equal(wet[0], 1);
  assert.ok(wet[1] > sample({}, {dewSpreadC: 8})[1]);
  assert.equal(sample({km: 7})[0], .5);
  for (const s of [{km: 9}, {km: 360}, {marine57: {}}, {flybyPass: true}])
    assert.deepEqual(sample(s), [0, .49]);
  assert.deepEqual(sample({}, {amount: 0}), [0, .49]);
  assert.deepEqual(sample({}, {}, false), [0, .49]);
  assert.deepEqual(sample({year:{cover:[.4]}}, {dewSpreadC: 0}), sample());
  u.skyRain.value = 1;
  assert.deepEqual(sample({}, {dewSpreadC: 8}), wet);
});

test('The fog and shafts share nine heights, reject an isolated pit and reset on travel', (t) => {
  let metres = 700, reads = 0;
  const frame = {east: new Vector3(), south: new Vector3(), centre: new Vector2(), wind: new Vector2()};
  const fog = createHeightFog({}, frame, () => reads++ % 9 ? metres : -50);
  t.after(() => fog.dispose());
  const s = {up:new Vector3(1,0,0)};
  assert.equal(fog.sampleFloor(s, .01), true);
  assert.equal(fog.floor, 700);
  metres = 1000;
  assert.equal(fog.sampleFloor(s, .1), false);
  assert.ok(fog.floor > 700 && fog.floor < 710);
  s.up.set(0,1,0);
  assert.equal(fog.sampleFloor(s, .01), true);
  assert.equal(fog.floor, 1000);
  assert.equal(reads, 27);
});

test('Dawn route turns back, crosses the reference cloud base and seeks without drift', () => {
  const s = nav(), other = nav();
  dawnFlight(s, 0);
  const start = s.north.clone();
  assert.ok(Math.abs(s.km - .141617088) < 1e-8);
  dawnFlight(s, 25);
  assert.ok(start.dot(s.north) < -.999);
  dawnFlight(s, 51);
  assert.ok(s.km > 1.6 && start.dot(s.north) > .999);
  for (let t = 0; t <= DAWN.seconds; t++) dawnFlight(other, t);
  dawnFlight(s, DAWN.seconds);
  assert.deepEqual(s.up, other.up);
  assert.ok(s.km > 2 && !s.dawnCamera && Math.abs(s.roll) < 1e-6);
});

test('Only the active dawn camera can use Ground Year clearance', () => {
  const s = nav(), terrain = {ground: () => 175};
  dawnFlight(s, 0);
  assert.equal(dawnFloor(s, terrain), null);
  s.guided = true;
  assert.equal(dawnFloor(s, terrain), .2);
  s.plane = {};
  assert.equal(dawnFloor(s, terrain), null);
  s.plane = null;
  dawnFlight(s, DAWN.seconds);
  assert.equal(dawnFloor(s, terrain), null);
});
