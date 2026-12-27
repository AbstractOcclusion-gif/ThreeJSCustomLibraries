import {harbourView} from '../../bench/demo-flyby/architecture-views.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {createBuildings} from '../../bench/demo-flyby/buildings.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {finish} from '../../bench/demo-flyby/architecture-batch.js';
import {flightBudget} from '../../bench/demo-flyby/performance.js';

const asset = (name) => readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));
const world = decodeCoast(Uint8Array.from(gunzipSync(asset('collioure.gz'))).buffer);
const lots = new Int16Array(Uint8Array.from(asset('buildings.bin')).buffer);
const setup = () => {
  const buildings = createBuildings();
  const budget = flightBudget();
  const architecture = {enabled: true, budget};
  const colours = {architecture, data: asset('colours.bin')};
  const village = createVillage(lots, world, {}, '', buildings, colours);
  const camera = new T.PerspectiveCamera(60, 1.7, 0.1, 10000);
  const pad = buildings.pads.find((b) => b.site.code === '01');
  harbourView(camera, pad, 'facade');
  village.update(camera);
  const group = village.mesh.getObjectByName('Living Architecture');
  return {village, architecture, group, camera, budget, pad};
};

test('Rooftop 01 keeps the C04 façade and landing surface through comparisons', () => {
  const {village, architecture, group, camera, pad} = setup();
  const buffer = village.mesh.geometry.attributes.lot.data;
  const before = buffer.array.slice();
  assert.equal(group.children.length, 4);
  const kinds = new Set();
  for (const {geometry} of group.children) {
    const origin = geometry.attributes.origin;
    for (let i = 0; i < geometry.instanceCount; i++) {
      kinds.add(origin.getW(i));
      const dx = origin.getX(i) - pad.x,
        dz = origin.getZ(i) - pad.z;
      if (origin.getY(i) < pad.top) continue;
      assert.ok(Math.max(Math.abs(dx * pad.cos - dz * pad.sin), Math.abs(dx * pad.sin + dz * pad.cos)) > pad.d);
    }
  }
  for (const key of ['louvre', 'rail', 'awning', 'planter', 'glass', 'lamp', 'fan'])
    assert.ok(kinds.has(finish[key]), key);
  architecture.enabled = false;
  village.update(camera);
  assert.equal(group.visible, false);
  architecture.enabled = true;
  village.update(camera);
  assert.equal(group.visible, true);
  assert.deepEqual(before, buffer.array);
  village.dispose();
  assert.equal(group.parent, null);
});

test('Detail buffers are stable at rest, bounded in Eco and empty at altitude', () => {
  const {village, group, camera, budget} = setup();
  const [solid] = group.children;
  const buffer = solid.geometry.attributes.origin.data;
  const version = buffer.version;
  const snapshot = () =>
    group.children.map(({geometry: g}) => g.attributes.origin.data.array.slice(0, 16 * g.instanceCount));
  const initial = snapshot();
  village.update(camera);
  assert.equal(buffer.version, version);
  const old = camera.position.clone();
  camera.position.y += 420;
  village.update(camera);
  assert.ok(group.children.every((m) => !m.visible));
  camera.position.copy(old);
  village.update(camera);
  assert.deepEqual(initial, snapshot());
  budget.setMode('eco');
  for (let i = 0; i < 20; i++) {
    camera.position.set(260 - i * 15, 36, 835 - i * 8);
    camera.lookAt(12, 14, 749);
    village.update(camera);
    assert.ok(solid.geometry.instanceCount <= 1500);
    for (const {geometry: g} of group.children) assert.ok(g.instanceCount <= g.attributes.origin.count);
  }
  village.dispose();
});

test('Roof close-up includes tiled ridges, chimney pots and pitched glazing', () => {
  const {village, group, camera, pad} = setup();
  harbourView(camera, pad, 'roofs');
  village.update(camera);
  const [solid, sheet, round] = group.children;
  function modes(mesh) {
    const g = mesh.geometry;
    return Array.from({length: g.instanceCount}, (_, i) => g.attributes.origin.getW(i));
  }
  assert.ok(modes(solid).includes(finish.coping));
  assert.ok(modes(sheet).includes(finish.solar));
  assert.ok(round.geometry.instanceCount > 0);
  village.dispose();
});
