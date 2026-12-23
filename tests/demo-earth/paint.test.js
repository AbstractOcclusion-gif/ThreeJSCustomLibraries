import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {rasterWays} from '../../bench/demo-earth/france/ways.js';
import {tile} from '../../bench/demo-earth/france/grid.js';

const row = (properties, y = 128) => ({
  length: 1,
  feature: () => ({
    properties,
    type: 2,
    extent: 256,
    loadGeometry: () => [
      [
        {x: -16, y},
        {x: 272, y},
      ],
    ],
  }),
});
const ign = {nature: 'Ecoulement naturel', persistance: 'Permanent'};
const painted = (data, k) => data[k + 2] === 0 && data[k + 3] === 0;

test('small streams use static paint without changing bank distances, even at a road crossing', () => {
  for (const osm of [true, false]) {
    const n = osm ? 512 : 256;
    const layers = osm
      ? {waterway: row({class: 'stream', width: 4.5}), transportation: row({class: 'primary'})}
      : {troncon_hydrographique: row(ign), troncon_de_route: row({largeur_de_chaussee: 7})};
    const mask = rasterWays(layers, n * 3.5, osm);
    for (let x = 0; x < n; x++) {
      const k = 4 * ((n * n) / 2 + x);
      assert.ok(mask[k] < 170);
      assert.equal(mask[k + 1], 162);
      assert.ok(painted(mask, k));
    }
  }
});

test('measured wide channels retain phase, including a wide feature named stream', () => {
  for (const osm of [true, false]) {
    const n = osm ? 512 : 256;
    const mask = rasterWays(
      osm
        ? {waterway: row({class: 'stream', width: 8})}
        : {troncon_hydrographique: row({...ign, classe_de_largeur: 'Entre 5 et 15 m'})},
      n * 3.5,
      osm,
    );
    for (let x = 0; x < n; x++) {
      const k = 4 * ((n * n) / 2 + x);
      assert.ok(mask[k + 2] + mask[k + 3] > 255 * 0.28);
      assert.ok(Math.hypot(mask[k + 2] - 128, mask[k + 3] - 128) > 124);
    }
  }
});

test('real IGN road and water atlas includes narrow painted channels', () => {
  const bytes = readFileSync('tests/demo-earth/fixtures/st-pons.pbf');
  const data = rasterWays(new VectorTile(new Pbf(bytes)).layers, tile(15, 16635, 11979).span);
  let paint = 0;
  for (let k = 0; k < data.length; k += 4) if (painted(data, k) && data[k + 1] < 170) paint++;
  assert.ok(paint > 0);
});

test('a stream entering a reservoir does not replace the polygon material or its bank', () => {
  const reservoir = {
    length: 1,
    feature: () => ({
      type: 3,
      extent: 256,
      properties: {nature: 'Retenue', persistance: 'Permanent'},
      loadGeometry: () => [
        [
          {x: 96, y: 64},
          {x: 160, y: 64},
          {x: 160, y: 192},
          {x: 96, y: 192},
        ],
      ],
    }),
  };
  const mask = rasterWays({troncon_hydrographique: row(ign), surface_hydrographique: reservoir}, 896);
  const at = (x) => 4 * (128 * 256 + x);
  assert.ok(painted(mask, at(80)));
  assert.equal(mask[at(128) + 1], 0);
  assert.deepEqual([...mask.slice(at(128) + 2, at(128) + 4)], [128, 128]);
});

test('mapped widths choose paint up to 5 m and keep distinct markings on larger roads', () => {
  const i = 4 * (256 * 512 + 145);
  for (const width of [3.5, 5, 5.1, 13]) {
    const data = rasterWays({waterway: row({class: 'stream', width})}, 1792, true);
    assert.equal(painted(data, i), width <= 5);
  }
  for (const [kind, b] of [
    ['path', 0],
    ['track', 52],
    ['residential', 128],
  ]) {
    const data = rasterWays({transportation: row({class: kind})}, 1792, true);
    assert.deepEqual([...data.slice(i + 2, i + 4)], [b, 128]);
  }
  const main = rasterWays({transportation: row({class: 'primary'})}, 1792, true);
  assert.ok(main[i + 2] > 128);
});
