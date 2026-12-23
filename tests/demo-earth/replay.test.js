import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeJune, MIDNIGHT} from '../../bench/demo-earth/weather/june.js';
import {direction} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';
import {createHash} from 'node:crypto';
import {DEFAULT_WEATHER_STATES, Weather} from '../../src/weather/index.js';
import {createSkyState} from '../../bench/demo-earth/weather/sky-state.js';
import {ARCHIVE, checkpoint, validateReplay, replayReader, MAX_BYTES} from '../../bench/demo-earth/weather/replay.js';
import {RULES} from '../../bench/demo-earth/weather/regime.js';
import {FOG_TWEAKS} from '../../bench/demo-earth/weather/height-fog.js';
import {rainHistory} from '../../bench/demo-earth/france/finish.js';
import {flybyFrame} from '../../bench/demo-earth/weather/flyby-field.js';

const noon = Date.UTC(2020, 5, 21, 12);
const winter = Date.UTC(2020, 11, 21, 12);
const end = Date.UTC(2020, 5, 22);
const sample = {up: direction(78, 179.9), km: 1};
const fetchBefore = global.fetch;
global.fetch = async (url) => new Response(readFileSync(url));
const atlas = await makeJune().finally(() => {
  global.fetch = fetchBefore;
});
test.after(() => atlas.dispose());

test('June solar forcing is historical even when the visible sun moves to December', () => {
  for (const [lat, lon, summer, december] of [
    [78, 179.9, 0.198272, -0.579798],
    [-33.86, 151.2, -0.886131, -0.448713],
  ]) {
    const up = direction(lat, lon);
    atlas.update(noon, 0, sample, true, false);
    const before = atlas.explain(up);
    atlas.update(winter, 0, sample, true, false);
    assert.deepEqual(atlas.explain(up), before);
    assert.ok(Math.abs(before.sun - summer) < 1e-5);
    assert.ok(Math.abs(skyAt(winter, up, 1).sun.dot(up) - december) < 1e-5);
  }
});

test('the weather record names its own UTC, separately from the visible sky', () => {
  atlas.update(winter, 0, sample, true, false);
  assert.equal(atlas.clock.sunUtcMs, winter);
  assert.equal(atlas.clock.validUtcMs, noon);
  assert.equal(atlas.clock.runUtcMs, null);
  assert.equal(atlas.clock.kind, 'reanalysis');
  assert.match(atlas.clock.describe(), /2020-12-21.*\n.*2020-06-21/);
});

test('replay reaches the actual next midnight and holds, June baseline loops deliberately', () => {
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.atBay.hour, 0);
  atlas.clock.replay(noon, noon);
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.atBay.hour, 24);
  assert.equal(atlas.clock.validUtcMs, end);
  assert.deepEqual(atlas.uniforms.weatherTime.value.toArray().slice(0, 3), [4, 5, 1]);
  atlas.update(end + 1, 0, sample, true, false);
  assert.match(atlas.clock.describe(), /held/i);
  atlas.clock.loop();
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.clock.validUtcMs, MIDNIGHT);
});

const states = [...DEFAULT_WEATHER_STATES, {...DEFAULT_WEATHER_STATES[1], name: 'snowy', rain: 0, snow: 1}];
function session() {
  const local = new Weather({states, seed: 17});
  const sky = createSkyState(atlas, states, local);
  const data = checkpoint({
    savedUtcMs: winter,
    sunUtcMs: winter,
    validUtcMs: noon,
    advance: false,
    daySeconds: 720,
    sky: sky.snapshot(),
    fog: FOG_TWEAKS,
    rules: RULES,
    layers: [1, 1, 1],
    clouds: true,
    fastWind: false,
    phase: {clock: 12, front: 1, shore: 120, wind: [3, 4], fog: [2, 1], axis: [1, 0], drift: [0, -1, 2, 3]},
    surface: [['14/0/1', 0.5, 2]],
    formation: 'weather',
  });
  return {data, sky};
}
test('the replay revision pins every embedded weather asset', () => {
  for (const [file, revision] of Object.entries(ARCHIVE)) {
    const bytes = readFileSync(new URL('../../bench/demo-earth/maps/' + file, import.meta.url));
    assert.equal(
      createHash('sha1')
        .update('blob ' + bytes.length + '\0')
        .update(bytes)
        .digest('hex'),
      revision,
    );
  }
});
test('a saved zero is valid, missing, expired, malformed and untrusted fields are atomic failures', () => {
  const {data, sky} = session();
  data.sky.locks.rainLock = true;
  const before = sky.snapshot();
  assert.equal(validateReplay(JSON.parse(JSON.stringify(data)), sky).sky.locks.rainValue, 0);
  for (const breakIt of [
    (r) => delete r.sky.locks.rainValue,
    (r) => (r.sky.locks.rainValue = null),
    (r) => (r.units.base = 'ft'),
    (r) => (r.seed = 2),
    (r) => (r.source.expiresUtcMs = 0),
    (r) => (r.source.revision['air.gz'] = 'wrong'),
    (r) => (r.surface[0][1] = NaN),
    (r) => r.version++,
    (r) => (r.validUtcMs = end + 1),
    (r) => (r.sky.planet.weights.clear = 1),
    (r) => (r.sky.local = r.sky.planet),
    (r) => (r.sky.planet.time = Infinity),
    (r) => r.phase.drift.pop(),
    (r) => (r.rules.snow[0] = NaN),
    (r) => (r.rules.closedCover[0] = 10),
    (r) => (r.rules.streetWind[3] = 0),
    (r) => (r.fog.amount = 8),
    (r) => (r.extra = 'path'),
  ]) {
    const broken = structuredClone(data);
    breakIt(broken);
    assert.throws(() => validateReplay(broken, sky));
    assert.deepEqual(sky.snapshot(), before);
  }
});
test('wetness uses relative age across restore and keys do not bleed into another cell', () => {
  const a = rainHistory(),
    b = rainHistory();
  a.step(3);
  a.sample('14/0/1', 1, 3);
  a.step(30);
  b.restore(a.snapshot());
  assert.equal(a.sample('14/0/1', 0, 1), b.sample('14/0/1', 0, 1));
  assert.equal(b.sample('14/1/1', 0, 1), 0);
});
test('out-of-order completion, oversized and truncated files cannot displace a valid replay', async () => {
  const {data, sky} = session();
  let resolve,
    committed = 0,
    failed = 0;
  const reader = replayReader(
    sky,
    () => committed++,
    () => failed++,
  );
  const late = reader.open({size: 10, text: () => new Promise((r) => (resolve = r))});
  await reader.open(new Blob([JSON.stringify(data)]));
  resolve(JSON.stringify(data));
  await late;
  await reader.open(new Blob(['{']));
  await reader.open({size: MAX_BYTES + 1});
  assert.deepEqual([committed, failed], [1, 2]);
});
test('instant restore, zero lock and smooth return work on both sides of the date line and in Sydney', () => {
  for (const [lat, lon] of [
    [78, 179.9],
    [78, -179.9],
    [-33.86, 151.2],
    [43.47, 2.58],
  ]) {
    const {sky, data} = session();
    const s = {sky, up: direction(lat, lon), km: 1};
    const sun = skyAt(winter, s.up, 1).sun;
    const frame = (dt) => atlas.update(winter, dt, s, true, false, sun);
    atlas.clock.replay(winter, noon);
    atlas.restoreDrift(data.phase.drift);
    sky.restore(data.sky, true);
    frame(0);
    const rain = sky.rain,
      base = sky.base;
    assert.deepEqual(atlas.uniforms.cellPhase.value.toArray(), data.phase.drift);
    sky.choose('rainy');
    frame(7);
    assert.equal(sky.rain, 0.65);
    const wet = sky.snapshot();
    wet.locks.rainLock = true;
    sky.restore(wet, true);
    frame(0);
    assert.equal(sky.rain, 0);
    sky.choose('snowy');
    frame(7);
    assert.equal(sky.weights.snowy, 1);
    sky.restore(data.sky, false);
    frame(3);
    assert.ok(sky.weights.snowy > 0 && sky.weights.snowy < 1);
    frame(3);
    assert.equal(sky.rain, rain);
    assert.equal(sky.base, base);
    assert.equal(sky.amount, null);
  }
});

