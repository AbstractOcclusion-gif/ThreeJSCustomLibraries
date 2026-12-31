import test from 'node:test';
import assert from 'node:assert/strict';
import {createStormSea, STORM_GLSL, STORM_SEA} from '../../src/water/ocean/storm-sea.js';
import {createSurfUniforms} from '../../src/water/ocean/surf-waves.js';
import {FFT_SAMPLE_GLSL} from '../../src/water/ocean/fft.js';

test('storm waves wait for a high sea, grow with it and run before the wind', () => {
  const u = createSurfUniforms(),
    storm = createStormSea(u);
  storm.update(STORM_SEA.from, 0, 1);
  assert.equal(u.uSurfActive.value, 0);
  storm.update((STORM_SEA.from + STORM_SEA.full) / 2, 0, 1);
  const half = u.uSurfAmplitude.value;
  storm.update(STORM_SEA.full, Math.PI / 2, 1);
  assert.equal(u.uSurfActive.value, 1);
  assert.ok(half > 0 && u.uSurfAmplitude.value > half);
  assert.ok(Math.abs(u.uSurfWindDirXZ.value.y - 1) < 1e-9);
});

test('they are compiled only into an ocean that asks for them', () => {
  assert.ok(FFT_SAMPLE_GLSL.includes('#ifdef OCEAN_STORM\n' + STORM_GLSL + '\n#else'));
  assert.ok(!/undefined|NaN/.test(STORM_GLSL));
});
