import test from 'node:test';
import assert from 'node:assert/strict';
import {bankDistance, waterPolygons} from '../../bench/demo-earth/france/banks.js';
import {rasterWays, waySize} from '../../bench/demo-earth/france/ways.js';
import {bedAt} from '../../bench/demo-earth/living/bed.js';
import {worldContact} from '../../bench/demo-earth/living/contact.js';
import {Leg} from '../../bench/demo-earth/aviation/leg.js';
import {readSurvey} from '../../scripts/earth/surveys.mjs';
import {indexPack} from '../../bench/demo-earth/survey/format.js';
import {decodePage} from '../../bench/demo-earth/horizon/format.js';
import {surveyLots} from '../../bench/demo-earth/inland/frontages.js';
import {frontageLots} from '../../bench/demo-earth/france/finish.js';

const loop = (a, b) => [
  {x: a, y: a},
  {x: a, y: b},
  {x: b, y: b},
  {x: b, y: a},
  {x: a, y: a},
];
const water = (properties = {class: 'lake'}) => ({
  length: 1,
  feature: () => ({properties, extent: 16, type: 3, loadGeometry: () => [loop(2, 14), loop(6, 10)]}),
});

test('Distance to the shore has a consistent sign, ignores unloaded samples and does not outline tiles', () => {
  const wet = new Uint8Array(64).fill(1);
  assert.ok(bankDistance(wet, 8, 2).every((v) => v > 100));
  wet.fill(0, 0, 32);
  const d = bankDistance(wet, 8, 2);
  assert.deepEqual([d[16], d[24], d[32], d[40]], [-3, -1, 1, 3]);
  assert.ok(bankDistance(wet, 8, 2, wet).every((v) => Math.abs(v) > 100));
});
test('Lake polygons preserve islands and leave ocean, temporary water and swimming pools to their owners', () => {
  const d = waterPolygons(water(), 16, 2);
  assert.equal(d[16 * 3 + 3], 3);
  assert.ok(d[16 * 8 + 8] < 0 && d[0] < 0);
  for (const p of [
    {class: 'ocean'},
    {class: 'swimming_pool'},
    {persistance: 'Temporaire'},
    {intermittent: 1},
  ])
    assert.equal(waterPolygons(water(p), 16, 2), null);
});
test('The flight bed is lower beneath the lake and unchanged on the island, including after eviction', () => {
  const data = rasterWays({water: water()}, 1800, true);
  const page = {view: {ways: {image: {data}}}};
  const example = {point: (a, b) => [page, b / 16, a / 16]};
  const basis = {
    normal: (x, z) => ({x: 1, y: Math.tan((x * Math.PI) / 180), z: Math.sin((z * Math.PI) / 180)}),
  };
  const floor = bedAt(() => 416, example, null, basis);
  assert.equal(floor(3, 3), 412);
  assert.equal(floor(8, 8), 416);
  page.view.ways = null;
  assert.equal(floor(3, 3), 416);
});
test('The Thoré mask produces water contact hundreds of metres above sea level', () => {
  const p = {
    x: 0,
    z: 0,
    mask: new Uint8Array(280 * 280 * 4).fill(255),
    view: {meshes: [{parent: {visible: true, parent: {}}}]},
  };
  const f = new Leg(false);
  f.sim.pos.set(250, 361, 250);
  f.sim.q.identity();
  f.contact = worldContact(
    () => ({at: () => p, level: () => 360}),
    () => false,
  );
  assert.ok(f.contact.prepare(f) && f.contact.check(f));
  assert.ok(f.contact.pending.hit.wet);
  assert.equal(f.contact.pending.hit.point.y, 360);
});
test('A road crossing a lake keeps its own distance channel without overwriting the water mask', () => {
  const road = {
    length: 1,
    feature: () => ({
      properties: {class: 'primary_link'},
      type: 2,
      extent: 16,
      loadGeometry: () => [
        [
          {x: 0, y: 3},
          {x: 16, y: 3},
        ],
      ],
    }),
  };
  const data = rasterWays({transportation: road, water: water()}, 1800, true);
  const k = 4 * (96 * waySize + 128);
  assert.ok(data[k] < 170 && data[k + 1] < 170);
  assert.equal(data[k + 2], 128);
  assert.equal(data[k + 3], 128);
});
test('The actual Lacabarède town bake supplies eligible lots to the same live frontage selector', async () => {
  const file = new Blob([readSurvey('Horizon')]);
  const pack = await indexPack(file);
  const row = pack.m.horizon.pages.find((r) => r[1] === 0 && r[2] === -1);
  const p = await decodePage(file, pack.start, row, false);
  const map = surveyLots(p.town, 0, -500);
  const a = frontageLots(map);
  assert.ok(a.indices.length >= 10 && a.indices.length < p.parts);
  assert.ok(a.lots.every(Number.isFinite));
  assert.equal(map.styles.length, map.records.length * 16);
});
