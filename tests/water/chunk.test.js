import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWaterChunks, proceduralSky} from '../../src/water/index.js';

const setup = caustics => createWaterChunks({renderer: {}, sky: proceduralSky(), ocean: {fft: {}, caustics, depthTexture: null, waterDistanceTexture: null, uniforms: {uScatterAmbient: {value: new THREE.Color(.3, .3, .3)}}}});

test('a chunk puts its level where its fill says, and lies still when it is full', () => {
  const chunks = setup(), chunk = chunks.add({position: [0, 10, 0], size: [4, 2, 4], fill: .5}), {uLevel, uWaves} = chunk.mesh.material.uniforms;
  assert.equal(uLevel.value, 10);
  chunk.apply({fill: .75});
  assert.equal(uLevel.value, 10.5);
  assert.ok(uWaves.value > 0);
  chunk.apply({fill: 1});
  assert.equal(uWaves.value, 0);
  assert.ok(uLevel.value > 1000);
  chunk.apply({fill: 0});
  assert.equal(chunk.mesh.visible, false);
  chunk.dispose();
  assert.equal(chunks.chunks.length, 0);
  chunks.dispose();
});

test('a wrong setting is refused and leaves the chunk as it was', () => {
  const chunks = setup(), chunk = chunks.add();
  for (const wrong of [{shape: 'cone'}, {size: [1, 0, 1]}, {fill: 2}, {top: 'lake'}, {waterType: 'Lava'}, {shaftLength: 0}, {godSteps: 0}]) assert.throws(() => chunk.apply(wrong), RangeError);
  assert.equal(chunk.settings.shape, 'box');
  assert.throws(() => createWaterChunks({}), /need a renderer/);
  chunks.dispose();
});

test('beams are only drawn for a chunk under the ocean, and only while it has some', () => {
  const chunks = setup({uniforms: {}, glsl: ''}), chunk = chunks.add({top: 'sea', position: [0, 2, 5]});
  assert.equal(chunk.beams.visible, true);
  assert.deepEqual(chunk.beams.position.toArray(), [0, 2, 5]);
  assert.equal(chunk.apply({godRays: 0}).beams.visible, false);
  assert.equal(chunk.apply({godRays: .1, top: 'own'}).beams.visible, false);
  assert.equal(setup().add({top: 'sea'}).beams.visible, false);   // an ocean without caustics has none
  chunks.dispose();
});
