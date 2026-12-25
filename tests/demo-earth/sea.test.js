import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector2} from 'three';
import {direction} from '../../bench/demo-earth/navigation.js';
import {SEA_SIDE, createSea, seaLayer} from '../../bench/demo-earth/weather/sea.js';

test('the Flyby wave texture keeps its strength and its period in the weather array', () => {
  const source = readFileSync('bench/demo-flyby/assets/spectrum.rgba');
  const n = 193,
    out = seaLayer(source, n);
  const spread = (a) => {
    let sum = 0,
      square = 0;
    for (let i = 0; i < a.length; i += 4) {
      sum += a[i];
      square += a[i] ** 2;
    }
    const m = sum / (a.length / 4);
    return Math.sqrt(square / (a.length / 4) - m * m) / 255;
  };
  assert.ok(Math.abs(spread(out) - 0.162) < 0.002);
  const ramp = new Uint8Array(4 * SEA_SIDE * SEA_SIDE).fill(90);
  assert.ok(seaLayer(ramp, n).every((v) => v === 90));
  assert.throws(() => seaLayer(ramp.subarray(4), n));
});

test('waves stay fixed to the water while the aircraft moves and the frame shifts', () => {
  const frame = {centre: new Vector2(1000, -2000)},
    u = {},
    up = direction(10, -30),
    s = {up, km: 0.4, sky: {amount: 0.3}};
  const sea = createSea(u, frame, {vector: () => [6, 3], coverage: () => [0]});
  // The texture coordinate of one buoy, seen from two places at the same time.
  const at = (i, x, z) => {
    const b = u.seaBands.value[i],
      px = x - frame.centre.x,
      pz = z - frame.centre.y;
    return [b.x * px + b.y * pz + b.z, b.x * pz - b.y * px + b.w];
  };
  sea.update(s, 0);
  const before = [0, 1, 2, 3, 4].map((i) => at(i, 1500, -1200));
  frame.centre.set(1430, -1890);
  sea.update(s, 0);
  before.forEach(([a, b], i) => {
    const [c, d] = at(i, 1500, -1200);
    for (const x of [a - c, b - d]) assert.ok(Math.abs(x - Math.round(x)) < 1e-9, 'band ' + i);
  });
  assert.equal(u.seaCover.value, 0.3);
  assert.deepEqual(u.seaWind.value.toArray(), [6, 3]);
});

test('World sea builds up, calms, and returns to the archived surface wind', () => {
  const u = {}, frame = {centre: new Vector2()};
  const sea = createSea(u, frame, {vector: () => [6, 8], coverage: () => [0.2]});
  const s = {up: direction(43, 4), km: 0.035, sky: {presetWind: 1.5}};
  sea.update(s, 0);
  const calm = {...sea.heights};
  assert.ok(calm.combined > 0.6 && calm.combined < 0.8);
  assert.equal(calm.breakers, 0);
  s.sky.presetWind = 20;
  sea.update(s, 0);
  assert.deepEqual(sea.heights, calm);
  sea.update(s, 0.25);
  const rising = {...sea.heights};
  sea.update(s, 10);
  const storm = {...sea.heights};
  assert.ok(storm.combined > 11 && storm.combined < 12);
  assert.ok(storm.breakers > 0.99);
  assert.ok(rising.combined > calm.combined && rising.combined < storm.combined);
  assert.ok((rising.wind - calm.wind) / (storm.wind - calm.wind) >
    (rising.swell - calm.swell) / (storm.swell - calm.swell));
  assert.deepEqual(u.seaWind.value.toArray(), [6, 8]);
  assert.equal(u.seaState.value.y, storm.combined);
  s.sky.presetWind = 1.5;
  sea.update(s, 10);
  assert.ok(Math.abs(sea.heights.combined - calm.combined) < 0.001);
  s.sky.presetWind = null;
  sea.update(s, 10);
  assert.ok(Math.abs(sea.speed - 10) < 1e-8);
  assert.equal(u.seaCover.value, 0.2);
});

test('swell preserves power and phase across origin changes and annual playback pauses', () => {
  const u = {}, frame = {centre: new Vector2(435000, -72000)};
  const sea = createSea(u, frame, {vector: () => [6, 8], coverage: () => [0]});
  const s = {up: direction(43, 4), km: 0.1, sky: {presetWind: 20}};
  const sample = () => u.seaRoll.value.map(({x,y,z,w}) =>
    w * Math.sin(z + x * (435020 - frame.centre.x) + y * (-71900 - frame.centre.y)));
  for (const speed of [1.5, 12, 20]) {
    s.sky.presetWind = speed;
    sea.update(s, 10);
    const variance = u.seaRoll.value.reduce((sum, b) => sum + b.w ** 2 / 2, 0);
    assert.ok(Math.abs(4 * Math.sqrt(variance) - sea.heights.combined) < 1e-10);
    const before = sample();
    frame.centre.add(new Vector2(480, 390));
    sea.update(s, 0);
    sample().forEach((value, i) => assert.ok(Math.abs(value - before[i]) < 1e-9));
    sea.update(s, 0.1);
    assert.notDeepEqual(sample(), before);
  }
  s.year = {windEast: 3, windNorth: -4, seconds: 17, cover: [0.5]};
  sea.update(s, 0);
  assert.equal(sea.speed, 5);
  const paused = sample();
  sea.update(s, 1);
  assert.deepEqual(sample(), paused);
  s.year.seconds += 1;
  sea.update(s, 0);
  assert.notDeepEqual(sample(), paused);
  delete s.year;
  sea.update(s, 0);
  assert.equal(sea.speed, 20);
});
