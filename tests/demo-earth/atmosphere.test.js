import test from 'node:test';
import assert from 'node:assert/strict';
import {DataUtils, HalfFloatType, Vector3} from 'three';
import {createAir, sunThrough, transmittance} from '../../bench/demo-earth/atmosphere.js';
import {planet} from '../../bench/demo-earth/planet-shader.js';

const full = transmittance(true),
  plain = transmittance();
const alpha = (row, column) => DataUtils.fromHalfFloat(full.image.data[4 * (row * full.image.width + column) + 3]);

test('ozone takes the orange and green of a low sun and hardly touches the blue', () => {
  assert.equal(full.type, HalfFloatType);
  const a = sunThrough(new Vector3(), plain, 0, 0.05),
    b = sunThrough(new Vector3(), full, 0, 0.05);
  assert.ok(b.x < 0.95 * a.x && b.y < 0.8 * a.y);
  const noon = [plain, full].map((t) => sunThrough(new Vector3(), t, 0, 1));
  assert.ok(Math.abs(noon[0].z - noon[1].z) < 0.01);
});

test('light scattered many times grows with the sun and outlives the direct beam', () => {
  const columns = [40, 60, 90, 150, 255].map((c) => alpha(0, c));
  for (let i = 1; i < columns.length; i++) assert.ok(columns[i] > columns[i - 1]);
  assert.ok(columns.at(-1) > 0.03 && columns.at(-1) < 0.1);
  // The sun has just set at sea level: no beam, still some light.
  const set = Math.floor((255 * (0.25 - 0.03)) / 1.25);
  assert.equal(full.image.data[4 * set], 0);
  assert.ok(alpha(0, set) > 0);
});

test('the switch swaps one texture and adds no sampler', () => {
  const u = {},
    air = createAir(u);
  assert.equal(u.airModel.value, 1);
  const first = u.optics.value;
  air.tweaks.full = false;
  air.update();
  assert.equal(u.airModel.value, 0);
  assert.notEqual(u.optics.value, first);
  air.tweaks.full = true;
  air.update();
  assert.equal(u.optics.value, first);
  air.dispose();
  assert.equal(planet.match(/texture2D\(optics/g).length, 1);
});
