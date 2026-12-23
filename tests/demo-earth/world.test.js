import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {itinerary, crossing, explorers} from '../../bench/demo-earth/france/routes.js';
import {coverage, region, sources, url, terrain, inherit} from '../../bench/demo-earth/france/world.js';
import {cutGaps} from '../../bench/demo-earth/france/raster.js';
import {at, demand, heights, tile, xy, SIDE} from '../../bench/demo-earth/france/grid.js';
import {validate} from '../../bench/demo-earth/france/source.js';
import {keyFor} from '../../bench/demo-earth/france/storage.js';
import {nearest} from '../../bench/demo-earth/aviation/compass.js';

const cell = (a, b, z) => tile(z, ...xy(a, b, z).map(Math.floor));
test('A mixed window selects both national providers and regional coverage at the crossing', () => {
  const rows = demand(42.4351, 3.16, Math.PI, false);
  const kinds = rows.flatMap(({t, k}) => sources(t, k));
  for (const k of ['dem', 'rgb', 'pnoa', 'inherit', 'terrarium', 'eox']) assert.ok(kinds.includes(k), k);
  assert.equal(region(42.4414, 3.1636), 'Fr');
  assert.equal(region(42.4265, 3.158), 'Sp');
  assert.equal(region(43.4696, 2.58165), 'Fr');
  const home = cell(43.4696, 2.58165, 14),
    girona = cell(41.981, 2.824, 14);
  assert.deepEqual(sources(home, 'dem'), ['dem', 'terrarium']);
  assert.deepEqual(sources(girona, 'rgb'), ['pnoa', 'eox']);
  assert.notEqual(keyFor(home, 'dem'), keyFor(home, 'terrarium'));
  assert.notEqual(keyFor(girona, 'pnoa'), keyFor(girona, 'eox'));
  const params = new URL(url(girona, 'pnoa')).searchParams;
  assert.equal(+params.get('TILEROW'), girona.y);
  assert.equal(+params.get('TILECOL'), girona.x);
  assert.ok(url(girona, 'eox').endsWith('/14/' + girona.y + '/' + girona.x + '.jpg'));
});
test('International samples stay regional and names are local', () => {
  const names = JSON.parse(gunzipSync(readFileSync('bench/demo-earth/maps/world-names.gz')));
  for (const [a, b] of explorers) {
    const rows = demand(a, b, 0, false).flatMap(({t, k}) => sources(t, k));
    assert.deepEqual(new Set(rows), new Set(['eox', 'terrarium']));
    assert.equal(rows.length, 36);
  }
  assert.equal(nearest(names, 42.4265, 3.158).name, 'Portbou');
  assert.equal(nearest(names, 41.981, 2.824).name, 'Girona');
  assert.ok(nearest(names, 35.0116, 135.7681));
});
test('Terrarium metre decoding, north-up geometry, seafloor, invalid data and inherited edges', () => {
  const a = new Uint8ClampedArray(256 * 256 * 4);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) a.set([128, y, 128, 255], (y * 256 + x) * 4);
  a[0] = 127;
  const dem = terrain(a);
  assert.equal(dem.min, 0);
  assert.equal(dem.max, 255.5);
  assert.equal(at(dem, 0.5, 0.5), 128);
  const left = inherit({x: 0, y: 1}, dem),
    right = inherit({x: 1, y: 1}, dem);
  for (let i = 0; i < SIDE; i++) assert.equal(left.h[(i + 1) * SIDE - 1], right.h[i * SIDE]);
  a[3] = 0;
  assert.throws(() => terrain(a));
  assert.throws(() => validate('terrarium', 'image/jpeg', 120));
  assert.throws(() => validate('eox', 'image/jpeg', 1200000));
  assert.throws(() => terrain(a.subarray(1)));
});
test('Full guided crossing on controlled terrain visits each waypoint and circles at Barcelona', () => {
  const dem = heights(new Float32Array(SIDE * SIDE).fill(200).buffer);
  const p = {dem, origins: {dem: 'test'}};
  const f = new Journey(
    {...itinerary(), agl: 260},
    {pages: {get: () => p}, update() {}, sample: () => ({p, h: 200, z: 14})},
  );
  const neutral = {x: 0, y: 0, throttle: 0};
  for (let i = 0; i < 60000 && !f.circle; i++) f.advance(0.09, neutral);
  assert.equal(f.index, crossing.length - 1);
  assert.ok(f.circle && f.destination === 'Barcelona' && f.shifts >= 135);
  assert.ok(f.distance > 280000 && f.distance < 284000);
  assert.ok(Math.abs(f.lat - 41.386) < 0.005 && Math.abs(f.lon - 2.17) < 0.005);
  assert.equal(f.holds, 0);
  assert.equal(itinerary(3).route[0][2], 'Portbou');
  console.log('Metres, seconds, rebases', f.distance, f.time, f.shifts);
});
test('The date line wraps to valid tile columns on both sides', () => {
  for (const lon of [-180, -179.999, 179.999, 180]) {
    const rows = demand(0, lon, 1, false);
    for (const {t} of rows) assert.ok(t.x >= 0 && t.x < 2 ** t.z);
    const x = rows.filter((r) => r.t.z === 12).map((r) => r.t.x);
    assert.ok(x.includes(0) && x.includes(4095));
  }
});

test('Coasts and mountain borders ask for the national photograph, open sea and the interior abroad do not', () => {
  // The port of Brest lies outside the simplified coastline.
  assert.equal(region(48.38, -4.46), 'World');
  for (const z of [12, 14, 16]) assert.equal(sources(cell(48.38, -4.46, z), 'rgb')[0], 'rgb', 'z' + z);
  assert.deepEqual(sources(cell(48.38, -4.46, 16), 'dem'), ['inherit']);
  assert.deepEqual(sources(cell(45.8326, 6.8652, 14), 'rgb'), ['rgb', 'eox']);
  assert.equal(coverage(cell(43.4696, 2.58165, 14)).whole, true);
  assert.equal(coverage(cell(48.38, -4.46, 14)).whole, false);
  assert.deepEqual(sources(cell(47.5, -7, 14), 'rgb'), ['eox']);
  assert.deepEqual(sources(cell(45.07, 7.69, 14), 'rgb'), ['eox']);
  assert.deepEqual(sources(cell(42.4351, 3.12, 12), 'rgb'), ['eox']);
});
test('Gaps are cut out of a photograph, snow and roofs stay', () => {
  const side = 64,
    pixels = new Uint8ClampedArray(4 * side * side).fill(255);
  const put = (x, y, v) => pixels.fill(v, 4 * (y * side + x), 4 * (y * side + x) + 3);
  for (let y = 0; y < side; y++) for (let x = 0; x < 32; x++) put(x, y, 90);
  // JPEG ringing beside the gap, a white roof, and sunlit snow with a little texture.
  for (let y = 0; y < side; y++) put(32, y, 240);
  for (let y = 10; y < 14; y++) for (let x = 10; x < 14; x++) put(x, y, 255);
  for (let y = 40; y < side; y++) for (let x = 0; x < 24; x++) put(x, y, (x + y) % 5 ? 255 : 247);
  assert.equal(cutGaps(pixels, side), 0.5);
  const alpha = (x, y) => pixels[4 * (y * side + x) + 3];
  assert.equal(alpha(40, 5), 0);
  assert.equal(alpha(32, 5), 0);
  assert.equal(alpha(31, 5), 255);
  assert.equal(alpha(11, 11), 255);
  assert.equal(alpha(4, 50), 255);
});
