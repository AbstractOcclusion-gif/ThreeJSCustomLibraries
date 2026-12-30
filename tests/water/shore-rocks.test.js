import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {bakeShelter, rockFootprints, SHELTER_UNIT} from '../../src/water/ocean/shore-rocks.js';
import {placeEmitters} from '../../src/particles/water/surf-spray.js';

const N = 64, HALF = 32, CENTRE = {x: 0, y: 0}, SLOPE = .125;
// A straight beach: waves run to -z, the waterline is z = -20.
function shore() {
  const data = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const z = j + .5 - HALF; data.set([(z + 20) * SLOPE, z + 20, .75, SLOPE], (j * N + i) * 4); }
  return {data, width: N};
}
const rockAt = (x, z, radius, top) => ({x, z, radius, top});
const slopeAt = (image, x, z) => image.data[((z + HALF) * N + x + HALF) * 4 + 3];
const shelterAt = (...at) => Math.floor(slopeAt(...at) / SHELTER_UNIT) / 255;

test('the sea is calm behind a rock only, less and less with the distance, and the slope survives', () => {
  const image = shore(), rock = rockAt(.5, .5, 2, 1);
  bakeShelter(image, CENTRE, HALF, [rock]);
  assert.deepEqual(rock.toBeach.map(Math.round), [0, -1]);
  assert.ok(shelterAt(image, 0, -3) > .7);
  assert.ok(shelterAt(image, 0, -10) > 0 && shelterAt(image, 0, -10) < shelterAt(image, 0, -3));
  for (const [x, z] of [[0, 5], [6, -4], [0, -16]]) assert.equal(shelterAt(image, x, z), 0, `${x}, ${z}`);
  assert.ok(Math.abs(slopeAt(image, 0, -3) % SHELTER_UNIT - SLOPE) < 1e-3);
  bakeShelter(image, CENTRE, HALF, []);
  assert.ok(Math.abs(slopeAt(image, 0, -3) - SLOPE) < 1e-3);
});

test('a small or drowned rock gives no shelter, a rock off the map does no harm', () => {
  const image = shore(), before = image.data.slice();
  bakeShelter(image, CENTRE, HALF, [rockAt(0, 0, .4, 1), rockAt(5, 0, 2, -1), rockAt(500, 0, 2, 1)]);
  assert.deepEqual(image.data, before);
});

test('footprints follow the meshes in the world, and only rocks standing in water throw spray', () => {
  const parent = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4));
  parent.position.set(10, 1, -5); parent.add(mesh);
  assert.deepEqual(rockFootprints(parent), [{x: 10, z: -5, radius: 1.5, top: 2.5}]);
  const image = shore(), wet = rockAt(0, 0, 1, 1), dry = rockAt(0, -25, 1, 1);
  bakeShelter(image, CENTRE, HALF, [wet, dry]);
  const open = placeEmitters(image, CENTRE, HALF, 10), all = placeEmitters(image, CENTRE, HALF, 10, [wet, dry]);
  assert.deepEqual(all.subarray(0, 40), open);
  assert.ok(all.length > open.length);
  for (let i = 40; i < all.length; i += 4) {
    assert.ok(Math.abs(Math.hypot(all[i], all[i + 1]) - 1) < 1e-5 && all[i + 1] > 0, 'on the seaward face');
    assert.ok(all[i + 3] >= 1 && all[i + 3] < 2);
  }
});

test('only a block of the sea throws spray when only a block is drawn', () => {
  const image = shore(), bounds = {centerX: 10, centerZ: -10, halfX: 4, halfZ: 5}, points = placeEmitters(image, CENTRE, HALF, 50, [], bounds);
  assert.equal(points.length, 200);
  for (let i = 0; i < points.length; i += 4) assert.ok(Math.abs(points[i] - 10) <= 4.5 && Math.abs(points[i + 1] + 10) <= 5.5);
});
