import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readSurvey} from '../../scripts/earth/surveys.mjs';
import {zipSync} from 'three/addons/libs/fflate.module.js';
import {indexPack, surfacePack, crc} from '../../bench/demo-earth/survey/format.js';
import {expand} from '../../bench/demo-earth/survey/archive.js';
import {decodeChunk} from '../../bench/demo-earth/survey/decode.js';
import {readSite} from '../../bench/demo-earth/inland/decode.js';
import {guard, corridor} from '../../bench/demo-earth/inland/clearance.js';
import {homePose, meadow} from '../../bench/demo-earth/inland/tour.js';
import {nav, direction} from '../../bench/demo-earth/navigation.js';

const bytes = readSurvey('Lacabarede');
const file = new Blob([bytes]);
const pack = await indexPack(file);
const site = await readSite(pack, {}, false);
const field = surfacePack(pack.m, (await decodeChunk(pack, 0)).h, site);
const {core} = field;
const survey = {field, site: {ready: true}};

test('Lambert-93 controls, north-first metre heights and shared terrain samples', () => {
  for (const [lat, lon, x, z] of [
    [43.473992, 2.578258, -272, -490],
    [43.470989, 2.5816, -4, -155],
    [43.469281, 2.583247, 129, 36],
    [43.470239, 2.585057, 276, -70],
  ]) {
    const p = core.point(direction(lat, lon));
    assert.ok(Math.hypot(p.x - x, p.z - z) < 2.5, JSON.stringify(p));
  }
  for (let z = -750; z <= 750; z += 250)
    for (let x = -750; x <= 750; x += 250) {
      const n = core.normal(x, z),
        p = core.point(n);
      assert.ok(Math.hypot(p.x - x, p.z - z) < 0.1);
      const k = (z + 1000) * 0.512 * 1025 + (x + 1000) * 0.512;
      const code = site.ground[k];
      assert.equal(code / 32, core.level(x, z));
      assert.ok(Math.abs(field.sample(n, 2) * 1000 - code / 32) < 0.03);
      assert.equal(256 * site.topo[4 * k] + site.topo[4 * k + 1], code);
      const slope = site.ground[k - 1] - site.ground[k + 1];
      assert.equal(site.topo[4 * k + 2], Math.max(0, Math.min(255, Math.round(128 + (slope * 92) / 125))));
    }
  assert.ok(core.maximum(129, 36, 22) > 355);
  assert.ok(core.level(-4, -155) < 325 && core.maximum(-4, -155) > 327);
});

test('Stable crown positions, obstacle data and STORE picker compatibility', async () => {
  const [child] = await expand(new Blob([zipSync({'Lacabarede.earthpack': new Uint8Array(bytes)}, {level: 0})]));
  const alt = await readSite(await indexPack(child, async () => file), {}, false);
  assert.deepEqual(alt.trees, site.trees);
  assert.equal(alt.trees.length, 10322 * 6);
  for (let i = 0; i < alt.trees.length; i += 6) {
    const [x, y, z, h] = alt.trees.subarray(i, i + 4);
    assert.ok(core.maximum(x / 32, z / 32) >= (y + h) / 32);
  }
});

test('Reject truncated site, unapproved header with renewed CRC and damaged safety data', async () => {
  await assert.rejects(indexPack(file.slice(0, -7)));
  const copy = Buffer.from(bytes);
  const i = copy.indexOf('IGN69');
  assert.ok(i > 0);
  copy[i] = 88;
  copy.writeUInt32LE(crc(copy.subarray(12, pack.start)), 8);
  await assert.rejects(indexPack(new Blob([copy])));
  const bad = Buffer.from(bytes);
  bad[pack.start + pack.m.inland.ranges.safety[0] + 101] ^= 1;
  await assert.rejects(readSite(await indexPack(new Blob([bad])), {}, false), /safety/);
});

test('Sweep catches thin obstacles, fallback stays locked until upload, exit keeps support', () => {
  const fake = {maximum: (x) => (Math.abs(x - 50) < 2 ? 495 : 300), level: () => 300};
  assert.equal(corridor(fake, {x: 0, z: 0}, {x: 100, z: 0}, 0.2).minimum, 509);
  const s = nav();
  meadow(s);
  guard(s, {field, site: {ready: false}}, 2, 0.016);
  assert.equal(s.km, 2);
  meadow(s);
  guard(s, survey, 2, 0.016);
  assert.ok(s.clearance.agl > 27 && s.clearance.agl < 28);
  s.evacuate = true;
  for (let i = 0; i < 165; i++) {
    const before = s.km;
    guard(s, survey, 2, 1 / 30);
    assert.ok(s.km > before && s.km < before + 0.011);
  }
  assert.ok(s.km > 2);
});

test('Complete low flight at 30Hz with a stall, no penetration or forced correction', () => {
  const s = nav();
  let lowest = Infinity,
    margin = Infinity;
  for (let i = 0; i <= 5100; i++) {
    homePose(s, i / 30);
    guard(s, survey, 2, 1 / 30);
    const c = s.clearance;
    if (c) {
      assert.equal(c.correction, 0);
      lowest = Math.min(lowest, c.agl);
      margin = Math.min(margin, c.margin);
    }
    if (i === 2100) i += 8;
  }
  assert.ok(lowest > 29 && lowest < 30 && margin > 22);
});
