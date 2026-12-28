import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, PerspectiveCamera} from 'three';
import {breakerGain} from '../../bench/demo-flyby/surf.js';
import {fitOverhead, createOverhead} from '../../bench/demo-flyby/overhead.js';
import {landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';

test('shore contrast has a calm floor and respects the whitecaps slider', () => {
  for (const boost of [false, true]) {
    assert.equal(breakerGain(0, 1, boost), 0);
    assert.equal(breakerGain(5, 0, boost), 0);
    assert.ok(breakerGain(8, 2, boost) <= 1.3);
  }
  assert.ok(breakerGain(0.65, 1, true) > breakerGain(0.65, 1, false));
});
test('spans use actual endpoints, sag in the middle and reject obstructions', () => {
  const f = fitOverhead(() => 5);
  assert.ok(f.spans.length > 240 && f.posts.length < 864);
  for (const {start, end, points} of f.spans) {
    assert.equal(points[0].y, start.top);
    assert.equal(points.at(-1).y, end.top);
    assert.ok(points[3].y < (start.top + end.top) * 0.5);
  }
  assert.equal(fitOverhead(() => 0).spans.length, 0);
  assert.equal(fitOverhead(() => 5, {surface: () => ({y: 16})}).spans.length, 0);
});
test('overhead batches switch independently and reuse buffers during flight', () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera();
  const options = {powerPoles: true, overheadLines: true};
  const batch = createOverhead(scene, {}, '', () => 4, null, options);
  const [x, z] = landscapeViews.line;
  camera.position.set(x, 14, z);
  batch.update(camera, false, true);
  const [poles, wires] = scene.children;
  assert.equal(scene.children.length, 2);
  for (const mesh of scene.children) {
    assert.ok(mesh.geometry.drawRange.count > 0);
    assert.ok(mesh.geometry.drawRange.count < mesh.geometry.index.count);
  }
  options.powerPoles = false;
  batch.update(camera, false, true);
  assert.ok(!poles.visible && wires.visible);
  options.powerPoles = true;
  options.overheadLines = false;
  camera.position.y = 2000;
  batch.update(camera, false, true);
  assert.equal(poles.geometry.drawRange.count, 0);
  assert.ok(!wires.visible);
  batch.update(camera, true, true);
  assert.equal(scene.children.length, 2);
  batch.dispose();
  assert.equal(scene.children.length, 0);
});
