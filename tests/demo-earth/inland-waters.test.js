import test from 'node:test';
import assert from 'node:assert/strict';
import {backdrop} from '../../bench/demo-earth/france/backdrop.js';
import {tile, ll} from '../../bench/demo-earth/france/grid.js';
import {rasterWays} from '../../bench/demo-earth/france/ways.js';
import {direction} from '../../bench/demo-earth/navigation.js';

test('A fine Lacabarède tile keeps exact globe joins on a bounded sampling grid', () => {
  const page = tile(16, 33237, 23963);
  const height = (v) => 450 + 50 * Math.cos(v.y * 100000);
  let samples = 0;
  const grid = backdrop(page, 64, (v) => { samples++; return height(v); });
  assert.equal(samples, 481);
  assert.ok(grid.every((v) => v >= 400 && v <= 500));
  for (let k = 0; k <= 64; k++) {
    for (const [x, y] of [[k, 0], [k, 64], [0, k], [64, k]]) {
      const expected = height(direction(...ll(page.x + x / 64, page.y + y / 64, page.z)));
      assert.equal(grid[y * 65 + x], Math.fround(expected));
    }
  }
});

const layer = (properties, type = 2) => ({
  length: 1,
  feature: () => ({
    properties, type, extent: 256,
    loadGeometry: () => type === 2 ? [[{x: 0, y: 128}, {x: 256, y: 128}]]
      : [[{x: 32, y: 126}, {x: 224, y: 126}, {x: 224, y: 130}, {x: 32, y: 130}]],
  }),
});
const permanent = {nature: 'Ecoulement naturel', persistance: 'Permanent'};
const water = (nature, inverse = false) => rasterWays({
  surface_hydrographique: layer({...permanent, nature}, 3),
  troncon_hydrographique: layer({...permanent, fictif: true, classe_de_largeur: 'Entre 15 et 50 m',
    sens_de_l_ecoulement: inverse ? 'Sens inverse' : 'Sens direct'}),
}, 256);
const cell = (x, y) => 4 * (y * 256 + x);

test('Schematic IGN current follows direction without widening banks or flooding dry land', () => {
  const a = water(permanent.nature), b = water(permanent.nature, true);
  const plain = rasterWays({surface_hydrographique: layer(permanent, 3)}, 256);
  for (let i = 1; i < a.length; i += 4) assert.equal(a[i], plain[i]);
  const k = cell(64, 128);
  assert.notDeepEqual(a.slice(k + 2, k + 4), b.slice(k + 2, k + 4));
  assert.equal(a[cell(12, 128) + 1], 255);
  assert.equal(rasterWays({troncon_hydrographique: layer({...permanent, fictif: true})}, 256), null);
});

test('Still reservoir and seasonal bed stay distinct from a flowing river', () => {
  const lake = water('Retenue');
  const k = cell(64, 128);
  assert.ok(lake[k + 1] < 170);
  assert.deepEqual([...lake.slice(k + 2, k + 4)], [128, 128]);
  assert.equal(rasterWays({surface_hydrographique: layer({...permanent, persistance: 'Intermittent'}, 3)}, 256), null);
  assert.equal(rasterWays({waterway: layer({class: 'stream', intermittent: 1})}, 1800, true), null);
});

test('Dense streets leave room for hydrography in the same worker atlas', () => {
  const road = layer({class: 'primary'});
  road.length = 3000;
  const mask = rasterWays({transportation: road, waterway: layer({class: 'river'})}, 1800, true);
  const i = 4 * (256 * 512 + 250);
  assert.ok(mask[i] < 170 && mask[i + 1] < 170);
});

import {joinWays, stepWays} from '../../bench/demo-earth/france/way-texture.js';

test('Annecy overlay fades into unloaded quarters and joins across parent atlases', () => {
  const page = {x: 8472, y: 5836, view: {quarters: [true, true]}};
  const west = {x: 8471, y: 5836, view: {source: true}};
  const pages = new Map([['14/8472/5836', page], ['14/8471/5836', west]]);
  stepWays(page.view, 1);
  joinWays(pages, page);
  assert.deepEqual([...page.view.wayEdges.slice(0, 4)], [0, 1, 0, 0]);
  stepWays(west.view, .125);
  joinWays(pages, page);
  joinWays(pages, west);
  assert.equal(page.view.wayEdges[0], .25);
  assert.equal(west.view.wayEdges[5], .25);
  page.view.quarters[1] = null;
  stepWays(page.view, .5);
  joinWays(pages, page);
  assert.equal(page.view.wayEdges[1], 0);
  assert.equal(page.view.wayFade[1], 0);
});
