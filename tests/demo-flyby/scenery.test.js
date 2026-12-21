import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera} from 'three';
import {decodeCoast, BAY, SOUTH} from '../../bench/demo-flyby/coast.js';
import {createForest} from '../../bench/demo-flyby/forest.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {createLandmarks} from '../../bench/demo-flyby/landmarks.js';

function asset(name) {
  const bytes = readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));
  const result = name.endsWith('.gz') ? gunzipSync(bytes) : bytes;
  return result.buffer.slice(result.byteOffset, result.byteOffset + result.length);
}
const world = decodeCoast(asset('collioure.gz'));

test('bay shelf tracks the rendered shoreline and trees stay off the water', () => {
  const field = new Uint8Array(asset('surf.gz'));
  const n = world.size;
  assert.equal(field.length, 8 * n * n);
  let sand = 0,
    deep = 0,
    land = 0;
  for (let j = 0; j < n; j += 5)
    for (let i = 0; i < n; i += 5) {
      const at = (n * n + j * n + i) * 4;
      const x = ((i + 0.5) / n - 0.5) * BAY,
        z = ((j + 0.5) / n - 0.5) * BAY + SOUTH;
      const h = world.heightAt(x, z),
        distance = (field[at] - 32) / 0.75;
      if (h < 0) {
        assert.equal(world.canopy(x, z), 0);
        assert.ok(distance >= 0);
        if (distance < 18) sand++;
        if (distance > 280) deep++;
      } else if (h > 1) {
        assert.ok(distance <= 0);
        land++;
      }
    }
  assert.ok(land > 1000 && deep > 1000 && sand > 10);
});

test('nearby scenery reuses bounded instance buffers and disappears over open water', () => {
  const camera = new PerspectiveCamera(59, 1.6, 0.65, 22000);
  const forest = createForest(world, {}, '', {});
  const houses = new Int16Array(asset('buildings.bin'));
  assert.throws(() => createVillage(houses.subarray(1), world, {}, ''), /records/);
  const village = createVillage(houses, world, {}, '');
  const harbour = createLandmarks(world, {}, '');
  const meshes = [...forest.group.children, village.mesh];
  const buffers = meshes.map((m) => m.geometry.attributes.plant ?? m.geometry.attributes.lot);
  function move(x, y, z) {
    camera.position.set(x, y, z);
    camera.lookAt(0, 20, 450);
    for (const item of [forest, village, harbour]) item.update(camera);
    meshes.forEach(({geometry}, i) => {
      assert.equal(geometry.attributes.plant ?? geometry.attributes.lot, buffers[i]);
      assert.ok(geometry.instanceCount <= buffers[i].count);
    });
  }
  move(305, 83, 480);
  assert.ok(village.mesh.geometry.instanceCount > 100 && harbour.mesh.visible);
  assert.ok(harbour.mesh.geometry.attributes.position.array.every(Number.isFinite));
  move(-1380, 141, 424);
  assert.ok(forest.group.children.every((m) => m.geometry.instanceCount > 0));
  const version = buffers[0].version;
  move(-1379, 141, 424);
  assert.equal(buffers[0].version, version);
  move(21000, 45, 21000);
  assert.ok(meshes.every((m) => !m.visible));
  assert.ok(!harbour.mesh.visible);
  for (const item of [forest, village, harbour]) item.dispose();
});
