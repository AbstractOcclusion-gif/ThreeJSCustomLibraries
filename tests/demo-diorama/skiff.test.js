import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {mooringPull} from '../../bench/demo-diorama/skiff.js';

const at = (x, z) => new THREE.Vector3(x, 0, z), rope = {scope: 5, stiffness: 1, damping: 1};

test('a mooring pulls towards its anchor when it is taut, and never pushes', () => {
  const pull = (bow, velocity) => mooringPull(bow, velocity, at(0, 0), rope, new THREE.Vector3()).toArray();
  assert.deepEqual(pull(at(4, 0), at(0, 0)), [0, 0, 0]);
  assert.deepEqual(pull(at(7, 0), at(0, 0)), [-2, 0, 0]);
  assert.deepEqual(pull(at(7, 0), at(-9, 0)).map(Math.abs), [0, 0, 0], 'coming back fast: the rope goes slack');
});

test('the skiff carries a closed exclusion hull and its credit', async () => {
  const file = await readFile(new URL('../../assets/diorama/skiff.glb', import.meta.url)), size = file.readUInt32LE(12), gltf = JSON.parse(file.subarray(20, 20 + size)), start = 28 + size;
  assert.match(gltf.asset.extras.author, /Lucky_Duck/);
  assert.match(gltf.asset.extras.license, /CC-BY-4\.0/);
  const {attributes: {POSITION}, indices} = gltf.meshes.find(({name}) => name === 'ExclusionHull').primitives[0];
  const from = index => { const a = gltf.accessors[index]; return {...a, offset: start + gltf.bufferViews[a.bufferView].byteOffset}; }, p = from(POSITION), t = from(indices), edges = new Map();
  const corner = i => { const v = file.readUInt16LE(t.offset + i * 2) * 12 + p.offset; return [0, 4, 8].map(o => file.readFloatLE(v + o).toFixed(5)).join(); };
  for (let i = 0; i < t.count; i += 3) {
    const c = [corner(i), corner(i + 1), corner(i + 2)];
    if (new Set(c).size < 3) continue;
    c.forEach((a, k) => { const b = c[(k + 1) % 3], key = a < b ? a + b : b + a; edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1)); });
  }
  assert.ok(edges.size > 500 && [...edges.values()].every(sum => sum === 0), 'every edge is shared by two faces turned the same way');
});
