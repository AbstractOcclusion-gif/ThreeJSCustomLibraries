import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {direction} from '../../bench/demo-earth/navigation.js';
import {readAir} from '../../bench/demo-earth/weather/air.js';
import {faceUV} from '../../bench/demo-earth/weather/june.js';

const air = readAir(new Uint8Array(gunzipSync(readFileSync('bench/demo-earth/maps/air.gz'))));
const NOON = 3;
const at = (lat, lon) => air(faceUV(direction(lat, lon)), NOON);
const near = (value, expected, margin) =>
  assert.ok(Math.abs(value - expected) <= margin, `${value} is not ${expected} ± ${margin}`);

// Read directly from the ERA5 archive, 21 June 2020, 12:00 UTC.
test('baked air agrees with the archive at known places', () => {
  const tarn = at(43.5, 2.5);
  near(tarn.temperature, 21.4, 2);
  near(tarn.temperature - tarn.spread, 11.8, 2);
  near(tarn.above, 1200, 250);
  const peru = at(-20, -80);
  near(peru.above, 564, 120);
  near(peru.depth, 600, 200);
  near(peru.water, 19.5, 0.6);
  near(at(51.5, 0).above, 973, 250);
});
