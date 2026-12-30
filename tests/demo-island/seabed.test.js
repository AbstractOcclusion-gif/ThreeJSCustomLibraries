import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeabed, createSeabedMesh} from '../../bench/demo-island/seabed.js';
import {SEABED} from '../../bench/demo-island/layout.js';

test('the sand stays under the shelf, then falls to the deep, and its mesh lies on it', () => {
  const heightAt = createSeabed(100, SEABED), near = (value, depth) => assert.ok(Math.abs(value + depth) <= SEABED.swell, `${value} is not near -${depth}`);
  near(heightAt(50, 0), SEABED.depth);
  near(heightAt(0, SEABED.outer * 100), SEABED.deep);
  assert.ok(heightAt(150, 0) < heightAt(100, 0));
  const {position} = createSeabedMesh(100, heightAt, SEABED).geometry.attributes;
  for (const i of [0, 777, position.count - 1]) assert.ok(Math.abs(position.getY(i) - heightAt(position.getX(i), position.getZ(i))) < 1e-4);
});
