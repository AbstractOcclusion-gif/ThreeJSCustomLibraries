import test from 'node:test';
import assert from 'node:assert/strict';
import {createOceanShore, packDirection} from '../../src/water/ocean/bed.js';

test('a shore refuses ground with holes, which would make holes in its waves', () => {
  const shore = createOceanShore({extensions: {has: () => false}}), settings = {resolution: 16};
  const beach = x => x * .1;
  assert.doesNotThrow(() => shore.bake(beach, 0, 0, 10, settings));
  for (const hole of [-Infinity, NaN]) assert.throws(() => shore.bake((x, z) => x > 8 && z > 8 ? hole : beach(x), 0, 0, 10, settings), /finite height/);
});

test('the way to the shore survives its packing into one float, and is where the ground rises', () => {
  const unpack = packed => [packed % 4096, Math.floor(packed / 4096)].map(step => step / 4095 * 2 - 1);
  for (let i = 0; i < 360; i++) {
    const way = [Math.cos(i * Math.PI / 180), Math.sin(i * Math.PI / 180)], back = unpack(Math.fround(packDirection(...way)));
    assert.ok(Math.hypot(back[0] - way[0], back[1] - way[1]) < 5e-4, `${i} degrees`);
  }
  const shore = createOceanShore({extensions: {has: () => false}});
  shore.bake((x, z) => x * .1 + z * .1, 0, 0, 10, {resolution: 16});
  const [x, z] = unpack(shore.uniforms.tShore.value.image.data[(3 * 16 + 3) * 4 + 2]);
  assert.ok(Math.abs(Math.hypot(x, z) - 1) < 1e-3 && x > .6 && z > .6, `${x}, ${z}`);
});
