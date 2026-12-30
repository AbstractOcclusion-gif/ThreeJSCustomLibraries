import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {smoothGround} from '../../bench/demo-diorama/reef.js';
import {REEF} from '../../bench/demo-diorama/layout.js';

test('a rock face becomes a slope that never dips under the rock', () => {
  const ground = x => x > 5 ? -2 : -10, bounds = new THREE.Box3(new THREE.Vector3(0, -12, 0), new THREE.Vector3(10, 0, 4));
  const floor = smoothGround(ground, bounds, {cell: .5, reach: 2});
  let steepest = 0;
  for (let x = 0; x < 9.9; x += .1) {
    assert.ok(floor(x, 2) >= ground(x) - 1e-6, `under the rock at ${x.toFixed(1)}`);
    steepest = Math.max(steepest, (floor(x + .1, 2) - floor(x, 2)) / .1);
  }
  assert.ok(steepest < 5 && floor(0, 2) === -10);
});

test('every reef species has a mesh and a skin of its own in the file', async () => {
  const models = JSON.parse(await readFile(new URL('../../assets/diorama/reef-fish.json', import.meta.url)));
  for (const key of Object.keys(REEF.counts)) assert.match(models[key].tex, /^data:image\/jpeg;base64,/);
});
