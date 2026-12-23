import test from 'node:test';
import assert from 'node:assert/strict';
import {REGION_SIDE, riverMask} from '../../bench/demo-earth/networks/region.js';
import {riverRows} from '../../bench/demo-earth/france/overlays.js';
import {tile} from '../../bench/demo-earth/france/grid.js';

const SPAN = 7168, // 14 m per texel
  ZERO = 128;
const layer = (...features) => ({length: features.length, feature: (i) => features[i]});
const line = (properties, y) => ({
  type: 2,
  extent: 4096,
  properties,
  loadGeometry: () => [[{x: -64, y}, {x: 4160, y}]],
});
const square = (properties, a, b) => ({
  type: 3,
  extent: 4096,
  properties,
  loadGeometry: () => [[{x: a, y: a}, {x: b, y: a}, {x: b, y: b}, {x: a, y: b}, {x: a, y: a}]],
});
const at = (mask, x, y) => mask[y * REGION_SIDE + x];

test('both providers keep principal rivers and drop the small ones', () => {
  const plan = riverMask(
    {hydro_reseau: layer(line({symbo: 'COURS_D_EAU_LAR'}, 1028), line({symbo: 'COURS_D_EAU'}, 3076))},
    SPAN,
    false,
  );
  assert.ok(at(plan, 200, 128) > ZERO && at(plan, 0, 128) > ZERO && at(plan, 511, 128) > ZERO);
  assert.equal(at(plan, 200, 384), 0);
  const osm = riverMask({waterway: layer(line({class: 'river'}, 1028), line({class: 'stream'}, 3076))}, SPAN, true);
  assert.ok(at(osm, 200, 128) > ZERO);
  assert.equal(at(osm, 200, 384), 0);
  assert.equal(riverMask({waterway: layer(line({class: 'river', intermittent: 1}, 1028))}, SPAN, true), null);
});

test('distance falls evenly across a bank and lakes are filled, not the sea', () => {
  const lake = riverMask({water: layer(square({class: 'lake'}, 1024, 3072))}, SPAN, true);
  assert.ok(at(lake, 256, 256) === 255 && at(lake, 40, 40) === 0);
  const bank = [126, 127, 128, 129].map((x) => at(lake, x, 256));
  assert.ok(bank[0] < bank[1] && bank[1] < ZERO && bank[2] > ZERO && bank[3] > bank[2]);
  assert.equal(riverMask({water: layer(square({class: 'ocean'}, 1024, 3072))}, SPAN, true), null);
});

test('wide tiles ask one provider each, and nothing in data saver', () => {
  const rows = [
    {t: tile(12, 2064, 1495), k: 'dem'}, // Toulouse
    {t: tile(12, 2064, 1495), k: 'rgb'},
    {t: tile(12, 3590, 1623), k: 'dem'}, // Japan
  ];
  assert.deepEqual(riverRows(rows, {overlays: true}).map((r) => r.kinds), [['hydro'], ['osmRivers']]);
  assert.deepEqual(riverRows(rows, {overlays: false}).map((r) => r.kinds), [['hydro'], []]);
  assert.deepEqual(riverRows(rows, {overlays: true, saver: true}), []);
});
