import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createSurfSpray} from '../../src/particles/water/index.js';
import {placeEmitters} from '../../src/particles/water/surf-spray.js';

test('surf spray emitters sit only where waves break, and none on a coast without shallows', () => {
  const width = 8, half = 40, data = new Float32Array(width * width * 4);
  for (let k = 0; k < width * width; k++) data[k * 4] = k % width === 3 ? 1.5 : 50;   // one shallow column
  const out = placeEmitters({data, width}, new THREE.Vector2(100, -20), half, 200);
  assert.equal(out.length, 800);
  for (let i = 0; i < 200; i++) {
    assert.ok(out[i * 4] >= 90 && out[i * 4] <= 100, `x ${out[i * 4]}`);
    assert.ok(out[i * 4 + 1] >= -60 && out[i * 4 + 1] <= 20, `z ${out[i * 4 + 1]}`);
  }
  assert.equal(placeEmitters({data: data.fill(50), width}, new THREE.Vector2(), half, 200).length, 0);
});

test('surf spray refuses an ocean without a baked shore', () => {
  assert.throws(() => createSurfSpray({THREE, scene: new THREE.Scene(), surface: {uniforms: {tShore: {value: null}}, glsl: ''}, depth: {}, lighting: {}}), /setShore/);
});
