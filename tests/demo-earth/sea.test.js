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
