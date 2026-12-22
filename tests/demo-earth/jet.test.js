import test from 'node:test';
import assert from 'node:assert/strict';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {crossing, itinerary} from '../../bench/demo-earth/france/routes.js';
import {demand, SIDE, heights} from '../../bench/demo-earth/france/grid.js';
import {overlayRows} from '../../bench/demo-earth/france/overlays.js';
import {localLayers} from '../../bench/demo-earth/france/openmap.js';
import {validate} from '../../bench/demo-earth/france/source.js';
import {limits} from '../../bench/demo-earth/aviation/jet.js';

const dem = heights(new Float32Array(SIDE * SIDE).fill(200).buffer);
const p = {dem, origins: {dem: 'test'}};
const stream = () => ({pages: {get: () => p}, update() {}, sample: () => ({p, h: 200, z: 14})});
const neutral = {x: 0, y: 0, throttle: 0};
test('F-14 auto crosses every leg at the test ceiling with continuous rebasing', () => {
  const f = new Journey({...itinerary(), agl: 260, jet: true, jetSpeed: limits.max}, stream());
  for (let i = 0; i < 7500 && !f.circle; i++) f.advance(0.09, neutral);
  assert.equal(f.index, crossing.length - 1);
  assert.ok(f.circle && f.destination === 'Barcelona' && f.shifts > 135);
  assert.ok(f.distance > 280000 && f.distance < 290000);
  assert.ok(f.holds === 0 && f.forced === 0);
  assert.ok(f.sim.burn > 0.9);
});
test('Jet respects throttle, handover, terrain holds and rejoin without teleportation', () => {
  const s = stream(),
    f = new Journey({...itinerary(3), agl: 320, jet: true}, s);
  f.advance(0.06, {...neutral, throttle: 1});
  assert.ok(f.aim > limits.initial && f.sim.speed < f.aim && f.auto);
  f.advance(0.06, {...neutral, x: -0.8});
  assert.ok(!f.auto && f.bank < 0);
  const start = f.sim.pos.clone();
  f.rejoin();
  s.sample = () => null;
  f.advance(0.06, neutral);
  assert.equal(f.holds, 0.06);
  assert.deepEqual(f.sim.pos, start);
  assert.ok(f.auto);
});
test('OSM overlay is optional, separate from the French layers and capped', () => {
  const at = (a, b) => demand(a, b, 0, false);
  assert.equal(overlayRows(at(35.0116, 135.7681), false).length, 0);
  assert.equal(overlayRows(at(43.4696, 2.58165), true).length, 0);
  const rows = overlayRows(at(35.0116, 135.7681), true);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.page === 'osm/' + r.t.key && r.t.z === 14));
  assert.throws(() => validate('osm', 'text/html', 54));
  assert.throws(() => validate('osm', 'application/vnd.mapbox-vector-tile', 3000000));
});
test('Grouped building multipolygons and forest area selection survive decoding', () => {
  const square = (x) => [
    {x, y: 1},
    {x: x + 2, y: 1},
    {x: x + 2, y: 3},
    {x, y: 3},
    {x, y: 1},
  ];
  const layer = (properties) => ({
    length: properties.length,
    feature: (i) => ({
      type: 3,
      extent: 4096,
      properties: properties[i],
      loadGeometry: () => [square(1), square(4)],
    }),
  });
  const mapped = localLayers({
    building: layer([{render_height: 25}]),
    landcover: layer([{class: 'grass'}, {class: 'wood'}]),
  });
  assert.equal(mapped.batiment.length, 2);
  assert.equal(mapped.batiment.feature(0).properties.hauteur, 25);
  assert.equal(mapped.zone_de_vegetation.length, 2);
});
