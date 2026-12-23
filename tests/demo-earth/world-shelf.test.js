import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {coastMask, buildShelf, MAX_DEPTH, shelfDepth} from '../../bench/demo-earth/coast/shelf.js';
import {Shelves} from '../../bench/demo-earth/coast/stream.js';
import {GRID, SIDE, tile} from '../../bench/demo-earth/france/grid.js';
import {terrain, inherit} from '../../bench/demo-earth/france/world.js';
import {bedAt} from '../../bench/demo-earth/living/bed.js';

const size = SIDE ** 2;
const beach = (from) => Uint8Array.from({length: size}, (_, i) => (i % SIDE >= from ? 1 : 2));
const photo = (colour) => Uint8Array.from({length: size * 4}, (_, i) => colour[i % 4]);
function bake(mask, pixels, soundings) {
  const masks = [];
  masks[4] = mask;
  return buildShelf({span: GRID * 4, masks, pixels, soundings});
}

test('World shelf keeps dry land, missing pixels, white surf and invalid elevations intact', () => {
  const mask = beach(40);
  mask[55 * SIDE + 57] = 0;
  const plain = bake(mask);
  assert.deepEqual(bake(mask, photo([255, 255, 255, 255])).data, plain.data);
  assert.deepEqual(bake(mask, photo([12, 90, 120, 0])).data, plain.data);
  const clear = bake(mask, photo([18, 111, 125, 255]));
  assert.ok(clear.supported > 4000);
  for (let i = 0; i < size; i++) {
    if (mask[i] !== 1) assert.equal(clear.data[4 * i], 0);
    else assert.ok(clear.data[4 * i] > 0);
  }
  assert.ok(shelfDepth(clear.data, SIDE, 60.5, 60) < shelfDepth(plain.data, SIDE, 60.5, 60) - 4);
  assert.equal(shelfDepth(clear.data, SIDE, 39.9, 45), 0);
  assert.equal(shelfDepth(clear.data, SIDE, 56.9, 55), 0);
});
test('Joined distance crosses a wet-only tile and shared samples agree down the full edge', () => {
  const a = beach(121),
    b = beach(0);
  const left = buildShelf({span: GRID * 4, masks: {4: a, 5: b}, pixels: photo([16, 121, 161, 255])});
  const right = buildShelf({span: GRID * 4, masks: {3: a, 4: b}});
  for (let j = 0; j < SIDE; j++) {
    const i = j * SIDE;
    assert.equal(left.distance[i + GRID], right.distance[i]);
    assert.equal(left.data[4 * (i + GRID)], right.data[4 * i]);
    assert.equal(right.distance[i], 30);
    assert.equal(right.distance[i + 1], 34);
  }
  assert.equal(bake(b).near, 0);
});
test('Native depth survives Terrarium, child refinement and world contacts without lowering the water plane', () => {
  const pixels = Uint8Array.from({length: 256 * 256 * 4}, (_, i) => [127, 244, 0, 255][i % 4]);
  const region = terrain(pixels),
    fine = inherit({x: 1, y: 2}, region);
  assert.equal(region.max, 0);
  assert.equal(fine.min, 0);
  assert.equal(fine.soundings[500], 12);
  const mask = coastMask(fine),
    shelf = bake(mask, null, fine.soundings);
  const row = {shelf, view: {group: {visible: true}}};
  const stream = {point: () => [row, 0.51, 0.52]};
  const basis = {normal: () => ({x: 1, y: 0, z: 0})};
  const bed = bedAt(() => 0, stream, null, basis);
  assert.ok(Math.abs(bed(0, 0) + 12) < MAX_DEPTH / 255);
  row.view.group.visible = false;
  assert.equal(bed(0, 0), -2);
});
test('Terrain from the real bay pack enters the streamed carve without coordinate exceptions', () => {
  const pair = gunzipSync(readFileSync('bench/demo-flyby/assets/surf.gz'));
  let both = 0;
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 7; x++) {
      const mask = Uint8Array.from({length: size}, (_, i) =>
        pair[4 * (1024 ** 2 + (GRID * y + Math.floor(i / SIDE)) * 1024 + GRID * x + (i % SIDE))] > 32 ? 1 : 2,
      );
      if (!mask.includes(1) || !mask.includes(2)) continue;
      const shelf = bake(mask);
      assert.ok(shelf.near > 0);
      assert.equal(shelf.wet, mask.filter((v) => v === 1).length);
      both++;
    }
  assert.ok(both > 5);
});
test('Coast jobs handle a late neighbour across the date line, cache hits and eviction during baking', () => {
  const mk = (x, h) => {
    const p = tile(14, x, 6000);
    return {
      ...p,
      page: p.key,
      retrieved: {dem: 7},
      dem: {min: h, max: h, h: new Float32Array(size).fill(h), valid: new Uint8Array(size).fill(1)},
    };
  };
  const a = mk(16383, 0),
    b = mk(0, 3);
  const pages = new Map([[a.page, a]]);
  let job;
  const s = {
    pages,
    stats: {shelfHits: 0},
    serial: 0,
    jobs: new Map(),
    worker: {postMessage: (m) => (job = m)},
  };
  const q = new Shelves();
  q.changed(pages, a, 'dem');
  q.run(s);
  assert.equal(job, undefined);
  pages.set(b.page, b);
  q.changed(pages, b, 'dem');
  q.run(s);
  assert.equal(job.t.masks[5][0], 2);
  const result = buildShelf(job.t);
  s.jobs.get(job.ticket).resolve(result);
  assert.ok(a.shelf.near);
  const other = mk(a.x, 0);
  pages.set(a.page, other);
  q.changed(pages, other, 'dem');
  q.run(s);
  assert.equal(other.shelf, result);
  assert.equal(s.stats.shelfHits, 1);
  other.retrieved.rgb = 23;
  q.changed(pages, other, 'rgb');
  q.run(s);
  pages.delete(other.page);
  s.jobs.get(job.ticket).resolve({near: 100});
  assert.equal(other.shelf, result);
  q.clear();
  assert.equal(q.cache.size, 0);
});
test('Ocean polygons recover flat islands without flooding higher land or treating a lake as the sea', async () => {
  const {oceanMask} = await import('../../bench/demo-earth/france/banks.js');
  const box = (a, b) => [
    {x: a, y: a},
    {x: a, y: b},
    {x: b, y: b},
    {x: b, y: a},
    {x: a, y: a},
  ];
  const layer = (name) => ({
    length: 1,
    feature: () => ({
      type: 3,
      extent: 128,
      properties: {class: name},
      loadGeometry: () => [box(0, 128), box(52, 76)],
    }),
  });
  assert.equal(oceanMask(layer('lake'), SIDE), null);
  const ocean = oceanMask(layer('ocean'), SIDE);
  const dem = {h: new Float32Array(size), valid: new Uint8Array(size).fill(1)};
  dem.h[20] = 5;
  const mask = coastMask(dem, ocean);
  assert.equal(mask[20], 2);
  assert.equal(mask[64 * SIDE + 64], 2);
  assert.equal(mask[64 * SIDE + 48], 1);
  const {data} = bake(mask);
  assert.equal(shelfDepth(data, SIDE, 64, 64), 0);
  assert.ok(shelfDepth(data, SIDE, 48, 64) > 0);
});
test('Depth eases through the first row of native data', () => {
  const native = Float32Array.from({length: size}, (_, i) => (i % SIDE >= 80 ? 8 : 0));
  const {data} = bake(beach(35), null, native);
  const d = (x) => shelfDepth(data, SIDE, x, 64);
  assert.ok(d(79) > d(80) && d(80) > d(81) && d(81) > d(82) && d(82) > d(83));
  assert.ok(Math.abs(d(79) - d(80)) < 6);
});
test('Both terrain engines and streamed coast use the bank shader within WebGL2 texture limits', async () => {
  const {fragment} = await import('../../bench/demo-earth/france/material.js');
  const {planet} = await import('../../bench/demo-earth/planet-shader.js');
  for (const shader of [planet, fragment]) {
    const names = [...shader.matchAll(/uniform (?:highp )?sampler\w+ ([^;]+);/g)].flatMap((m) =>
      m[1].split(','),
    );
    assert.ok(names.length <= 16);
    assert.ok(shader.includes('=bankWash('));
  }
});

