import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import pack from '../../bench/demo-flyby/assets/networks.json' with {type: 'json'};
import {BAY, SOUTH} from '../../bench/demo-flyby/coast.js';
import {FIELD, roadAt} from '../../bench/demo-flyby/networks.js';
import {LEVEL} from '../../bench/demo-flyby/road-surface.js';
import {createBridges} from '../../bench/demo-flyby/bridges.js';

const packed = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/networks.gz', import.meta.url)));
const field = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length);

test('every bay texel near a road names a surveyed kind and a segment within reach', () => {
  const {size} = FIELD;
  assert.equal(field.byteLength, size * size * 5);
  const kinds = new Uint8Array(field, size * size * 4);
  const levels = Object.values(LEVEL);
  let near = 0,
    paved = 0,
    rail = 0;
  for (let j = 3; j < size; j += 7)
    for (let i = 3; i < size; i += 7) {
      const id = kinds[j * size + i];
      const x = ((i + 0.5) / size - 0.5) * BAY,
        z = ((j + 0.5) / size - 0.5) * BAY + SOUTH;
      const road = roadAt(field, x, z);
      if (!id) continue;
      assert.ok(id < pack.kinds.length);
      // The bake keeps a segment whose centreline passes within 14 m of the
      // texel. A wider neighbour may win, but only by being nearer its edge.
      assert.ok(road && road.distance - road.half < 14, `edge ${road?.distance - road?.half} m from its texel`);
      assert.ok(road.half > 0.5 && road.half < 6 && levels.includes(road.level));
      near++;
      if (road.distance < road.half) road.rail ? rail++ : paved++;
    }
  assert.ok(near > 10000 && paved > 1000 && rail > 50, `${near} ${paved} ${rail}`);
  // Open sea north-east of the harbour.
  assert.equal(roadAt(field, 3000, -2500), null);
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
