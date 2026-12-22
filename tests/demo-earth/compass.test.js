import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {cardinal, nearest, position, wrap} from '../../bench/demo-earth/aviation/compass.js';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {Leg} from '../../bench/demo-earth/aviation/leg.js';

const cells = JSON.parse(gunzipSync(readFileSync('bench/demo-earth/maps/communes.gz')));
test('Compass wraps north, shows cardinal and intercardinal headings, and ignores camera look', () => {
  assert.equal(wrap(-721), 359);
  assert.deepEqual([359, 360, 45, 90, 105, 180, -90].map(cardinal), ['N', 'N', 'NE', 'E', 'ESE', 'S', 'W']);
  const f = new Journey({lat: 43.488, lon: 2.759, heading: 110, agl: 260}, {update() {}});
  const p = position(f);
  assert.ok(Math.abs(p.degrees - 110) < 1e-8);
  f.look = 1.24;
  f.cabin = true;
  assert.deepEqual(position(f), p);
  assert.equal(nearest(cells, p.lat, p.lon).name, 'Saint-Pons-de-Thomières');
});
test('Both legacy departures and overseas coordinates use nearby town halls', () => {
  for (const [full, town] of [
    [true, 'Mazamet'],
    [false, 'Sauveterre'],
  ]) {
    const {lat, lon} = position(new Leg(full));
    assert.equal(nearest(cells, lat, lon).name, town);
  }
  for (const [lat, lon, town] of [
    [43.4696, 2.58165, 'Lacabarède'],
    [42.306, 9.15, 'Corte'],
    [4.938, -52.333, 'Cayenne'],
    [-20.882, 55.45, 'Saint-Denis'],
  ]) {
    assert.equal(nearest(cells, lat, lon).name, town);
  }
  assert.equal(nearest(cells, 0, 0), null);
  assert.equal(nearest(cells, 43, 4.5), null);
});
test('Town lookup crosses cell boundaries and rejects distant reference points', () => {
  const local = {'0/-1': [24, -1, 'West']};
  const match = nearest(local, 0.0024, 0.0001);
  assert.equal(match.name, 'West');
  assert.ok(match.km > 0.022 && match.km < 0.023);
  assert.equal(nearest(local, 0.17, 0), null);
});
