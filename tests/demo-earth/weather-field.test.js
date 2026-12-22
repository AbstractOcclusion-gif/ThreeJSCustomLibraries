import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {cloudColumns} from '../../bench/demo-earth/flight/cover.js';
import {mapCover, weatherPoint} from '../../bench/demo-earth/flight/weather-field.js';
import {CUMULUS_MARCH} from '../../src/weather/three/cumulus-march.js';
import {attachSky} from '../../bench/demo-flyby/light.js';

test('wind-relative mapping keeps the core, preserves area and crosses cache boundaries smoothly', () => {
  const at = (x, z) => weatherPoint({}, x, z);
  assert.deepEqual(at(0, 0), {x: 0, y: 0});
  for (let x = -17920; x <= 17920; x += 280) {
    for (let z = -17920; z <= 17920; z += 280) {
      const a = at(x, z),
        b = at(x + 1, z),
        c = at(x, z + 1);
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      assert.ok(Math.abs(area - 1) < 0.001);
    }
  }
});

test('visible optical depth loses the repeated 8960 m horizontal, vertical and diagonal pattern', (t) => {
  const data = gunzipSync(readFileSync('bench/demo-flyby/assets/ranks.gz'));
  const map = cloudColumns({data, width: 224, height: 224, depth: 72});
  const bytes = map.image.data;
  const cell = (m) => (Math.floor(m / 40) + 112 + 224 * 10) % 224;
  const sample = (x, z) => bytes[4 * (cell(x) + 224 * cell(z))] / 255;
  function correlation(dx, dz, warp) {
    let a = 0,
      b = 0,
      aa = 0,
      bb = 0,
      ab = 0,
      n = 0;
    function depth(x, z) {
      if (!warp) return sample(x, z);
      const p = weatherPoint({}, x, z);
      return sample(p.x, p.y);
    }
    for (let z = -12000; z <= 12000; z += 100)
      for (let x = -12000; x <= 12000; x += 100) {
        const u = depth(x, z),
          v = depth(x + dx, z + dz);
        a += u;
        b += v;
        aa += u * u;
        bb += v * v;
        ab += u * v;
        n++;
      }
    return {r: (n * ab - a * b) / Math.sqrt((n * aa - a * a) * (n * bb - b * b)), mean: a / n};
  }
  for (const [x, z] of [
    [8960, 0],
    [0, 8960],
    [8960, 8960],
    [8960, -8960],
  ]) {
    const prior = correlation(x, z, false),
      current = correlation(x, z, true);
    t.diagnostic([x, z, prior.r, current.r, current.mean, prior.mean].join(' '));
    assert.ok(prior.r > 0.999);
    assert.ok(Math.abs(current.mean - prior.mean) < 0.06);
    assert.ok(Math.abs(current.r) < 0.35);
  }
  map.dispose();
});

test('the flight lookup and cached light share the same projection exactly once', () => {
  // Flyby's weather front wraps the early exit before attachSky runs.
  const volume = {fragmentShader: CUMULUS_MARCH.replace('uCloudDensity<=0.)return;', 'uCloudDensity<=0.){return;}')};
  attachSky(volume);
  const mapped = mapCover(volume.fragmentShader);
  assert.equal(mapCover(mapped), mapped);
  assert.equal(mapped.split('weatherPoint(p.xz)/span').length, 3);
  assert.equal(mapCover('void main(){}'), 'void main(){}');
});
