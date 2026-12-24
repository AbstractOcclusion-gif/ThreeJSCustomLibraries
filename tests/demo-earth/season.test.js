import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {unpackBake} from '../../bench/demo-earth/france/colour-bake.js';
import {NODES} from '../../bench/demo-earth/france/harmony.js';
import {tile, xy} from '../../bench/demo-earth/france/grid.js';
import {SEASON_ZOOM, createSeason, monthsAt} from '../../bench/demo-earth/france/season.js';

const packed = gunzipSync(readFileSync('bench/demo-earth/maps/season.gz')),
  bake = unpackBake(packed, SEASON_ZOOM);
const over = (lat, lon, z) => tile(z, ...xy(lat, lon, z).map(Math.floor));
const paint = (day, p, tweaks = {}) => {
  const season = createSeason(),
    out = Array.from({length: NODES * NODES}, () => new Vector3(1, 1, 1));
  season.load(bake);
  Object.assign(season.tweaks, {day}, tweaks);
  season.revision;
  return {out, active: season.apply(out, p)};
};

test('the bake holds twelve months over France', () => {
  assert.equal(Object.keys(bake.sets).length, 12);
  assert.throws(() => unpackBake(packed), /zoom/);
  // Written before a file named its range. Another one would shift every colour.
  assert.deepEqual(bake.range, [0.4, 2.2]);
  const [x, y] = xy(43.47, 2.58, SEASON_ZOOM);
  assert.ok(x > bake.x0 && y > bake.y0 && x < bake.x0 + bake.w && y < bake.y0 + bake.h);
});

test('months blend across the new year', () => {
  assert.deepEqual(monthsAt(16).slice(0, 2), [0, 1]);
  const [a, b, t] = monthsAt(1);
  assert.deepEqual([a, b], [11, 0]);
  assert.ok(t > 0.4 && t < 0.6);
});

test('June keeps the photograph, winter browns the Lauragais and spring greens it', () => {
  const p = over(43.7, 1.2, 14);
  assert.equal(paint(172, p).active, false);
  assert.equal(paint(20, p, {on: false}).active, false);
  const greenness = ({out}) => out[12].y / out[12].x;
  const april = paint(105, p),
    august = paint(225, p);
  assert.ok(april.active && greenness(april) > 1.03 && greenness(august) < greenness(april));
  assert.ok(paint(15, p).out[12].length() < april.out[12].length());
});

test('neighbouring tiles of two sizes agree on their common corner, and Japan is left alone', () => {
  const p = over(46.5, 3, 12),
    child = tile(14, p.x * 4, p.y * 4);
  assert.ok(paint(20, p).out[0].distanceTo(paint(20, child).out[0]) < 1e-9);
  assert.equal(paint(20, over(35, 135.7, 12)).active, false);
});
