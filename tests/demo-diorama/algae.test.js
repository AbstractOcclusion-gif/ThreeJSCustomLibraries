import test from 'node:test';
import assert from 'node:assert/strict';
import {ribbonTuft, sow} from '../../bench/demo-diorama/algae.js';
import {ALGAE} from '../../bench/demo-diorama/layout.js';

const area = {minX: -10, maxX: 10, minZ: -10, maxZ: 10}, {posidonia, wrack} = ALGAE.kinds;
// Smooth sand on the left, broken rock on the right, both 4 m down.
const ground = (x, z) => x < 0 ? -4 : -4 + (Math.sin(x * 5) + Math.sin(z * 5)) * .25;

test('posidonia grows on sand and wrack on rock, in the water they ask for', () => {
  const meadow = sow(posidonia, ground, area, 1), rocks = sow(wrack, ground, area, 2);
  assert.ok(meadow.length > 100 && rocks.length > 50);
  assert.ok(meadow.filter(({x}) => x < 0).length > meadow.length * .9);
  assert.ok(rocks.every(({x}) => x > -ALGAE.ground.reach));
  assert.equal(sow(posidonia, () => -.5, area, 1).length, 0, 'too shallow');
});

test('a tuft bends from the root up and has a lighter far mesh', () => {
  const [near, far] = ribbonTuft(posidonia.ribbons, [0, 0, .25, 1]);
  assert.ok(far.index.count < near.index.count / 2);
  const {position, bendWeight} = near.attributes;
  for (let i = 0; i < position.count; i++) assert.equal(bendWeight.getX(i) === 0, position.getY(i) === 0);
});
