import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createLiquidMetal, LIQUID_METAL_DEFAULTS, LIQUID_METAL_FIELDS} from '../../src/liquid-metal/index.js';

test('every setting has a field, and its default is inside it', () => {
  assert.deepEqual(Object.keys(LIQUID_METAL_DEFAULTS).sort(), Object.keys(LIQUID_METAL_FIELDS).sort());
  createLiquidMetal(LIQUID_METAL_DEFAULTS).dispose();
});
test('wrong settings are refused by name', () => {
  assert.throws(() => createLiquidMetal({swell: 9}), /swell/);
  assert.throws(() => createLiquidMetal({colour: 1}), /colour/);
  assert.throws(() => createLiquidMetal({radius: 0}), /radius/);
  assert.throws(() => createLiquidMetal({detail: [96, 2]}), /detail/);
  const light = createLiquidMetal({detail: [96, 64]});
  assert.equal(light.mesh.geometry.parameters.widthSegments, 96);
  light.dispose();
});
test('a ring grows old and is forgotten, a magnet eases in', () => {
  const metal = createLiquidMetal(), {uRipples, uRippleStrength, uMagnets} = metal.mesh.material.uniforms;
  metal.ripple(new Vector3(0, 0, 5));
  metal.setMagnet(1, new Vector3(3, 0, 0), 1);
  metal.update(.1);
  assert.deepEqual(uRipples.value[0].toArray().map(v => +v.toFixed(3)), [0, 0, 1, .1]);
  assert.ok(uMagnets.value[1].w > 0 && uMagnets.value[1].w < 1);
  for (let i = 0; i < 100; i++) metal.update(.1);
  assert.equal(uRippleStrength.value[0], 0);
  assert.ok(uMagnets.value[1].w > .99);
  metal.touch(2, new Vector3(0, 4, 0), .5);
  metal.touch(2, new Vector3(0, 4, 0), .2);
  const {uTouches} = metal.mesh.material.uniforms;
  assert.deepEqual(uTouches.value[2].toArray(), [0, 1, 0, .5]);
  metal.update(1);
  assert.equal(uTouches.value[2].w, 0);
  assert.throws(() => metal.touch(12, new Vector3(1, 0, 0)), /touched/);
  assert.throws(() => metal.setMagnet(9, new Vector3(1, 0, 0), 1), /magnets/);
  metal.dispose();
});