test('A shelf in flight cannot publish a stale diagonal or poison the return cache', () => {
  for (const [x, y] of [[16383, 6000], [15073, 9830], [8192, 20]]) {
    for (const change of ['evict', 'replace', 'revise', 'arrive']) {
      const make = (dx, dy, h) => {
        const t = tile(14, x + dx, y + dy);
        return {...t, page: t.key, retrieved: {dem: 1},
          dem: {min: h, max: h, h: new Float32Array(size).fill(h), valid: new Uint8Array(size).fill(1)}};
      };
      const a = make(0, 0, 0), b = make(1, 1, 2), land = make(-1, 0, 4);
      const old = (a.shelf = {near: 8});
      const pages = new Map([[a.key, a], [land.key, land]]);
      if (change !== 'arrive') pages.set(b.key, b);
      let job;
      const s = {pages, jobs: new Map(), serial: 0, stats: {}, worker: {postMessage: m => (job = m)}};
      const shelves = new Shelves();
      shelves.changed(pages, a, 'dem');
      shelves.run(s);
      if (change === 'evict') pages.delete(b.key);
      if (change === 'replace') pages.set(b.key, make(1, 1, 3));
      if (change === 'revise') b.maskRevision = 1;
      if (change === 'arrive') pages.set(b.key, b);
      s.jobs.get(job.ticket).resolve({near: 9});
      assert.equal(a.shelf, old, change);
      assert.equal(shelves.cache.size, 0);
      const first = job.ticket;
      shelves.run(s);
      assert.ok(job.ticket > first);
      assert.equal(!!job.t.masks[8], change !== 'evict');
      const fresh = buildShelf(job.t);
      s.jobs.get(job.ticket).resolve(fresh);
      assert.equal(a.shelf, fresh);
      assert.equal(shelves.cache.size, 1);
    }
  }
});
