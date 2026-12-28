import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Scene, PerspectiveCamera, Matrix4} from 'three';
import {bedSampler} from '../../bench/demo-flyby/seabed.js';
import {anchorage, mooredBoats} from '../../bench/demo-flyby/moorings.js';
import {decodeCoast, BAY, SOUTH} from '../../bench/demo-flyby/coast.js';

const asset = (name) =>
  gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/' + name + '.gz', import.meta.url)));
const bytes = asset('seabed');
const sample = bedSampler(bytes);
const raw = asset('collioure');
const {size, heightAt} = decodeCoast(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));

test('seabed carve preserves the land, shoreline, survey boundary and deep ocean', () => {
  assert.throws(() => bedSampler(bytes.slice(1)), /grid/);
  let changed = 0,
    land = 0,
    wet = 0;
  for (let j = 0; j < size; j += 3)
    for (let i = 0; i < size; i += 3) {
      const x = ((i + 0.5) / size - 0.5) * BAY,
        z = ((j + 0.5) / size - 0.5) * BAY + SOUTH;
      const h = heightAt(x, z),
        y = sample(x, z, h);
      assert.ok(Number.isFinite(y));
      if (h >= -0.4) {
        assert.equal(h, y);
        land++;
      } else {
        assert.ok(y < 0 && y >= -42.2);
        if (Math.abs(y - h) > 0.5) changed++;
        if (
          h === -42 &&
          bytes[4 * (j * size + i)] === 255 &&
          Math.abs(x) < 3300 &&
          Math.abs(z - SOUTH) < 3300
        )
          assert.ok(Math.abs(y - h) < 0.2);
        wet++;
      }
    }
  assert.ok(land > 30000 && wet > 20000 && changed > 1800);
  for (const x of [-5000, -4000, 4000, 8000]) assert.equal(sample(x, SOUTH, -2), -2);
  assert.equal(sample(250, 500, -0.36), -0.36);
});

test('bed and water shader read the same north-first depth in an open wet cell', () => {
  const i = 544,
    j = 450,
    k = 4 * (j * size + i);
  const x = ((i + 0.5) / size - 0.5) * BAY,
    z = ((j + 0.5) / size - 0.5) * BAY + SOUTH;
  const h = heightAt(x, z);
  assert.ok(h < -2 && bytes[k] > 0);
  assert.ok(Math.abs(sample(x, z, h) + (bytes[k] * 42) / 255) < 0.09);
});

test('photographed moorings are afloat, share three draws and stop sampling outside the bay', () => {
  for (const [x, z, a, l] of anchorage) {
    for (const t of [-0.5, 0, 0.7]) {
      const px = x + Math.cos(a) * l * t,
        pz = z + Math.sin(a) * l * t;
      assert.ok(sample(px, pz, heightAt(px, pz)) < -1);
    }
  }
  const scene = new Scene(),
    camera = new PerspectiveCamera();
  const settings = {boats: {value: true}, boatMotion: {value: true}, exposeBed: {value: false}};
  let calls = 0;
  const fleet = mooredBoats(
    scene,
    {},
    '',
    (p) => {
      calls++;
      return p.x * 0.01;
    },
    settings,
  );
  camera.position.set(260, 5, 540);
  fleet.update(camera);
  assert.equal(scene.children.length, 3);
  assert.equal(calls, anchorage.length * 5);
  const matrix = new Matrix4();
  const mesh = scene.children[0];
  mesh.getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[13] - matrix.elements[12] * 0.01) < 0.0001);
  settings.boatMotion.value = false;
  calls = 0;
  fleet.update(camera);
  assert.equal(calls, anchorage.length);
  settings.exposeBed.value = true;
  fleet.update(camera);
  assert.ok(scene.children.every((m) => !m.visible));
  settings.exposeBed.value = false;
  camera.position.y = 2000;
  calls = 0;
  fleet.update(camera);
  assert.equal(calls, 0);
  assert.ok(scene.children.every((m) => !m.visible));
  fleet.dispose();
  assert.equal(scene.children.length, 0);
});
