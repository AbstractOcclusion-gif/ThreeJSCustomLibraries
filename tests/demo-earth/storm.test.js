import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {nav} from '../../bench/demo-earth/navigation.js';
import {track, localPoint, LENGTH} from '../../bench/demo-earth/flight/track.js';
import {weatherPoint} from '../../bench/demo-earth/flight/weather-field.js';
import {cloudColumns} from '../../bench/demo-earth/flight/cover.js';
import {Atmosphere} from '../../bench/demo-flyby/air.mjs';
import {
  BOTTOM,
  LAYER,
  STORM_DEPTH,
  STORM_CUT,
  SEED_X,
  SEED_Z,
  regionalMap,
  readField,
  localStorm,
} from '../../bench/demo-earth/storm/field.js';

const map = regionalMap(gunzipSync(readFileSync('bench/demo-earth/maps/gulf.gz'))).image;
const data = gunzipSync(readFileSync('bench/demo-flyby/assets/ranks.gz'));
const columns = cloudColumns({data, width: 224, height: 224, depth: 72}, STORM_CUT).image;
const wind = {x: SEED_X, y: SEED_Z};
const probe = (x, z, height, drift = wind) => localStorm(map, columns, drift, x, z, height, {});

test('bilinear samples hit texel centres and only the volume repeats', () => {
  const image = {data: new Uint8Array([0, 2, 255, 1, 128, 3, 5, 4]), width: 2};
  assert.equal(readField(image, 2, 1, 0.25, 0.25, false), 2 / 255);
  assert.equal(readField(image, 2, 0, 0, 0.25, false), 0);
  assert.equal(readField(image, 2, 0, 0, 0.25, true), 0.5);
  assert.equal(readField(image, 2, 0, -0.25, 0.25, true), 1);
  assert.throws(() => regionalMap(new Uint8Array(12)), /weather map/);
});

test('the orbital rain band and the dry intrusion move with the local tower', () => {
  const band = probe(SEED_X, SEED_Z, 70);
  assert.ok(band.energy > 0.5 && band.cover > 0.95 && band.rain > 0.7);
  assert.equal(probe(SEED_X, SEED_Z, BOTTOM + STORM_DEPTH).rain, 0);
  assert.ok(probe(94000, 36000, 70).rain < 0.01);
  const dx = 417,
    dz = -151;
  assert.deepEqual(probe(SEED_X + dx, SEED_Z + dz, 70, {x: wind.x + dx, y: wind.y + dz}), band);
});

test('descent enters projected cloud, then rain, at multiple drift phases', () => {
  const drift = {...wind};
  const air = new Atmosphere(data, null, new Uint8Array(4).fill(128), 1, drift, 30000, weatherPoint);
  air.cut = STORM_CUT;
  const s = nav();
  for (const start of [0, 110, 260, 385]) {
    let cloud = 0,
      wet = 0,
      overlap = 0;
    for (let i = 0; i <= LENGTH * 30; i++) {
      const t = i / 30;
      track(s, t);
      const p = localPoint(s);
      drift.x = SEED_X + 540 * Math.sin((start + t) / 86);
      drift.y = SEED_Z + 210 * Math.sin((start + t) / 110);
      const cell = probe(p.x, p.z, p.y, drift);
      const density = air.density(p.x, BOTTOM + ((p.y - BOTTOM) * LAYER) / STORM_DEPTH, p.z, t, 1, true);
      if (p.y > BOTTOM + STORM_DEPTH) assert.equal(cell.rain, 0);
      if (density > 0.35) {
        cloud++;
        if (cell.cover > 0.8) overlap++;
      }
      if (cloud && p.y < BOTTOM && cell.rain > 0.2) wet++;
    }
    assert.ok(cloud > 60 && overlap > 0.95 * cloud && wet > 180, JSON.stringify({start, cloud, overlap, wet}));
  }
});
