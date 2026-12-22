import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera, Vector3} from 'three';
import {ViewMetric, roots, CELLS, MAX_TILES, children} from '../../bench/demo-earth/terrain/projection.js';
import {nav, cameraFrame, direction, RADIUS} from '../../bench/demo-earth/navigation.js';
import {nativeTree} from '../../bench/demo-earth/terrain/native.js';
import {nasaTree} from '../../bench/demo-earth/terrain/nasa.js';
import {STRIDE, buildPatch, meshIndices} from '../../bench/demo-earth/terrain/patch.js';
import {surface} from '../../bench/demo-earth/terrain/elevations.js';
import {replay, summarize, FRAMES} from '../../bench/demo-earth/terrain/route.js';
const row = CELLS + 1;
const xyz = (data, index) => new Vector3().fromArray(data, index * STRIDE);
const tick = () => new Promise((r) => setImmediate(r));
globalThis.window = {location: {href: 'file:///tmp/test.html'}};
globalThis.requestAnimationFrame = (cb) => setImmediate(cb);
globalThis.cancelAnimationFrame = clearImmediate;

test('all six cube faces wind outwards, match at edges and have valid skirt indices', () => {
  const faces = roots();
  const grids = faces.map((f) => buildPatch(f, () => 0.5));
  const ids = meshIndices();
  assert.equal(ids.length, 6 * (CELLS * CELLS + 4 * CELLS));
  for (const [f, data] of grids.entries()) {
    assert.ok(Math.max(...ids) < data.length / STRIDE);
    for (let i = 0; i < row * row; i++) {
      const v = xyz(data, i).add(faces[f].center);
      assert.ok(Math.abs(v.length() - RADIUS - 0.5) < 0.001);
      assert.ok(v.normalize().dot(new Vector3().fromArray(data, i * STRIDE + 3)) > 0.98);
    }
    assert.ok(
      xyz(data, row * row)
        .add(faces[f].center)
        .length() < RADIUS,
    );
  }
  for (let j = 0; j < row; j++) {
    const a = xyz(grids[0], j * row + CELLS).add(faces[0].center);
    const b = xyz(grids[2], j * row).add(faces[2].center);
    assert.ok(a.distanceTo(b) < 0.001);
  }
  const [left, right] = children(faces[0]);
  const a = buildPatch(left, () => 0),
    b = buildPatch(right, () => 0);
  for (let j = 0; j < row; j++)
    assert.ok(
      xyz(a, j * row + CELLS)
        .add(left.center)
        .distanceTo(xyz(b, j * row).add(right.center)) < 0.001,
    );
});
test('offline relief includes the Collioure sea, local hills, Pyrenees and Alps', () => {
  function read(path) {
    const b = gunzipSync(readFileSync(path));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  const h = surface({
    coast: read('bench/demo-flyby/assets/collioure.gz'),
    relief: read('bench/demo-earth/maps/relief.gz'),
    globalHeight: new Uint8Array(2048 * 1024),
  });
  assert.equal(h(direction(42.533, 3.144)), 0);
  assert.ok(h(direction(42.48, 3.07)) > 0.15);
  assert.ok(h(direction(42.52, 2.46)) > 1.8);
  assert.ok(h(direction(45.83, 6.86)) > 2);
});
test('identical poses independent of previous state, stats exclude globe from full detail', () => {
  const a = nav(),
    b = nav();
  for (let i = 0; i < FRAMES; i++) {
    b.move(0.01, -0.02);
    replay(a, i);
    replay(b, i);
    for (const k of ['up', 'east', 'north', 'tilt', 'km']) assert.deepEqual(a[k], b[k]);
    assert.ok(a.km >= 2 && a.km <= 12100.01);
  }
  const field = [0, 1, 2].map((n) => ({
    visible: n,
    coarse: n % 2,
    ms: n,
    interval: 10 + n * 10,
    generated: 12,
    bytes: 1048576,
    evicted: 1,
  }));
  const data = summarize(field);
  assert.equal(data.fps, 50);
  assert.equal(data.p90, 30);
  assert.equal(data.blank, 1);
  assert.equal(data.full, 100 / 3);
});
const payload = () => ({buffer: new Float32Array((row * row + 4 * row) * STRIDE)});
for (const create of [nativeTree, nasaTree]) {
  test(create.name + ' keeps parent until replacement is complete, then disposes all meshes', async () => {
    let release;
    const tree = create(
      {
        request: async (tile) => {
          if (tile.id === '0_1_1_1')
            await new Promise((r) => {
              release = r;
            });
          return payload();
        },
      },
      {},
    );
    const view = {
      measure: (t, o) => Object.assign(o, {inView: t.f === 0, distanceFromCamera: 3, error: t.z === 0 ? 100 : 0}),
    };
    let r;
    for (let i = 0; i < 20; i++) {
      r = tree.step(view);
      await tick();
    }
    assert.ok(release);
    assert.deepEqual(
      r.draw.map((m) => m.userData.tile.id),
      ['0_0_0_0'],
    );
    let freed = 0;
    const watch = (m) => m.geometry.addEventListener('dispose', () => freed++);
    r.draw.forEach(watch);
    release();
    for (let i = 0; i < 20; i++) {
      await tick();
      r = tree.step(view);
    }
    assert.equal(r.draw.length, 4);
    assert.ok(r.draw.every((m) => m.userData.tile.z === 1));
    r.draw.forEach(watch);
    tree.dispose();
    await tick();
    assert.equal(freed, 5);
  });
}
test('both streaming engines converge to identical visible addresses on descent, turn and ascent within the cache limit', async () => {
  async function flight(create) {
    const engine = create({request: async () => payload()}, {}),
      view = new ViewMetric(),
      s = nav(),
      log = [];
    const c = new PerspectiveCamera(50, 1.67, 0.001, 80000);
    for (const pose of [0, 38, 86, 125, 155, 177, 200, 248, 299]) {
      replay(s, pose);
      const frame = cameraFrame(s, 1.67);
      c.fov = (Math.atan(frame.half) * 360) / Math.PI;
      c.updateProjectionMatrix();
      c.up.copy(frame.top);
      c.lookAt(frame.forward);
      c.updateMatrixWorld();
      view.set(c, s.up, s.km, 640, frame.half);
      let r;
      for (let i = 0; i < 125; i++) {
        r = engine.step(view);
        await tick();
        assert.ok(r.cached <= MAX_TILES);
        if (i > 10 && !r.queue) break;
      }
      assert.equal(r.queue, 0);
      assert.ok(r.draw.length > 0);
      log.push(r.draw.map((m) => m.userData.tile.id).sort());
    }
    engine.dispose();
    await tick();
    return log;
  }
  assert.deepEqual(await flight(nativeTree), await flight(nasaTree));
});
test('rapid jumps between disjoint surface regions force eviction and leave a bounded cache', async () => {
  for (const create of [nativeTree, nasaTree]) {
    const engine = create({request: async () => payload()}, {}),
      view = new ViewMetric(),
      s = nav();
    const c = new PerspectiveCamera(50, 1.67, 0.001, 80000);
    s.km = 2;
    s.tilt = 1.14;
    let r;
    for (let j = 0; j < 7; j++) {
      s.move(0.64, 0.23);
      const frame = cameraFrame(s, 1.67);
      c.up.copy(frame.top);
      c.lookAt(frame.forward);
      c.updateMatrixWorld();
      view.set(c, s.up, s.km, 640, frame.half);
      for (let i = 0; i < 60; i++) {
        r = engine.step(view);
        await tick();
        assert.ok(r.cached <= MAX_TILES);
      }
      assert.ok(r.draw.length > 0);
      assert.equal(r.queue, 0);
    }
    assert.ok(r.evicted > 0);
    engine.dispose();
    await tick();
  }
});