test('the first frame consumes the saved low-cloud drift exactly once after a rebase', () => {
  const frame = flybyFrame();
  const up = direction(-33.86, 151.2);
  frame.move(sample.up, 700, [12, 3], 0);
  frame.restoreWind([42, -13]);
  frame.move(up, 100, [3, -2], 1);
  assert.deepEqual(frame.wind.toArray(), [42, -13]);
  frame.move(up, 101, [3, -2], 1);
  assert.deepEqual(frame.wind.toArray(), [45, -11]);
});

test('a saved mid-transition preset continues on the same weights without a second clock', () => {
  const {sky, data} = session();
  const s = {sky, up: direction(45.9, 6.1), km: 1};
  const frame = (dt) => sky.update(s, dt, skyAt(noon, s.up, 1).sun);
  sky.choose('rainy');
  frame(1);
  sky.choose('clear');
  frame(2);
  data.sky = sky.snapshot();
  validateReplay(data, sky);
  frame(2);
  const expected = [sky.rain, sky.amount];
  sky.choose('snowy');
  frame(10);
  sky.restore(data.sky, true);
  frame(2);
  assert.deepEqual([sky.rain, sky.amount], expected);
  assert.equal(data.sky.planet.elapsed, 2);
});

test('June never stores a local preset left by shader warmup', () => {
  const local = new Weather({states, seed: 17});
  local.transitionTo('rainy', {seconds: 0});
  const sky = createSkyState(atlas, states, local);
  assert.equal(sky.snapshot().local, null);
  sky.choose('snowy');
  assert.equal(sky.snapshot().local.target, 'snowy');
  sky.choose('june');
  assert.equal(sky.snapshot().local, null);
});

test('surface wind interpolates through north at the date line in the last replay interval', () => {
  // Encode approximately 359° and 1° at 18 and 24 UTC on the north face.
  // Change only the two components of the 10 m wind, keeping the real sampler.
  const texture = atlas.uniforms.weatherCube.value.image;
  const {width, data} = texture;
  const side = (width - 1) / 2;
  const slab = width * width * 4;
  const saved = data.slice();
  try {
    for (const [slot, east] of [
      [4, -1],
      [5, 1],
    ]) {
      const start = (36 + 6 * slot + 4) * slab;
      for (let y = 0; y < side; y++)
        for (let x = side; x < side * 2; x++) {
          const i = start + (y * width + x) * 4;
          data[i + 2] = 128 + east;
          data[i + 3] = 128 + 57;
        }
    }
    atlas.clock.replay(winter, end - 6 * 3600000);
    for (const [h, expected] of [
      [0, -1 / 3],
      [3, 0],
      [6, 1 / 3],
    ]) {
      atlas.update(winter + h * 3600000, 0, sample, true, false);
      for (const lon of [-179.999, 179.999]) {
        const [east, north] = atlas.vector(direction(78, lon), 0);
        assert.ok(Math.abs(east - expected) < 1e-6);
        assert.ok(Math.abs(north - 19) < 1e-6);
      }
    }
  } finally {
    data.set(saved);
    atlas.clock.loop();
  }
});
