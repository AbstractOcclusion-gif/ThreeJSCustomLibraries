import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createSurfSpray} from '../../src/particles/water/index.js';
import {placeEmitters, splitEmitters} from '../../src/particles/water/surf-spray.js';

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

test('open spray needs no shore: its emitters are shares of a square round the camera', () => {
  const lighting = {uSunCol: {value: new THREE.Vector3()}, uFxAmbient: {value: new THREE.Vector3()}};
  const spray = createSurfSpray({THREE, scene: new THREE.Scene(), surface: {uniforms: {}, glsl: ''}, depth: {uniforms: {}, glsl: ''},
    lighting, count: 50, open: true, settings: {pace: 2}});
  const [block] = spray.mesh.children, emitters = block.geometry.attributes.aEmit.array;
  assert.equal(spray.mesh.children.length, 1);
  assert.equal(emitters.length, 200);
  assert.ok(emitters.every((x) => x >= 0 && x < 1));
  assert.equal(block.material.uniforms.uSpray.value.w, 2);
  spray.dispose();
});

test('shore emitters are split into blocks that keep every one of them inside their circle', () => {
  const all = new Float32Array(Array.from({length: 1200}, (_, i) => (i * 37.7) % 211 - 105));
  const blocks = splitEmitters(all), rows = list => Array.from({length: list.length / 4}, (_, i) => list.slice(i * 4, i * 4 + 4).join()).sort();
  assert.ok(blocks.length > 1);
  assert.deepEqual(blocks.flatMap(block => rows(block.emitters)).sort(), rows(all));
  for (const {emitters, x, z, radius} of blocks) for (let i = 0; i < emitters.length; i += 4) assert.ok(Math.hypot(emitters[i] - x, emitters[i + 1] - z) <= radius + 1e-3);
});
