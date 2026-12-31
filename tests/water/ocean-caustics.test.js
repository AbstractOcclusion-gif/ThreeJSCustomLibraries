import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createOceanCaustics, OCEAN_CAUSTIC_DEFAULTS as D} from '../../src/water/ocean/caustics.js';

test('the caustics cover more from afar, up to a limit, hold their size through small moves and slide by whole cells', () => {
  const renderer = {setRenderTarget() {}, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, clear() {}, render() {}, setClearColor() {},
    getClearColor: color => color, getClearAlpha: () => 1, getScissorTest: () => false, setScissorTest() {}, getViewport: v => v, setViewport() {}, getScissor: v => v, setScissor() {}};
  const caustics = createOceanCaustics({renderer, uniforms: {}, defines: {}}, {value: new THREE.Vector3(.3, .8, .2)}, {});
  const {uCausticHalf: half, uCausticCenter: {value: centre}} = caustics.uniforms, target = new THREE.Vector3(3.3, 0, -7.7);
  const from = distance => { caustics.update(target, new THREE.Vector3(3.3, distance, -7.7)); return half.value; };
  assert.equal(from(5), D.halfSize);
  assert.equal(from(60), 60 * D.reach);
  assert.equal(from(62), 60 * D.reach, 'a small move');
  assert.equal(from(5000), D.farthestHalfSize);
  caustics.update(target);
  assert.equal(half.value, D.halfSize, 'no eye given');
  assert.deepEqual([centre.x, centre.y], [target.x, target.z]);
  const cell = 2 * D.halfSize / D.gridSegments, start = centre.clone();
  target.x += 2.9 * cell; target.z -= .3 * cell;
  caustics.update(target);
  assert.ok(Math.abs(centre.x - start.x - 3 * cell) < 1e-9 && centre.y === start.y);
  caustics.dispose();
});
