import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createMeshHeights} from '../../src/terrain/index.js';

test('mesh heights follow the highest surface of a moved and scaled mesh', () => {
  const group = new THREE.Group(), slope = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 4, 4).rotateX(-Math.PI / 2)), roof = new THREE.Mesh(new THREE.BoxGeometry(.5, .1, .5));
  const position = slope.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, position.getX(i) * .5);
  roof.position.set(-.5, 1, -.5);
  group.add(slope, roof); group.scale.setScalar(10); group.position.set(100, 3, 0);
  const {heightAt, bounds} = createMeshHeights(group, {cell: .25});
  assert.ok(Math.abs(heightAt(104, 5) - (3 + 4 * .5)) < 1e-3);
  assert.ok(Math.abs(heightAt(95, -5) - (3 + 10.5)) < 1e-3, 'the roof hides the slope under it');
  assert.equal(heightAt(0, 0), -Infinity);
  assert.equal(Math.round(bounds.max.x), 110);
  assert.equal(createMeshHeights(group, {cell: .25, outside: -7}).heightAt(0, 0), -7);
  assert.throws(() => createMeshHeights(group, {cell: 0}), RangeError);
  assert.throws(() => createMeshHeights(new THREE.Group(), {cell: 1}), /need a mesh/);
});
