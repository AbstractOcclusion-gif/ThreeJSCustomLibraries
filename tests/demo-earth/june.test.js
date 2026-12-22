import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {direction} from '../../bench/demo-earth/navigation.js';
import {cube} from '../../bench/demo-earth/terrain/projection.js';
import {bracket, coriolis, faceUV, inertial, lookup, oceanAt} from '../../bench/demo-earth/weather/june.js';

const read = (name) =>
  gunzipSync(readFileSync(new URL('../../bench/demo-earth/maps/' + name + '.gz', import.meta.url)));
const bytes = read('june');
const shorts = (name) => {
  const b = read(name);
  return new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2);
};
const gulf = shorts('lion'),
  ocean = shorts('current');
const close = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
test('Weather uses the same face orientation as both terrain engines', () => {
  for (let f = 0; f < 6; f++) {
    const p = cube(new Vector3(), f, -0.35, 0.76).normalize();
    const [id, u, v] = faceUV(p);
    assert.equal(id, f);
    close(u, -0.35);
    close(v, 0.76);
  }
  assert.equal(bytes.length, 73 * 193 * 193 * 4);
});
test('Every weather face edge agrees across all six times and pressure bands', () => {
  for (const [size, base, dx, dy] of [
    [193, 0, 0, 0],
    [96, 36, 0, 0],
    [96, 36, 96, 0],
    [96, 36, 0, 96],
  ]) {
    const n = size - 1;
    const seen = new Map();
    for (let f = 0; f < 6; f++)
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
          if (i * j * (n - i) * (n - j) !== 0) continue;
          const key = cube(new Vector3(), f, (2 * i) / n - 1, (2 * j) / n - 1)
            .multiplyScalar(n)
            .round()
            .toArray()
            .join(',');
          const idx = 4 * ((base + f) * 193 * 193 + 193 * (j + dy) + i + dx);
          if (!seen.has(key)) {
            seen.set(key, idx);
            continue;
          }
          for (let h = 0; h < 6; h++) {
            const step = h * 6 * 193 * 193 * 4;
            assert.equal(bytes.readUInt32LE(idx + step), bytes.readUInt32LE(seen.get(key) + step), key + ' slot ' + h);
          }
        }
    assert.equal(seen.size, 12 * (size - 2) + 8);
  }
});
test('Replay brackets the extra 09 UTC frame and next midnight', () => {
  assert.deepEqual(bracket(7.5), [1, 2, 0.5]);
  assert.deepEqual(bracket(10), [2, 3, 1 / 3]);
  assert.deepEqual(bracket(24), [4, 5, 1]);
  assert.deepEqual(bracket(0), [0, 1, 0]);
  const p = direction(58, -24.5);
  close(900 + lookup(bytes, p, 2, 3, 0) / 1.5, 975, 4);
  for (const l of [1, 2]) for (const k of [0, 1, 2, 3]) assert.ok(Math.abs(lookup(bytes, p, 2, l, k) - 128) < 115);
});
test('Coriolis turns eastward flow to the right in the north, left in the south', () => {
  const t = (Math.PI * 0.5) / coriolis(0.5);
  close(inertial([2, 0], 0.5, t)[1], -2);
  close(inertial([2, 0], -0.5, t)[1], 2);
  close(inertial([2, 1], 0, t)[1], 1);
  close(Math.hypot(...inertial([3, 4], 0.9, 3600)), 5);
});
test('Water currents in m/s preserve land mask, gulf time and date line', () => {
  const at = (h) => oceanAt(gulf, ocean, 3.2, 42.52, h);
  close(at(9)[0], -0.032);
  close(at(9)[1], -0.268);
  close(at(10.5)[1], (at(9)[1] + at(12)[1]) / 2);
  assert.ok(at(24).every(Number.isFinite));
  assert.equal(oceanAt(gulf, ocean, 2, 43, 9), null);
  assert.deepEqual(oceanAt(gulf, ocean, 180, 4, 0), oceanAt(gulf, ocean, -180, 4, 18));
  assert.ok(oceanAt(gulf, ocean, -24.5, 58, 9).every(Number.isFinite));
});
