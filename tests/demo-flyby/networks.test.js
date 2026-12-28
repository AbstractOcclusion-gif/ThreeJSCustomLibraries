import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import pack from '../../bench/demo-flyby/assets/networks.json' with {type: 'json'};
import {BAY, SOUTH} from '../../bench/demo-flyby/coast.js';
import {FIELD, createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {GRADE, gradeRoads} from '../../bench/demo-flyby/road-grade.js';
import {LEVEL} from '../../bench/demo-flyby/road-surface.js';
import {createBridges} from '../../bench/demo-flyby/bridges.js';
import {createWalls} from '../../bench/demo-flyby/walls.js';

const packed = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/networks.gz', import.meta.url)));
const field = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length);
const sample = createRoadSampler(field);

test('every bay texel near a road names a surveyed kind and a segment within reach', () => {
  const {size} = FIELD;
  assert.equal(field.byteLength, size * size * (FIELD.segment + FIELD.kind));
  const kinds = new Uint8Array(field, size * size * FIELD.segment);
  const levels = Object.values(LEVEL);
  let near = 0,
    paved = 0,
    rail = 0;
  for (let j = 3; j < size; j += 7)
    for (let i = 3; i < size; i += 7) {
      const id = kinds[(j * size + i) * FIELD.kind];
      const x = ((i + 0.5) / size - 0.5) * BAY,
        z = ((j + 0.5) / size - 0.5) * BAY + SOUTH;
      const road = {};
      if (!sample(x, z, road) || !id) continue;
      assert.ok(id < pack.kinds.length);
      // The bake keeps a segment whose centreline passes within 14 m of the
      // texel. A wider neighbour may win, but only by being nearer its edge.
      assert.ok(road.distance - road.half < 14, `edge ${road.distance - road.half} m from its texel`);
      assert.ok(road.half > 0.5 && road.half < 6 && levels.includes(road.level));
      near++;
      if (road.distance < road.half) road.rail ? rail++ : paved++;
    }
  assert.ok(near > 10000 && paved > 1000 && rail > 50, `${near} ${paved} ${rail}`);
  // Open sea north-east of the harbour.
  assert.equal(sample(3000, -2500, {}), false);
});

test('a span over a ravine stands on piers and a span on flat ground is solid', () => {
  const boxes = [];
  const buildings = {box: (...args) => boxes.push(args)};
  const ravine = {heightAt: (x) => (Math.abs(x) < 20 ? -10 : 5)};
  const spans = [{kind: 'road', width: 5, level: LEVEL.marked, points: [[-32, 0], [32, 0]]}];
  const high = createBridges(spans, ravine, {}, '', buildings);
  const y = high.mesh.geometry.attributes.position;
  let top = -Infinity,
    low = Infinity;
  for (let i = 0; i < y.count; i++) {
    top = Math.max(top, y.getY(i));
    low = Math.min(low, y.getY(i));
  }
  // Level deck with its parapet, and piers reaching the ravine floor.
  assert.ok(top > 5.9 && top < 6.3 && low < -10);
  const decks = boxes.filter(([, , , length]) => length > 2),
    piers = boxes.filter(([, , , length]) => length <= 2);
  assert.ok(piers.length >= 1 && decks.length >= 4);
  // Over the ravine the deck's obstacle starts at its soffit, so there is room to fly under.
  assert.ok(decks.some(([x, , bottom]) => Math.abs(x) < 16 && bottom > 4));
  boxes.length = 0;
  const flat = createBridges(spans, {heightAt: () => 5}, {}, '', buildings);
  assert.ok(boxes.length >= 4 && boxes.every(([, , bottom]) => bottom < 5));
  for (const item of [high, flat]) item.dispose();
});

test('a graded road is level across its width and trees keep clear of it', () => {
  // A hillside rising 0.4 m per metre to the east, with a 6 m road running north along x = 0.
  const world = {heightAt: (x) => 0.4 * x, canopy: () => 1};
  const road = (x, z, out) => Object.assign(out, {distance: Math.abs(x), half: 3, x: 0, z}) && true;
  gradeRoads(world, road);
  for (const x of [-3, -1.5, 0, 2, 3, 3 + GRADE.verge]) assert.ok(Math.abs(world.heightAt(x, 5)) < 1e-3);
  const far = 3 + GRADE.verge + GRADE.shoulder;
  assert.equal(world.heightAt(far, 5), 0.4 * far);
  const mid = world.heightAt(far - 1, 5);
  assert.ok(mid > 0 && mid < 0.4 * (far - 1));
  // Coarse far rings keep the surveyed relief.
  assert.equal(world.heightAt(1, 5, GRADE.maxCell * 2), 0.4);
  assert.equal(world.canopy(3 + GRADE.treeGap - 0.1, 0), 0);
  assert.equal(world.canopy(3 + GRADE.treeGap + 0.1, 0), 1);
});

test('walls follow the ground, keep a plausible height and every surveyed kind builds', () => {
  const world = {heightAt: (x) => 10 + 0.1 * x};
  const height = (runs) => {
    const batch = createWalls(runs, world, {}, '');
    const y = batch.mesh.geometry.attributes.position;
    let top = -Infinity,
      low = Infinity;
    for (let i = 0; i < y.count; i++) {
      top = Math.max(top, y.getY(i));
      low = Math.min(low, y.getY(i));
    }
    batch.dispose();
    return {top, low, count: y.count};
  };
  // Surveyed 3 m above the ground along a 40 m run that climbs 4 m.
  const surveyed = height([{kind: 'retaining', points: [[0, 0, 13], [40, 0, 17]]}]);
  assert.ok(Math.abs(surveyed.top - 17) < 1e-3 && surveyed.low < 10 && surveyed.count > 100);
  // A top far above the terrain is capped, and a missing one gets the typical height.
  assert.ok(height([{kind: 'retaining', points: [[0, 0, 60], [10, 0, 60]]}]).top <= 11 + 4 + 1e-3);
  assert.ok(height([{kind: 'wall', points: [[0, 0, null], [10, 0, null]]}]).top > 11);
  // A quay face reaches below sea level.
  assert.ok(height([{kind: 'quay', points: [[0, 0, 11], [10, 0, 11]]}]).low <= -1.5);
  assert.ok(pack.walls.length > 100 && height(pack.walls.slice(0, 40)).count > 0);
  assert.throws(() => createWalls([{kind: 'moat', points: [[0, 0, 1], [5, 0, 1]]}], world, {}, ''), /Unknown wall kind/);
});

test('a graded road rides a smoothed relief, not every ripple of the survey grid', () => {
  // A hillside with a 0.6 m ripple every 16 m along a road that runs north along x = 0.
  const ripple = (x, z) => 0.2 * x + 0.6 * Math.sin((z * Math.PI) / 8);
  const world = {heightAt: ripple, canopy: () => 1};
  gradeRoads(world, (x, z, out) => Object.assign(out, {distance: Math.abs(x), half: 3, x: 0, z}) && true);
  let raw = 0,
    graded = 0;
  for (let z = 100; z < 200; z += 2) {
    raw = Math.max(raw, Math.abs(ripple(0, z + 2) - 2 * ripple(0, z) + ripple(0, z - 2)));
    graded = Math.max(graded, Math.abs(world.heightAt(0, z + 2) - 2 * world.heightAt(0, z) + world.heightAt(0, z - 2)));
  }
  assert.ok(graded < raw / 4, `${graded} against ${raw}`);
});
