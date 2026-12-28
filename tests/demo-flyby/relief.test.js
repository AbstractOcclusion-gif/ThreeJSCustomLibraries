import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MeshBasicMaterial, Scene, PerspectiveCamera} from 'three';
import {decodeCover, rootHeight} from '../../bench/demo-flyby/cover.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {decodeRelief, reliefBounds} from '../../bench/demo-flyby/relief.js';
import {createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {gradeRoads} from '../../bench/demo-flyby/road-grade.js';
import {createUnderstory} from '../../bench/demo-flyby/understory.js';
import {createTerrainClipmap} from '../../src/terrain/clipmap.js';
import {landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';

const asset = (name) =>
  Uint8Array.from(gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/' + name + '.gz', import.meta.url))))
    .buffer;
const data = asset('relief'),
  world = decodeCoast(asset('collioure')),
  sample = createRoadSampler(asset('networks'));
gradeRoads(world, sample);

test('terrain, benches and face tint are independently switchable, with no offsets at the seam or offshore', () => {
  assert.throws(() => decodeRelief(data.slice(0, 128)), /relief/);
  const relief = decodeRelief(data);
  for (const [x, z] of [
    [-2001, 1902],
    [3000, 2451],
    [0, 0],
    [123, 705],
    [3300, 2451],
    [-3000, 2223],
  ])
    assert.equal(relief.offset(x, z, 1.5), 0);
  const deltas = () =>
    Array.from({length: 400}, (_, i) => relief.offset(-1635 + 1.5 * (i % 20), 2064 + 1.5 * Math.floor(i / 20), 1.5));
  const both = deltas();
  relief.set(true, true, false);
  assert.equal(relief.version, 0);
  assert.equal(relief.faces.value, false);
  relief.set(true, false, false);
  const hills = deltas();
  relief.set(false, true, false);
  const benches = deltas();
  assert.ok(benches.some((v) => v > 0.1) && benches.some((v) => v < -0.1));
  assert.ok(hills.some((v) => Math.abs(v) > 0.5));
  both.forEach((v, i) => assert.equal(v, hills[i] + benches[i]));
  assert.equal(relief.offset(-1620, 2082, 12), 0);
  relief.set(false, false, true);
  assert.ok(deltas().every((v) => v === 0));
  assert.equal(relief.faces.value, true);
});

test('stationary clipmap refreshes contact heights in place without adding triangles', () => {
  const relief = (world.relief = decodeRelief(data));
  const clip = createTerrainClipmap({
    world,
    tint: relief.tint,
    levels: 2,
    cells: 32,
    cellSize: 1.5,
    snapCells: 4,
    normalDetail: 1,
    skySamples: 0,
    createMaterial: () => new MeshBasicMaterial(),
  });
  clip.update(-1620, 2082);
  const mesh = clip.rings[0].meshes[0],
    attr = mesh.geometry.attributes.position;
  const triangles = mesh.geometry.index.count;
  const h = () => Array.from({length: attr.count}, (_, i) => attr.getY(i));
  const before = h();
  const [x0, z0] = clip.originOf(0);
  const at = (i, j) => attr.getY(i + j * 33);
  for (const [u, v] of [
    [0.25, 0.25],
    [0.8, 0.7],
  ]) {
    const x = x0 + (15 + u) * 1.5,
      z = z0 + (15 + v) * 1.5;
    const hit =
      u + v <= 1
        ? at(15, 15) * (1 - u - v) + at(16, 15) * u + at(15, 16) * v
        : at(16, 16) * (u + v - 1) + at(16, 15) * (1 - v) + at(15, 16) * (1 - u);
    const slopes = {};
    assert.ok(Math.abs(rootHeight(world, x, z, 1.5, slopes) - hit) < 0.0001);
    assert.ok(Number.isFinite(slopes.dx + slopes.dz));
  }
  assert.ok(mesh.geometry.attributes.color.array.some((x) => x > 0));
  relief.set(false, false, false);
  assert.ok(clip.invalidate(reliefBounds) > 0);
  assert.notDeepEqual(h(), before);
  relief.set(true, true, true);
  clip.invalidate(reliefBounds);
  assert.deepEqual(h(), before);
  assert.equal(mesh.geometry.index.count, triangles);
  clip.dispose();
});

test('carriageway stays on its original grade and inspection cameras stay above the relief', () => {
  const relief = (world.relief = decodeRelief(data));
  for (const [x, z, height] of Object.values(landscapeViews)) {
    assert.ok(world.referenceHeight(x, z) + height > rootHeight(world, x, z, 1.5));
  }
  const r = {};
  let checked = 0;
  for (let x = -285; x < -230; x += 1.5)
    for (let z = 1320; z < 1370; z += 1.5) {
      if (!sample(x, z, r) || r.half < 1.2 || r.distance > r.half || !relief.offset(x, z, 1.5)) continue;
      assert.equal(world.heightAt(x, z, 1.5), world.referenceHeight(x, z));
      checked++;
    }
  assert.ok(checked > 5);
});

test('patches follow surveyed triangles and keep both plant draws and Eco budget when switching at rest', () => {
  const scene = new Scene(),
    relief = (world.relief = decodeRelief(data));
  const field = {
    ...decodeCover(asset('cover')),
    grass: true,
    scrub: true,
    hedgesOn: true,
    vines: true,
    fineGrass: true,
    plantVariety: true,
  };
  const budget = {level: 1};
  const plants = createUnderstory(scene, world, null, sample, field, {}, {}, '', 1.5, budget);
  const cam = new PerspectiveCamera(60, 1.7, 0.65, 22000);
  cam.position.set(-264, world.referenceHeight(-264, 1342) + 2.4, 1342);
  cam.lookAt(-251, 38, 1342);
  plants.update(cam);
  assert.equal(scene.children.length, 2);
  const [grass, woody] = scene.children;
  const fine = grass.geometry,
    root = fine.attributes.root;
  assert.ok(fine.instanceCount > 100 && fine.instanceCount <= 2760);
  assert.ok(woody.geometry.instanceCount > 0 && woody.geometry.instanceCount <= 2160);
  assert.equal(fine.index.count / 3, 24);
  const first = root.array.slice(0, fine.instanceCount * 4);
  const index = root.version;
  plants.update(cam);
  assert.equal(root.version, index);
  relief.set(false, false, false);
  plants.update(cam);
  assert.ok(root.version > index);
  assert.notDeepEqual(root.array.slice(0, first.length), first);
  relief.set(true, true, true);
  field.fineGrass = false;
  plants.update(cam);
  assert.notEqual(grass.geometry, fine);
  assert.equal(woody.material.uniforms.varied.value, true);
  field.fineGrass = true;
  plants.update(cam);
  assert.equal(grass.geometry, fine);
  assert.deepEqual(root.array.slice(0, first.length), first);
  plants.dispose();
});
