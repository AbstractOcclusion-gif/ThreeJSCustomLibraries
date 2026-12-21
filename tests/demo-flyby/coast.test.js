import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {ridgeLift} from '../../bench/demo-flyby/air.mjs';
import {createTerrainClipmap} from '../../src/terrain/clipmap.js';
import {MeshBasicMaterial} from 'three';
const raw = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/collioure.gz', import.meta.url)));
const world = decodeCoast(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const {heightAt} = world;

test('Collioure is north-first and the launch routes clear terrain', () => {
  assert.throws(() => decodeCoast(new ArrayBuffer(17)), /heightmap/);
  assert.equal(heightAt(990, -135), -42);
  assert.equal(heightAt(4960, 910), -42);
  assert.ok(heightAt(-5340, 6140) < 1080);
  assert.ok(heightAt(-500, 3000) > 150);
  assert.ok(heightAt(-500, -3000) < 0);
  assert.ok(heightAt(3000, 1500) > 30);
  assert.equal(heightAt(22000, 0), -42);
  for (const x of [-4000, 4000]) {
    for (let z = -3000; z < 5000; z += 50) {
      assert.ok(Math.abs(heightAt(x - 0.01, z) - heightAt(x + 0.01, z)) < 0.2);
    }
  }
});

test('terrain wind follows the hill and falls off at altitude', () => {
  const slope = (x, z) => 100 + x * 0.3;
  const pos = {x: 0, y: 180, z: 0};
  assert.ok(ridgeLift(pos, {x: 10, z: 0}, slope) > 0);
  assert.ok(ridgeLift(pos, {x: -10, z: 0}, slope) < 0);
  assert.equal(ridgeLift(pos, {x: 0, z: 10}, slope), 0);
  assert.equal(ridgeLift(pos, {x: 0, z: 0}, slope), 0);
  assert.equal(ridgeLift({...pos, y: 1000}, {x: 10, z: 0}, slope), 0);
  assert.equal(
    ridgeLift(pos, {x: 20, z: 0}, () => -42),
    0,
  );
});
test('loaded terrain keeps a bounded update budget at 92 m/s', () => {
  const clip = createTerrainClipmap({
    world,
    levels: 8,
    cells: 64,
    cellSize: 6,
    snapCells: 4,
    normalDetail: 1,
    skySamples: 0,
    createMaterial: () => new MeshBasicMaterial(),
  });
  clip.update(990, -135);
  assert.ok(clip.extent > 44000);
  let peak = 0;
  for (let i = 1; i <= 900; i++) {
    clip.update(990 - (i * 92) / 30, -135, 1);
    peak = Math.max(peak, clip.samplesGenerated);
  }
  assert.equal(peak, 260);
  clip.dispose();
});
