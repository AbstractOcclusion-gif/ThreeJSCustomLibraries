import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSurvey} from '../../scripts/earth/surveys.mjs';
import {gunzipSync} from 'node:zlib';
import {indexPack} from '../../bench/demo-earth/survey/format.js';
import {decodePage} from '../../bench/demo-earth/horizon/format.js';
import {district} from '../../bench/demo-earth/horizon/district.js';

const lights = gunzipSync(readFileSync('bench/demo-earth/maps/thore-lights.gz'));
const {width, height, spacing, x0, z0} = district;
const column = (x) => Math.floor((x - x0) / spacing);
const line = (z) => Math.floor((z - z0) / spacing);

test('the valley light map is sparse and covers both ends of the flight', () => {
  assert.equal(lights.length, width * height);
  let sources = 0,
    mazamet = 0,
    home = 0;
  for (let k = 0; k < lights.length; k++) {
    // Reflected light is at most 24. Count direct emitters only.
    if (lights[k] <= 24) continue;
    const i = k % width,
      j = Math.floor(k / width);
    assert.ok(i >= 2 && i < width - 2 && j >= 2 && j < height - 2);
    sources++;
    if (Math.hypot(i - column(-16511), j - line(-2624)) * spacing < 950) mazamet++;
    if (Math.hypot(i - column(0), j - line(0)) * spacing < 950) home++;
  }
  assert.ok(mazamet > 100 && home > 25);
  assert.ok(sources < lights.length * 0.01);
});

test('direct light sources around Lacabarède coincide with mapped walls', async () => {
  const file = new Blob([readSurvey('Horizon')]);
  const {m, start} = await indexPack(file);
  const walls = new Set();
  for (const row of m.horizon.pages) {
    if (![-1, 0].includes(row[1]) || ![-1, 0].includes(row[2])) continue;
    const {x, z, town} = await decodePage(file, start, row, false);
    for (let i = 0; i < town.length; i += 27) {
      if (![1, 3].includes(town[i + 8])) continue;
      const u = column(500 * x + (town[i] + town[i + 9]) / 64);
      const v = line(500 * z + (town[i + 2] + town[i + 11]) / 64);
      walls.add(v * width + u);
    }
  }
  let matched = 0;
  for (let v = line(-450); v < line(450); v++)
    for (let u = column(-450); u < column(450); u++) {
      const k = v * width + u;
      if (lights[k] <= 24) continue;
      assert.ok(walls.has(k), 'stray light at ' + u + ',' + v);
      matched++;
    }
  assert.ok(matched > 20);
});
