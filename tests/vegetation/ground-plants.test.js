import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, PerspectiveCamera} from 'three';
import {createGrassTurf, createGrassTurfQuality} from '../../src/vegetation/index.js';
import {createTurfPlants, turfScatter, TURF_RINGS, TURF_LIGHT_WINDOWS, TURF_FAR_WINDOWS, SCATTER_DENSITY} from '../../bench/kit/turf.js';

const make = options => createGrassTurf({scene: new Scene(), rings: TURF_RINGS.Light, windows: TURF_LIGHT_WINDOWS,
  contactArea: {origin: [-1, -1], size: [2, 2]}, ...options});

test('scatter detail levels keep the original tile, ground and contacts when switching kinds', () => {
  const panel = createTurfPlants(), camera = new PerspectiveCamera();
  const original = make({scatter: turfScatter()}), turf = make({layers: panel.layers()});
  const meshes = turf.group.children, tile = meshes.at(-1).geometry, before = original.group.children.at(-1).geometry;
  assert.equal(meshes.length, TURF_RINGS.Light.length + 2);
  for (const [key, attribute] of Object.entries(before.attributes)) assert.deepEqual(tile.attributes[key].array, attribute.array);
  const full = tile.attributes.position.count;
  assert.equal(tile.drawRange.count, full);
  turf.addSweep({fromX: 0, fromZ: 0, toX: 0, toZ: 0, radius: .1});
  turf.update(0, {camera});
  const blades = turf.stats.blades;
  let previous = full;
  for (const kind of panel.kinds) {
    panel.settings[kind] = false;
    panel.apply();
    turf.update(0, {camera});
    assert.equal(turf.stats.activeSweeps, 1);
    assert.equal(turf.stats.blades, blades);
    assert.ok(tile.drawRange.count < previous);
    previous = tile.drawRange.count;
  }
  assert.equal(previous, 0);
  for (const kind of panel.kinds) panel.settings[kind] = true;
  panel.apply();
  assert.equal(tile.drawRange.count, full);
  assert.ok(tile.index.array.every((index, i) => index === i));
  turf.dispose();
  original.dispose();
  panel.apply();
});

test('scatter can be omitted completely, rebuilt at max density or used without world stones', () => {
  const panel = createTurfPlants({stones: false});
  assert.ok(!panel.kinds.includes('stone'));
  panel.settings.plants = false;
  assert.deepEqual(panel.layers(), []);
  panel.settings.plants = true;
  panel.settings.plantDensity = 0;
  assert.deepEqual(panel.layers(), []);
  panel.settings.plantDensity = SCATTER_DENSITY.max;
  panel.settings.fern = false;
  const turf = make({layers: panel.layers()}), tile = turf.group.children.at(-1).geometry;
  assert.ok(tile.drawRange.count > 0 && tile.drawRange.count < tile.attributes.position.count);
  assert.ok(tile.index.array.every(index => index < tile.attributes.position.count));
  turf.dispose();
});

function roots(mesh) {
  const values = mesh.geometry.attributes.root.array, set = new Set();
  for (let i = 0; i < values.length; i += 4) set.add(values.subarray(i, i + 4).join());
  return set;
}

test('adaptive quality shares one clock and respects the density ceiling without rebuilding', () => {
  const quality = createGrassTurfQuality(), camera = new PerspectiveCamera(50, 1, .1, 150);
  let samples = 0;
  const turf = make({quality, scatter: {layers: [{kind: 'clover', density: 1}]}, sample() { samples++; }});
  const [far, near] = turf.group.children.slice(-2);
  assert.deepEqual(roots(far), roots(near));
  assert.equal(near.geometry.index.count / 3, 36 * 35);
  assert.equal(far.geometry.index.count / 3, 36 * 20);
  turf.update(0, {camera, now: 0});
  const full = turf.stats.blades, detailed = near.count, total = near.count + far.count;
  samples = 0;
  for (let frame = 1; frame <= 20; frame++) turf.update(.1, {camera, now: frame * 100});
  assert.equal(samples, 20); // just the viewer's height probe
  assert.ok(quality.density < 1 && turf.stats.blades < full);
  quality.mode = 'eco';
  turf.update(0, {camera});
  assert.ok(near.count < detailed);
  assert.equal(near.count + far.count, total);
  const eco = turf.stats.blades;
  quality.mode = 'fine';
  turf.update(0, {camera, density: .2});
  assert.ok(turf.stats.blades < eco);
  turf.update(0, {camera});
  assert.equal(turf.stats.blades, full);
  assert.equal(near.count, detailed);
  turf.dispose();
});

test('bare ground can carry stones and a refresh invalidates the occupied channels', () => {
  const panel = createTurfPlants(), camera = new PerspectiveCamera();
  let stone = true;
  const turf = make({layers: panel.layers(), sample(x, z, out) { out.cover = 0; out.scatter[2] = +stone; }});
  const meshes = turf.group.children.slice(-2);
  const occupied = () => { turf.update(0, {camera}); return meshes.some(mesh => mesh.visible); };
  assert.ok(occupied());
  assert.equal(turf.stats.blades, 0);
  panel.settings.stone = false;
  panel.apply();
  assert.ok(!occupied());
  panel.settings.stone = true;
  panel.apply();
  assert.ok(occupied());
  stone = false;
  turf.refresh();
  assert.ok(!occupied());
  turf.dispose();
});

test('Extended preserves Light blade counts and roots, and releases both scatter levels', () => {
  const panel = createTurfPlants(), camera = new PerspectiveCamera(50, 1, .1, 150);
  const light = make(), extended = make({rings: TURF_RINGS.Extended, windows: TURF_FAR_WINDOWS,
    layers: panel.layers(true), sample(x, z, out) { out.scatter.fill(1); }});
  const meshes = extended.group.children, [far, near, tips] = meshes.slice(-3);
  const full = roots(near);
  assert.deepEqual(roots(far), full);
  assert.ok(roots(tips).size > 0);
  for (const root of roots(tips)) assert.ok(full.has(root));
  for (const density of [.3, .7, 1]) {
    for (const lawn of [light, extended]) lawn.update(0, {camera, density});
    light.group.children.forEach(({geometry}, i) => assert.equal(meshes[i].geometry.drawRange.count, geometry.drawRange.count));
    assert.ok(tips.count > 0 && meshes[TURF_RINGS.Light.length].count > 0);
  }
  for (const kind of ['seedStalk', 'daisy', 'dandelion']) panel.settings[kind] = false;
  panel.apply();
  extended.update(0, {camera});
  assert.equal(tips.count, 0);
  assert.ok(near.count && far.count);
  let disposed = 0;
  for (const mesh of [near, far, tips]) mesh.geometry.addEventListener('dispose', () => disposed++);
  extended.dispose();
  assert.equal(disposed, 3);
  light.dispose();
});
