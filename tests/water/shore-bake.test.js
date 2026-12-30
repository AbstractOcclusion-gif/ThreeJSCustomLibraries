import test from 'node:test';
import assert from 'node:assert/strict';
import {createOceanShore} from '../../src/water/ocean/bed.js';

test('a shore refuses ground with holes, which would make holes in its waves', () => {
  const shore = createOceanShore({extensions: {has: () => false}}), settings = {resolution: 16};
  const beach = x => x * .1;
  assert.doesNotThrow(() => shore.bake(beach, 0, 0, 10, settings));
  for (const hole of [-Infinity, NaN]) assert.throws(() => shore.bake((x, z) => x > 8 && z > 8 ? hole : beach(x), 0, 0, 10, settings), /finite height/);
});
