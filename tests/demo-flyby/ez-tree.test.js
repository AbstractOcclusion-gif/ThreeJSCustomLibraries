import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {CROWN, treeTemplate} from '../../bench/demo-flyby/ez-tree.js';

function geometry(points, index) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute(
    'normal',
    new T.Float32BufferAttribute(
      points.flatMap(() => [0, 1, 0]),
      3,
    ),
  );
  g.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      points.flatMap(() => [1, 1]),
      2,
    ),
  );
  g.setIndex(index);
  return g;
}

test('the oak template is one unit tall, flags wood and leaves, and bakes the bark scale', () => {
  const trunk = geometry(
    [
      [0, 0, 0],
      [1, 0, 0],
      [0, 20, 0],
    ],
    [0, 1, 2],
  );
  // One leaf card, two units across, centred 10 units out and 40 up.
  const card = geometry(
    [
      [9, 39, 0],
      [11, 39, 0],
      [11, 41, 0],
      [9, 41, 0],
    ],
    [0, 1, 2, 0, 2, 3],
  );
  const tree = treeTemplate(trunk, card, {x: 1, y: 0.1});
  const {position, uv, color, leaf, sway} = tree.attributes;
  assert.equal(position.count, 7);
  assert.equal(tree.index.count, 9);
  // Wood first: red and blue differ, the bark scale is in the UVs, the foot does not sway.
  assert.notEqual(color.getX(0), color.getZ(0));
  assert.ok(Math.abs(uv.getY(0) - 0.1) < 1e-6);
  assert.equal(leaf.getX(0), 0);
  assert.equal(sway.getX(0), 0);
  // Leaves: flagged, white, and the card has grown about its centre by the crown spread.
  assert.equal(leaf.getX(3), 1);
  assert.equal(color.getX(3), color.getZ(3));
  const width = position.getX(4) - position.getX(3),
    tall = position.getY(5) - position.getY(4);
  assert.ok(Math.abs(tall * 41 - 2 * CROWN.spread) < 1e-4);
  assert.ok(width > 0);
  assert.ok(Math.abs((position.getY(3) + position.getY(5)) / 2 - 40 / 41) < 1e-5);
});

test('leaves that are not four-cornered cards are refused', () => {
  const trunk = geometry(
    [
      [0, 0, 0],
      [1, 0, 0],
      [0, 20, 0],
    ],
    [0, 1, 2],
  );
  assert.throws(() => treeTemplate(trunk, trunk, {x: 1, y: 1}), /four-cornered/);
});
