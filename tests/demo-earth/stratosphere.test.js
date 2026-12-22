import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {bakeNormals, terrainHeights} from '../../bench/demo-earth/terrain/normal.js';
import {alongClouds, cloudRun, DURATION, positionView, vistas} from '../../bench/demo-earth/flight/atlantic.js';
import {nav, cameraFrame, RADIUS} from '../../bench/demo-earth/navigation.js';

const close = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
test('Packed relief preserves source channels, wraps in longitude and points downhill', () => {
  const w = 4096,
    h = 4;
  const bytes = new Uint8Array(4 * w * h);
  for (let i = 0; i < bytes.length; i += 4) {
    bytes[i] = 55;
    bytes[i + 1] = 172;
  }
  const from = bytes.slice();
  for (let j = 0; j < h; j++) bytes[4 * (w * j + w - 1)] = 225;
  for (let i = 0; i < w; i++) bytes[4 * (w * 3 + i)] = 200;
  from.set(bytes);
  bakeNormals(bytes, w, h);
  assert.ok(bytes[2] > 128);
  assert.equal(bytes[3], 128);
  assert.equal(bytes[4 * (w - 2) + 2] < 128, true);
  assert.equal(bytes[4 * (2 * w + 2) + 3] > 128, true);
  assert.equal(bytes[4 * 2 + 2], 128);
  for (let i = 0; i < bytes.length; i += 4) {
    assert.equal(bytes[i], from[i]);
    assert.equal(bytes[i + 1], from[i + 1]);
  }
});
test('4K normal texture supplies the original 2K worker grid, including final row and column', () => {
  const w = 4096,
    h = 2048;
  const data = new Uint8Array(w * h * 4);
  data[0] = 4;
  data[4] = 16;
  data[4 * w] = 32;
  data[4 * w + 4] = 64;
  data[data.length - 4] = 128;
  let out = terrainHeights({width: w, height: h, data});
  assert.equal(out[0], 29);
  assert.equal(out.at(-1), 32);
  assert.equal(out.length, 2048 * 1024);
  out = terrainHeights({width: w / 2, height: h / 2, data});
  assert.equal(out[1], 16);
});
test('Banked camera preserves view direction, orthogonality and the navigation basis', () => {
  const s = nav();
  positionView(s, vistas.bank8);
  const east = s.east.clone(),
    north = s.north.clone();
  const f = cameraFrame(s, 1.6);
  close(f.top.dot(f.forward), 0);
  close(f.right.dot(f.top), 0);
  close(new Vector3().crossVectors(f.right, f.top).dot(f.forward), -1);
  close(s.east.distanceTo(east), 0);
  close(s.north.distanceTo(north), 0);
  close(f.right.angleTo(east), (14 * Math.PI) / 180);
});
test('Azores pass remains above sea level, dips into the low layer, and ends 42 km away', () => {
  const s = nav();
  alongClouds(s, 0);
  const start = s.up.clone();
  close(s.km, 20);
  alongClouds(s, DURATION * 0.62);
  close(s.km, 2.26);
  alongClouds(s, DURATION);
  close(start.angleTo(s.up) * RADIUS, 42, 1e-6);
  close(s.km, 20);
  close(s.roll, 0);
});
test('Cloud run freezes at pause and can be taken over or completed', () => {
  const s = nav(),
    run = cloudRun(s);
  run.start();
  run.advance(7);
  run.toggle();
  const pose = s.up.clone();
  run.advance(6);
  close(s.up.distanceTo(pose), 0);
  run.toggle();
  run.advance(DURATION - 7);
  assert.equal(s.guided, false);
  run.start();
  run.stop();
  assert.equal(run.active, false);
});
