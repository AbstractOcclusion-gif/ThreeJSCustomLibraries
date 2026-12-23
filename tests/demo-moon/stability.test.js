import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Vector3} from 'three';
import {cameraFrame} from '../../bench/demo-earth/navigation.js';
import {MOON, PLACES} from '../../bench/demo-moon/body.js';
import {createFlight} from '../../bench/demo-moon/flight.js';
import {createFades} from '../../bench/demo-moon/fades.js';
import {createFootprint} from '../../bench/demo-moon/footprint.js';
import {contactKm} from '../../bench/demo-moon/contact.js';
import {createNoiseSlope} from '../../bench/demo-moon/craters.js';
import {relative} from '../../bench/demo-moon/reflectance.js';
import {N} from '../../bench/demo-moon/relief-math.js';
import {LAYERS} from '../../bench/demo-moon/relief.js';
import {DATA_LEVEL, keyOf, locate, selector} from '../../bench/demo-moon/tiles.js';

const closeKey = (up) => {
  const [f, u, v] = locate(up), n = 2 ** DATA_LEVEL;
  const cell = (t) => Math.min(n - 1, Math.floor((t + 1) * n / 2));
  return keyOf(f, DATA_LEVEL, cell(u), cell(v));
};

test('turning with a frozen cache cannot coarsen the ground under a low camera', () => {
  const camera = new PerspectiveCamera(50, 1.66, 0.01, 1000);
  for (const site of [...PLACES, {...PLACES[0], up: new Vector3(1, 1, 1).normalize()}]) {
    const flight = createFlight(() => 0), tiles = selector(), support = createFootprint(tiles.tileAt);
    const fades = createFades(), ready = new Set();
    flight.put({...site, km: 0.061, tilt: 1.43});
    const eye = flight.up.clone().setLength(MOON.radius + flight.km);
    const near = support(eye, flight.clearance, tiles.horizonAt(eye));
    assert.ok(near.length > 0 && near.length <= LAYERS - 6);
    assert.deepEqual(support(eye, 500, tiles.horizonAt(eye)), []);
    // Only the protected data is loaded. Turning and quality changes reveal
    // missing neighbours every frame, but none may undo a finished fade.
    for (const t of near) for (let d = t; d; d = d.parent) ready.add(d.key);
    for (let i = 0; i < 36; i++) {
      const frame = cameraFrame(flight, camera.aspect);
      camera.up.copy(frame.top);
      camera.lookAt(frame.forward);
      camera.updateMatrixWorld();
      const drawn = tiles.select(camera, eye, i % 2 ? 640 : 850, 0.8);
      fades.update(near.concat(drawn), i * 40, ready);
      const n = fades.active(closeKey(flight.up));
      assert.equal(n.z, DATA_LEVEL, site.name);
      assert.ok(n.corners.every((c) => c.share === 1), site.name);
      flight.turn(Math.PI / 18);
    }
  }
});

test('both sides of a data boundary stay ready through a short crossing and return', () => {
  const tiles = selector(), support = createFootprint(tiles.tileAt), fades = createFades(), ready = new Set();
  for (const edge of [0, 1]) {
    ready.clear();
    for (const step of [-1, 0, 1, 0, -1]) {
      const eye = new Vector3(1, edge + step * 0.0001, 0.12).setLength(MOON.radius + 0.06);
      const near = support(eye, 0.06, tiles.horizonAt(eye));
      if (!ready.size) for (const t of near) for (let d = t; d; d = d.parent) ready.add(d.key);
      fades.update(near, 0, ready);
      const n = fades.active(closeKey(eye));
      assert.ok(n.z === DATA_LEVEL && n.corners.every((c) => c.share === 1));
    }
  }
});

test('contact follows both ground triangles and the visible parent fade', () => {
  const tile = (z) => ({at: [0, z, 0, 0], heights: new Int16Array((N + 1) ** 2)});
  const child = tile(DATA_LEVEL), parent = tile(DATA_LEVEL - 1);
  child.heights[N + 2] = 80; // one corner rises by 40 metres
  const coord = (s) => -1 + s * 2 / (N * 2 ** DATA_LEVEL);
  const height = (s, t, corners) => contactKm(coord(s), coord(t), child, parent, corners) * 1000;
  assert.equal(height(0.5, 0.5), 0);
  assert.equal(height(0.75, 0.75), 20);
  assert.equal(height(0.75, 0.75, Array(4).fill({share: 0.25})), 5);
  assert.equal(height(1, 1), 40);
});

test('surface detail repeats across reloads and the surge stays near opposition', () => {
  const a = createNoiseSlope(), b = createNoiseSlope();
  assert.deepEqual(a.image.data, b.image.data);
  a.dispose();
  b.dispose();
  assert.ok(relative(0, 1, 1, 0) > 1.4 * relative(0, 1, 1, 4));
  assert.ok(Math.abs(relative(0, 0.5, 1, 60) - 1) < 1e-8);
});
