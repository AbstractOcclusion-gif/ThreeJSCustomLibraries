import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coastMask, oceanGrid, OCEAN_SIDE} from '../../bench/demo-earth/coast/waterline.js';
import {buildShelf} from '../../bench/demo-earth/coast/shelf.js';
import {Shelves} from '../../bench/demo-earth/coast/stream.js';
import {GRID, SIDE, tile} from '../../bench/demo-earth/france/grid.js';
import {drawnHeight} from '../../bench/demo-earth/france/display.js';
import {bedAt} from '../../bench/demo-earth/living/bed.js';

const count = SIDE * SIDE;
const grid = (fn) => Float32Array.from({length: count}, (_, i) => fn(i % SIDE, Math.floor(i / SIDE)));
const water = [28, 87, 111, 255],
  sand = [229, 201, 178, 255];
function section() {
  const pixels = new Uint8Array(4 * count);
  const h = grid((x) => (x < 60 ? 0 : x < 64 ? 0.1 : x < 68 ? 2.3 : x < 73 ? 0.14 : 0));
  for (let i = 0; i < count; i++) pixels.set(i % SIDE < 64 ? sand : water, 4 * i);
  return {pixels, dem: {h, valid: new Uint8Array(count).fill(1), min: 0, max: 2.3}};
}
test('A flat beach keeps one foam front over sea-level noise with and without a mapped coast', () => {
  const {pixels, dem} = section();
  for (const ocean of [null, Uint8Array.from(dem.h, (_, i) => (i % SIDE >= 50 ? 1 : 0))]) {
    const mask = coastMask(dem, ocean, pixels, 3.56);
    assert.ok(mask.every((v, i) => v === (i % SIDE < 64 ? 2 : 1)));
    const result = buildShelf({span: 456, masks: {4: mask}, pixels, heights: dem.h});
    assert.equal(result.surface[65], 0);
    assert.equal(dem.h[65], Math.fround(2.3));
    assert.ok(result.surface[59] > 0.5 && result.surface[59] <= 0.65);
    assert.equal(result.surface[36], 0);
    assert.ok(result.distance[63] < 0 && result.distance[64] > 0);
    assert.equal(result.data[4 * 63], 0);
    assert.ok(result.data[4 * 64] > 0);
    const p = {
      z: 16,
      dem,
      view: {group: {visible: true}, shelf: result, coastDEM: {h: result.surface, valid: dem.valid}},
    };
    assert.equal(drawnHeight(p, 66 / GRID, 0.5), 0);
    assert.ok(drawnHeight(p, 60 / GRID, 0.5) > 0.1);
    const ground = (x) => drawnHeight(p, x / GRID, 0.5);
    const stream = {point: (lat, lon) => [p, lon / GRID, 0.5]};
    const basis = {normal: (x) => ({x: 1, y: Math.tan((x * Math.PI) / 180), z: 0})};
    const clearance = bedAt(ground, stream, null, basis);
    assert.ok(clearance(66, 0) < 0);
    assert.equal(clearance(60, 0), ground(60));
  }
});
test('Blue pools, a raised quay, missing height and a high cliff stay out of the swash', () => {
  const {pixels, dem} = section();
  const k = SIDE * 12;
  pixels.set(water, 4 * (k + 42));
  dem.h[k + 42] = 0.6;
  dem.valid[k + 75] = 0;
  dem.h[k + 74] = 6;
  dem.h[k + 76] = 1.7;
  pixels.set([117, 116, 112, 255], 4 * (k + 76));
  const mask = coastMask(dem, null, pixels, 3.5);
  assert.deepEqual(
    [42, 74, 75, 76].map((i) => mask[k + i]),
    [2, 2, 0, 2],
  );
});
test('Tiny negative Terrarium noise cannot create a bright shallow rectangle offshore', () => {
  const mask = new Uint8Array(count).fill(1),
    masks = {4: mask};
  const a = buildShelf({span: 456, masks});
  const b = buildShelf({span: 456, masks, soundings: new Float32Array(count).fill(0.04)});
  assert.deepEqual(a.data, b.data);
});
test('Ocean coverage reaches close Spain tiles before or after their elevation arrives', () => {
  const ocean = Uint8Array.from({length: OCEAN_SIDE ** 2}, (_, i) => (i % OCEAN_SIDE > 312 ? 1 : 0));
  const page = (z, x, y) => {
    const t = tile(z, x, y);
    return {...t, page: t.key, dem: section().dem, retrieved: {dem: 7}};
  };
  for (const early of [false, true]) {
    const base = page(14, 8321, 6100),
      p = page(16, 33286, 24401),
      east = page(16, 33287, 24401);
    const pages = new Map([[base.key, base]]);
    const s = new Shelves();
    const overlay = {key: base.key, map: {ocean}, retrieved: {map: 10}};
    if (early) s.changed(pages, overlay, 'map');
    pages.set(p.key, p);
    s.changed(pages, p, 'dem');
    if (!early) s.changed(pages, overlay, 'map');
    assert.equal(p.ocean[56], 0);
    assert.equal(p.ocean[57], 1);
    assert.equal(p.ocean[GRID], oceanGrid(ocean, east)[0]);
    assert.ok(s.pendingMasks.has(p.key));
  }
});
