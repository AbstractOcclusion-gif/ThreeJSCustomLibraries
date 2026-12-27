import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PerspectiveCamera} from 'three';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {STYLE_BYTES} from '../../bench/demo-flyby/true-colours.js';

const asset = (name) => readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));

test('Collioure paint records contain a roof covering, storey count and finish for every lot', () => {
  const data = asset('colours.bin');
  const count = asset('buildings.bin').length / 16;
  assert.equal(data.length, count * STYLE_BYTES);
  for (let i = 0; i < data.length; i += STYLE_BYTES) {
    assert.ok(data[i + 3] >= 1 && data[i + 3] <= 4);
    assert.ok(data[i + 7] > 0);
    assert.ok(data[i + 11] <= 3);
  }
  assert.throws(() => createVillage(new Int16Array(8), {}, {}, '', null, {data}), /Mismatched/);
});

test('paint follows its source lot through terrain rejection, culling and camera turns', () => {
  const lots = new Int16Array([-400, -100, 0, 100, 400].flatMap((x) => [4 * x, 0, 80, 40, 65, 21, 0, 20]));
  const data = Uint8Array.from({length: 5 * STYLE_BYTES}, (_, i) => i);
  const world = {heightAt: (x) => (x === -100 ? 0 : 2)};
  const shared = {trueColours: {value: true}};
  const village = createVillage(lots, world, shared, '', null, {data});
  const original = createVillage(lots, world, {}, '');
  const camera = new PerspectiveCamera(55, 1.6, 0.65, 22000);
  camera.position.set(0, 5, 0);
  const geometry = village.mesh.geometry;
  const buffer = geometry.attributes.roofPaint.data;
  assert.equal(original.mesh.geometry.attributes.roofPaint, undefined);
  assert.equal(geometry.attributes.enclosure.data, buffer);
  for (const direction of [1, -1, 1]) {
    camera.lookAt(direction * 100, 5, 0);
    village.update(camera);
    original.update(camera);
    assert.equal(geometry.instanceCount, original.mesh.geometry.instanceCount);
    assert.equal(geometry.instanceCount, direction === 1 ? 3 : 2);
    for (let i = 0; i < geometry.instanceCount; i++) {
      const x = geometry.attributes.lot.getX(i);
      const source = [-400, -100, 0, 100, 400].indexOf(x);
      assert.equal(x, original.mesh.geometry.attributes.lot.getX(i));
      assert.deepEqual(
        buffer.array.slice(i * STYLE_BYTES, (i + 1) * STYLE_BYTES),
        data.slice(source * STYLE_BYTES, (source + 1) * STYLE_BYTES),
      );
    }
    const version = buffer.version;
    shared.trueColours.value = !shared.trueColours.value;
    village.update(camera);
    assert.equal(buffer.version, version);
  }
  village.dispose();
  original.dispose();
});
