import test from 'node:test';
import assert from 'node:assert/strict';
import {BufferAttribute, Matrix4, PerspectiveCamera, PlaneGeometry, Vector3} from 'three';
import {earthResolution} from '../../bench/demo-earth/resolution.js';
import {flightBudget} from '../../bench/demo-flyby/performance.js';
import {crowns, land, setCell, townShape} from '../../bench/demo-earth/inland/display.js';
import {envelope} from '../../bench/demo-earth/france/flight.js';
import {id, ll, SIDE} from '../../bench/demo-earth/france/grid.js';
import {
  pageVisibility, terrainBounds, selectTerrain, selectTrees, townBounds,
} from '../../bench/demo-earth/france/visibility.js';

test('Auto responds to sustained 25 FPS at its floor and recovers gradually', () => {
  const b = flightBudget(), r = earthResolution();
  b.setMode('auto', 0);
  let t = 0;
  function frames(count, interval, paused = false) {
    for (let i = 0; i < count; i++) {
      t += interval;
      if (b.tick(t) < 0) continue;
      b.sample(null, r.active);
      r.sample(t, b, paused);
    }
    return r.pixels(b);
  }
  assert.equal(frames(60, 40, true), 520000);
  assert.equal(frames(32, 40), 520000);
  assert.equal(frames(32, 40), 425000);
  assert.equal(frames(170, 40), 220000);
  assert.equal(frames(220, 1000 / 30), 220000);
  assert.equal(frames(65, 1000 / 30), 275000);
  assert.equal(frames(300, 1000 / 30), 275000);
  assert.equal(b.level, 0);
  for (const mode of ['eco', 'fine']) {
    b.setMode(mode);
    assert.equal(frames(100, 50), b.tier.pixels);
    assert.equal(r.active, false);
  }
});

test('Auto ignores a lone stall, background pause and lab, responds to 60 Hz misses', () => {
  const b = flightBudget(), r = earthResolution();
  b.setMode('auto', 0);
  let t = 0;
  for (let i = 0; i < 100; i++) r.sample(t += i === 6 ? 275 : 1000 / 30, b);
  r.sample(t += 2000, b);
  assert.equal(r.active, false);
  for (let i = 0; i < 60; i++) r.sample(t += i % 2 ? 50 : 1000 / 30, b);
  assert.equal(r.pixels(b), 425000);
  assert.equal(r.pixels(b, true), 520000);
  assert.equal(r.active, false);
});

test('page-local trees survive turns and wind at the edge without redundant uploads', () => {
  const cam = new PerspectiveCamera(90, 1, .001, 10);
  const visibility = pageVisibility(cam);
  const page = new Matrix4().makeScale(.001, .001, .001).setPosition(0, 0, -.1);
  function turn(y) {
    cam.rotation.y = y;
    cam.updateMatrixWorld();
    visibility.begin();
    return visibility.page(page);
  }
  const records = new Float32Array([0,0,200,12,4,1, 0,0,0,10,3,-1, 101,0,0,10,3,1]);
  const src = records.slice(), g = crowns(records, 0), batch = g.attributes.tree.data;
  assert.equal(selectTrees(g, records, turn(0)), 2);
  assert.deepEqual(batch.array.slice(0, 12), src.slice(6));
  const version = batch.version;
  assert.equal(selectTrees(g, records, turn(0)), 2);
  assert.equal(batch.version, version);
  assert.equal(selectTrees(g, records, turn(Math.PI)), 1);
  assert.deepEqual(batch.array.slice(0, 6), src.slice(0, 6));
  assert.deepEqual(batch.updateRanges, [{start: 0, count: 12}]);
  assert.deepEqual(records, src);
});

test('packed house coordinates and survey cells use rendered metres and stable buffers', () => {
  const g = townShape(new Int16Array([320,640,960,0,0,0,0,0,0]));
  townBounds(g);
  assert.deepEqual(g.boundingSphere.center.toArray(), [10,20,30]);
  const soil = land(16);
  setCell(soil, 0, 128, 0);
  const version = soil.attributes.cell.version;
  setCell(soil, 0, 128, 0);
  assert.equal(soil.attributes.cell.version, version);
  setCell(soil, 0, 0, 128);
  assert.ok(soil.attributes.cell.version > version);
});

for (const n of [32,64]) test('terrain ' + n + ' preserves skirts, morph, seabed and parent lap after eviction', () => {
  const g = new PlaneGeometry(1, 1, n + 2, n + 2);
  const original = g.index.array.slice(), {position} = g.attributes;
  for (const [k,dim] of [['initialHeight',3], ['metres',1], ['bedDrop',1]])
    g.setAttribute(k, new BufferAttribute(new Float32Array(position.count * dim), dim));
  position.setXYZ(0, 0, -100, 0);
  g.attributes.initialHeight.setXYZ(2, 20, 220, 0);
  g.attributes.bedDrop.setX(0, 30);
  terrainBounds(g, n);
  const regions = g.userData.regions;
  assert.ok(regions[0].containsPoint(new Vector3(0, -130, 0)));
  assert.ok(regions[0].max.y >= 220);
  const all = {intersectsBox: () => true};
  assert.ok(selectTerrain(g, n, all, 0));
  assert.equal(g.index.version, 0);
  const size = n / 4;
  for (let k = 0; k < 16; k++) {
    selectTerrain(g, n, all, 1 << k);
    const expected = [];
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) {
      const x = i - (k % 4) * size, z = j - (k >> 2) * size;
      if (x > 0 && x < size - 1 && z > 0 && z < size - 1) continue;
      const at = ((j + 1) * (n + 2) + i + 1) * 6;
      for (let a = at; a < at + 6; a++) expected.push(original[a]);
    }
    assert.deepEqual(g.index.array.slice(0, g.drawRange.count), new Uint16Array(expected));
    const version = g.index.version;
    selectTerrain(g, n, all, 1 << k);
    assert.equal(g.index.version, version);
    selectTerrain(g, n, {intersectsBox: box => box === regions[k]}, 0);
    const width = size + +(k % 4 === 0 || k % 4 === 3);
    const height = size + +(k < 4 || k > 11);
    assert.equal(g.drawRange.count, width * height * 6);
  }
  assert.equal(selectTerrain(g, n, {intersectsBox: () => false}, 0), false);
  assert.ok(selectTerrain(g, n, all, 0));
  assert.equal(g.drawRange.count, original.length);
  assert.deepEqual(g.index.array, original);
});

test('one lookup per safety page even at the date line, missing terrain stays unknown', () => {
  const data = new Map(), seen = new Set();
  const stream = {pages: {get(key) {
    assert.ok(!seen.has(key));
    seen.add(key);
    return data.get(key);
  }}};
  const point = ll(65536, 32768);
  for (const x of [65535,0]) for (const y of [32767,32768]) {
    const h = new Float32Array(SIDE ** 2).fill(x ? 20 : 100);
    data.set(id(16,x,y), {dem: {h, valid: new Uint8Array(h.length).fill(1)}});
  }
  assert.equal(envelope(stream, ...point, 60), 196);
  seen.clear();
  data.set(id(15,0,16384), {map: {box: new Float32Array(1024).fill(250)}});
  assert.equal(envelope(stream, ...point, 60), 292);
  seen.clear();
  data.delete(id(16,0,32768));
  assert.equal(envelope(stream, ...point, 60), Infinity);
});
