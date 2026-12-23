import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector4} from 'three';
import {updateWays, stepWays, joinWays, residentWays} from '../../bench/demo-earth/france/way-texture.js';
import {waySize, wayBorder, wayAtlasSize} from '../../bench/demo-earth/france/ways.js';
import {demand, id} from '../../bench/demo-earth/france/grid.js';
import {overlayKey} from '../../bench/demo-earth/france/overlays.js';
import {channelDepth} from '../../bench/demo-earth/living/bed.js';
import {settledPhoto} from '../../bench/demo-earth/france/display.js';

const page = (x, y) => ({x, y, view: {}});
function pattern(n, seed) {
  const data = new Uint8Array(4 * n * n);
  for (let k = 0; k < data.length; k++) data[k] = (k * 17 + (k >> 9) * 31 + seed) % 251;
  return {map: {ways: data}};
}
const pixel = (p, x, y, c) =>
  p.view.ways.image.data[4 * ((y + wayBorder) * wayAtlasSize + x + wayBorder) + c];

test('Annecy departure covers all four regional corners before fine imagery at the existing request cap', () => {
  const rows = demand(45.885, 6.158, 320 * Math.PI / 180, false);
  assert.equal(rows.length, 65);
  const first = rows.findIndex(({t, k}) => t.z === 16 && k === 'rgb');
  const cover = rows.slice(0, first).filter(({t}) => t.z === 12);
  for (const k of ['dem', 'rgb']) assert.equal(cover.filter(r => r.k === k).length, 4);
});

test('Detail keeps the photo below it when just the diagonal is late', () => {
  const full = () => ({value: new Vector4(1, 1, 1, 1)});
  const m = {photoSize: {value: 514}, fade: {value: 1}, edges: full(), photoCorners: full()};
  for (const k of ['x', 'y', 'z', 'w']) {
    m.photoCorners.value[k] = .7;
    assert.ok(!settledPhoto(m));
    m.photoCorners.value[k] = 1;
  }
  assert.ok(settledPhoto(m));
});

test('A mixed IGN and world boundary gives both sides identical RGBA samples up to mip 2', () => {
  const left = page(42, 43), right = page(43, 43);
  const pages = new Map([[overlayKey(42, 43), pattern(waySize, 21)]]);
  updateWays(pages, left, true);
  const version = left.view.ways.version;
  const key = id(15, 86, 86);
  pages.set(key, pattern(waySize / 2, 78));
  assert.equal(updateWays(pages, left, false), false);
  assert.equal(left.view.ways.version, version);
  assert.ok(updateWays(pages, right, true));
  assert.ok(updateWays(pages, left, true));
  for (let y = 0; y < waySize / 2; y++)
    for (let x = -4; x < 4; x++)
      for (let c = 0; c < 4; c++)
        assert.equal(pixel(left, waySize + x, y, c), pixel(right, x, y, c));
  assert.equal(updateWays(pages, left, true), false);
  pages.delete(key);
  assert.ok(updateWays(pages, left, true));
  assert.equal(pixel(left, waySize, 0, 0), 255);
  updateWays(pages, right, false);
  assert.equal(right.view.ways, null);
});

test('Date line and diagonal joins share borders and fade weights independently of arrival order', () => {
  const pages = new Map();
  const tiles = [page(16383, 90), page(0, 90), page(16383, 91), page(0, 91)];
  tiles.forEach((p, i) => {
    pages.set(id(14, p.x, p.y), p);
    pages.set(overlayKey(p.x, p.y), pattern(waySize, i));
  });
  for (const p of tiles.slice().reverse()) {
    updateWays(pages, p, true);
    stepWays(p.view, p === tiles[3] ? .125 : 1);
  }
  for (const p of tiles) joinWays(pages, p);
  assert.equal(tiles[0].view.wayCorners[15], .25);
  assert.equal(tiles[3].view.wayCorners[0], 1);
  for (let i = -4; i < 4; i++)
    for (let j = -4; j < 4; j++)
      for (let c = 0; c < 4; c++) {
        const sample = pixel(tiles[0], waySize + i, waySize + j, c);
        assert.equal(sample, pixel(tiles[3], i, j, c));
        assert.equal(sample, pixel(tiles[1], i, waySize + j, c));
        assert.equal(sample, pixel(tiles[2], waySize + i, j, c));
      }
});

test('The padding never shifts water contacts into the adjacent road', () => {
  const t = page(0, 0), mask = new Uint8Array(4 * waySize ** 2).fill(255);
  mask[4 * (waySize * 16 + 32) + 1] = 0;
  updateWays(new Map([[overlayKey(0, 0), {map: {ways: mask}}]]), t, true);
  const basis = {normal: () => ({x: 1, y: 0, z: 0})};
  const depth = x => channelDepth({point: () => [t, x / waySize, 16 / waySize]}, null, basis, 0, 0);
  assert.equal(depth(32), 4);
  assert.equal(depth(33), 0);
});

test('fine terrain only samples a resident map quarter, including deferred uploads and eviction', () => {
  const parent = page(42, 43);
  const pages = new Map();
  for (let i = 0; i < 4; i++) {
    pages.set(id(15, 84 + (i & 1), 86 + (i >> 1)), pattern(waySize / 2, i));
    assert.equal(updateWays(pages, parent, false), false);
    const check = (count) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const quarter = Math.floor(y / 2) * 2 + Math.floor(x / 2);
        assert.equal(!!residentWays(parent.view, 16, 168 + x, 172 + y), quarter < count);
      }
    };
    check(i);
    assert.ok(updateWays(pages, parent, true));
    assert.equal(residentWays(parent.view, 14, 42, 43), parent.view.ways);
    check(i + 1);
  }
  pages.clear();
  updateWays(pages, parent, false);
  assert.equal(residentWays(parent.view, 16, 168, 172), null);
});
