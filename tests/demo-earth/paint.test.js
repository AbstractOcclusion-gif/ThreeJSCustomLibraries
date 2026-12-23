import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {rasterWays} from '../../bench/demo-earth/france/ways.js';
import {BANKED_WATER} from '../../bench/demo-earth/networks/hierarchy.js';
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
const painted = (data, k) => data[k + 2] === 0 && [0, BANKED_WATER].includes(data[k + 3]);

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
      assert.deepEqual([...mask.subarray(k + 2, k + 4)], [0, 0]);
    }
  }
});

test('only principal channels retain phase', () => {
  for (const osm of [true, false]) {
    const n = osm ? 512 : 256;
    const mask = rasterWays(
      osm
        ? {waterway: row({class: 'river', width: 13})}
        : {troncon_hydrographique: row({...ign, classe_de_largeur: 'Entre 5 et 15 m', numero_d_ordre: '4', reseau_principal_coulant: true})},
      n * 3.5,
      osm,
    );
    for (let x = 0; x < n; x++) {
      const k = 4 * ((n * n) / 2 + x);
      assert.ok(Math.hypot(mask[k + 2] - 127.5, mask[k + 3] - 127.5) <= 127.5);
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

test('stream and street classes override width even on unusually wide features', () => {
  const i = 4 * (256 * 512 + 145);
  for (const width of [3.5, 5, 5.1, 13]) {
    const data = rasterWays({waterway: row({class: 'stream', width})}, 1792, true);
    assert.equal(painted(data, i), true);
  }
  for (const [kind, b] of [
    ['path', 0],
    ['track', 52],
    ['residential', 128],
    ['service', 128],
    ['secondary', 128],
    ['primary_link', 128],
  ]) {
    const data = rasterWays({transportation: row({class: kind, width: 12})}, 1792, true);
    assert.deepEqual([...data.slice(i + 2, i + 4)], [b, 128]);
  }
  const main = rasterWays({transportation: row({class: 'primary'})}, 1792, true);
  assert.ok(main[i + 2] > 128);
});

test('IGN order, main network and branch must agree, even over mapped channel polygons', () => {
  const shape = {
    length: 1,
    feature: () => ({
      type: 3, properties: ign, extent: 256,
      loadGeometry: () => [[{x: 0, y: 120}, {x: 256, y: 120}, {x: 256, y: 136}, {x: 0, y: 136}]],
    }),
  };
  const major = {...ign, classe_de_largeur: 'Entre 5 et 15 m', numero_d_ordre: '4',
    reseau_principal_coulant: true, type_de_bras: 'Principal', fictif: true};
  for (const change of [{numero_d_ordre: '3'}, {reseau_principal_coulant: false},
    {cpx_toponyme_de_cours_d_eau: 'Ruisseau des prés'}, {cpx_toponyme_de_cours_d_eau: 'Le ru du bois'},
    {type_de_bras: 'Secondaire'}, {nature: 'Canal'}, {classe_de_largeur: 'Entre 0 et 5 m'}]) {
    const data = rasterWays({troncon_hydrographique: row({...major, ...change}), surface_hydrographique: shape}, 896);
    assert.ok(painted(data, 4 * (128 * 256 + 150)));
    assert.ok(painted(data, 4 * (122 * 256 + 150)));
  }
});

test('only major axes get markings and only broad OSM rivers get phase', () => {
  const k = 4 * (128 * 256 + 100);
  for (const importance of [1, 2, 3, 4, undefined]) {
    const data = rasterWays({troncon_de_route: row({importance, largeur_de_chaussee: 10})}, 896);
    assert.equal(data[k + 2] > 128, importance === 1 || importance === 2);
  }
  for (const kind of ['motorway', 'trunk', 'primary']) {
    const data = rasterWays({transportation: row({class: kind})}, 1792, true);
    assert.ok(data[4 * (256 * 512 + 145) + 2] > 128);
  }
  for (const [kind, width] of [['stream', 20], ['river', 6], ['canal', 22]]) {
    const data = rasterWays({waterway: row({class: kind, width})}, 1792, true);
    assert.ok(painted(data, 4 * (256 * 512 + 145)));
  }
});

test('OpenFreeMap channel polygons use paint, including the exterior filter texel', () => {
  for (const kind of ['river', 'stream', 'canal', 'lake']) {
    const water = {
      length: 1,
      feature: () => ({
        type: 3, properties: {class: kind}, extent: 512,
        loadGeometry: () => [[{x: 0, y: 120}, {x: 512, y: 120}, {x: 512, y: 136}, {x: 0, y: 136}]],
      }),
    };
    const mask = rasterWays({water}, 1792, true);
    for (const y of [119, 120, 128, 135, 136]) {
      const k = 4 * (y * 512 + 100);
      assert.equal(painted(mask, k), kind !== 'lake');
      assert.equal(mask[k + 3], kind === 'lake' ? 128 : BANKED_WATER);
      assert.equal(mask[k + 1] < 170, y >= 120 && y < 136);
    }
  }
});

test('minor and broad static water use distinct fade tags without changing contact distances', () => {
  const k = 4 * (256 * 512 + 145);
  for (const width of [3.5, 6, 11, 12, 14]) {
    const data = rasterWays({waterway: row({class: 'canal', width})}, 1792, true);
    assert.equal(data[k + 1], Math.round(17 * (10 + 1.75 - width / 2)));
    assert.equal(data[k + 2], 0);
    assert.equal(data[k + 3], width >= 12 ? BANKED_WATER : 0);
  }
  assert.ok(Math.hypot(127.5, BANKED_WATER - 127.5) > 127.5);
});
