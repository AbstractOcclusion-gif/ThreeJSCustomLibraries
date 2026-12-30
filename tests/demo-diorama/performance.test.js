import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {createCascadeFitter, SUN_SHADOW_DEFAULTS} from '../../src/lighting/index.js';
import {OceanClipmap, SIM_WINDOW_DEFAULTS} from '../../src/water/index.js';
import {coastShadowView} from '../../bench/demo-diorama/coast-shadows.js';
import {BLOCK, LIGHT, MESH, SURFACE} from '../../bench/demo-diorama/layout.js';

// Read the authored coast's position bounds without decoding its textures.
const file = await readFile(new URL('../../assets/diorama/coast.glb', import.meta.url));
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
const positions = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
const world = point => new THREE.Vector3(...point).sub(new THREE.Vector3(0, MESH.level, 0)).multiplyScalar(MESH.scale);
const bounds = new THREE.Box3(world(positions.min), world(positions.max));

test('one shadow tile covers the coast even at grazing sun angles', () => {
  const view = coastShadowView(bounds, LIGHT.shadowBlend), light = new THREE.OrthographicCamera();
  const fitter = createCascadeFitter(), {resolution, reach} = SUN_SHADOW_DEFAULTS;
  for (const direction of [[0, 1, 0], [1, .01, 0], [-.3, .7, .5], [1, .1, -1]]) {
    fitter.fit(light, view, view.near, view.far, new THREE.Vector3(...direction).normalize(), resolution, reach);
    for (const x of ['min', 'max']) for (const y of ['min', 'max']) for (const z of ['min', 'max']) {
      const p = new THREE.Vector3(bounds[x].x, bounds[y].y, bounds[z].z).project(light);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 1 - 2 * LIGHT.shadowBlend);
      assert.ok(Math.abs(p.z) < 1);
    }
  }
});

test('the entire water block stays inside the wake fade and the three ocean rings', () => {
  const size = bounds.getSize(new THREE.Vector3());
  const half = Math.max(size.x * BLOCK.halfX / 2, size.z * (BLOCK.front - BLOCK.back) / 4);
  const {wake} = SURFACE, cell = 2 * wake.halfSizeMeters / wake.resolution;
  assert.ok(half + (wake.edgeFadeTexels + .5) * cell < wake.halfSizeMeters);
  const speed = settings => 2 * settings.halfSizeMeters / settings.resolution * Math.sqrt(settings.waveSpeed);
  assert.ok(Math.abs(speed(wake) - speed(SIM_WINDOW_DEFAULTS)) < 1e-8);
  const rings = new OceanClipmap(new THREE.Group(), new THREE.ShaderMaterial(), SURFACE.clipmap);
  assert.equal(rings.levelCount, 3);
  assert.ok(rings.gridResolution * rings.levels.at(-1).cellSize / 2 > half);
  rings.dispose();
});
