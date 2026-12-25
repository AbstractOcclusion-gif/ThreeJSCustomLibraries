import test from 'node:test';
import assert from 'node:assert/strict';
import {BufferAttribute, Vector2, Vector3} from 'three';
import {GRID, SIDE} from '../../bench/demo-earth/france/grid.js';
import {bindRegionalWater, inlandMask, regionalTexture} from '../../bench/demo-earth/coast/regional.js';
import {updateShelf} from '../../bench/demo-earth/coast/tile.js';

const count = SIDE ** 2;
const at = (x, y) => y * SIDE + x;
function plain() {
  const h = new Float32Array(count).fill(1.1);
  const valid = new Uint8Array(count).fill(1);
  for (let y = 0; y < SIDE; y++) {
    h.fill(0, at(0, y), at(24, y));
    // A flat pond crosses a z14 tile boundary. A second basin is at datum.
    if (y >= 30 && y <= 44) h.fill(0.18, at(58, y), at(71, y));
    if (y >= 60 && y <= 68) h.fill(0, at(60, y), at(69, y));
  }
  return {h, valid, min: 0, max: 1.1};
}
function page(z, x, y) {
  const uniforms = {
    shoalMap: {value: null},
    inlandUV: {value: new Vector3()},
    shelfTile: {value: new Vector2(1 / 1800, 0)},
  };
  return {z, x, y, view: {uniforms}};
}

test('Both basins reject provisional sea while the connected sea and mixed shore keep their fallback', () => {
  const dem = plain();
  const mask = inlandMask(dem);
  for (const x of [62, 63, 64, 65, 66]) {
    assert.equal(mask[at(x, 36)], 255);
    assert.equal(mask[at(x, 64)], 255);
  }
  for (const x of [0, 15, 23, 24]) assert.equal(mask[at(x, 36)], 0);
  assert.equal(mask[at(25, 36)], 255);
  assert.equal(mask[at(GRID, 36)], 255);
  assert.equal(regionalTexture({min: 5, max: 10}), null);
  assert.equal(regionalTexture({min: -1, max: 0}), null);
});

test('A missing corner leaves the surrounding samples undecided without wrapping into the next row', () => {
  const dem = plain();
  dem.h.fill(0.18);
  dem.min = dem.max = dem.h[0];
  dem.valid[at(GRID, 0)] = 0;
  const mask = inlandMask(dem);
  assert.equal(mask[at(GRID - 1, 1)], 0);
  assert.equal(mask[at(GRID - 2, 1)], 255);
  assert.equal(mask[at(0, 1)], 255);
  assert.equal(mask[at(GRID, GRID)], 255);
});

test('The same pond edge maps to one regional texel across levels, siblings and eviction', () => {
  const region = {inland: regionalTexture(plain())};
  for (const [z, x, y, u, v] of [
    [12, 2083, 1508, 0.5, 36 / GRID],
    [14, 8333, 6033, 1, 0.125],
    [14, 8334, 6033, 0, 0.125],
    [16, 33335, 24132, 1, 0.5],
    [16, 33336, 24132, 0, 0.5],
  ]) {
    const p = page(z, x, y);
    const {inlandUV, shoalMap} = p.view.uniforms;
    bindRegionalWater(p, region);
    const offset = inlandUV.value;
    assert.equal(shoalMap.value, region.inland);
    assert.equal((offset.x + u * offset.z) * GRID, 64);
    assert.equal((offset.y + v * offset.z) * GRID, 36);
    bindRegionalWater(p, null);
    assert.equal(shoalMap.value, null);
    assert.equal(inlandUV.value.z, 0);
  }
});

test('A delayed shelf upload cannot overwrite the mask still used by a sibling', () => {
  const region = {inland: regionalTexture(plain())};
  const sibling = page(14, 8334, 6033);
  const p = page(14, 8333, 6033);
  bindRegionalWater(p, region);
  bindRegionalWater(sibling, region);
  const original = region.inland.image.data;
  p.dem = plain();
  const attr = (n) => new BufferAttribute(new Float32Array(n), n);
  p.view.land = {geometry: {attributes: {
    uv: attr(2), position: attr(3), normal: attr(3), shoreMetres: attr(1), metres: attr(1), bedDrop: attr(1),
  }}};
  p.shelf = {data: new Uint8Array(4 * count), distance: new Float32Array(count), surface: p.dem.h.slice()};
  const m = p.view.uniforms;
  assert.equal(updateShelf(p, 0.1, false), false);
  assert.equal(m.shoalMap.value, region.inland);
  assert.equal(updateShelf(p, 0.1, true, {initTexture() {}}, {uploadBytes: 0, uploadMs: 0}), true);
  bindRegionalWater(p, region);
  assert.equal(m.inlandUV.value.z, 0);
  assert.notEqual(m.shoalMap.value, region.inland);
  assert.equal(m.shoalMap.value.image.data, p.shelf.data);
  assert.equal(sibling.view.uniforms.shoalMap.value.image.data, original);
});
