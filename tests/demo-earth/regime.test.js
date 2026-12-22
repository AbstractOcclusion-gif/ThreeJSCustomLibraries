import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {classify, encodeRegime, nameRegime} from '../../bench/demo-earth/weather/regime.js';

const calmSea = {low: 0.9, rain: 0, surface: [5, 0], aloft: [6, 0], sea: true};
const name = (change) => nameRegime(classify({...calmSea, ...change}));

test('archived conditions choose the expected cloud arrangement', () => {
  assert.equal(name({}), 'Closed cells');
  assert.equal(name({low: 0.5, rain: 0.2}), 'Open cells');
  assert.equal(name({low: 0.35, surface: [8, 0], aloft: [13, 0], sea: false}), 'Cloud streets');
  assert.equal(name({rain: 3}), 'Rain band');
  assert.equal(name({low: 0.3}), 'Scattered cumulus');
  assert.notEqual(name({sea: false}), 'Closed cells');
});

test('opposite winds store the same street axis', () => {
  const up = new Vector3(0.6, 0.5, 0.62).normalize(),
    code = (s) =>
      encodeRegime(
        classify({low: 0.35, rain: 0, sea: false, surface: [6 * s, 5 * s], aloft: [10 * s, 9 * s]}),
        up,
      );
  assert.deepEqual(code(1), code(-1));
  assert.ok(Math.hypot(code(1)[0] - 128, code(1)[1] - 128) > 60);
});
