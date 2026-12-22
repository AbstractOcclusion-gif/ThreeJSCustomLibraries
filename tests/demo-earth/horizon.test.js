import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readSurvey} from '../../scripts/earth/surveys.mjs';
import {nav} from '../../bench/demo-earth/navigation.js';
import {indexPack, crc} from '../../bench/demo-earth/survey/format.js';
import {decodePage, key, address} from '../../bench/demo-earth/horizon/format.js';
import {sweep, horizonField, protect} from '../../bench/demo-earth/horizon/field.js';
import {routes, probePose} from '../../bench/demo-earth/horizon/route.js';
import {pageCache} from '../../bench/demo-earth/horizon/cache.js';
import {plan, CAP} from '../../bench/demo-earth/horizon/demand.js';
import {sha256} from '../../bench/demo-earth/horizon/vendor/sha256.js';
import {readRange} from '../../bench/demo-earth/survey/ranges.js';
const bytes = readSurvey('Horizon');
const file = new Blob([bytes]),
  pack = await indexPack(file),
  meta = pack.m.horizon;
const core = horizonField(meta),
  rows = meta.pages;
const get = async (a, b) =>
  decodePage(
    file,
    pack.start,
    rows.find((r) => r[1] === a && r[2] === b),
    false,
  );
for (const [a, b] of [
  [-1, -1],
  [0, -1],
  [-1, 0],
  [0, 0],
])
  core.pages.set(key(a, b), await get(a, b));

test('Horizon reviewed header, offline fallback, truncated range, corrupt object and forged directory', async () => {
  assert.equal(
    sha256(bytes.subarray(12, pack.start)),
    await (await import('../../bench/demo-earth/horizon/format.js')).sha(bytes.subarray(12, pack.start)),
  );
  const bad = Buffer.from(bytes);
  bad[pack.start + rows[0][0] + 99] ^= 1;
  await assert.rejects(decodePage(new Blob([bad]), pack.start, rows[0], false));
  await assert.rejects(indexPack(file.slice(0, -1)));
  bad[bad.indexOf('IGN69')] = 88;
  bad.writeUInt32LE(crc(bad.subarray(12, pack.start)), 8);
  await assert.rejects(indexPack(new Blob([bad])));
});
test('Common edge codes, normals and dyadic coarse samples agree. Whole objects replay identically', async () => {
  const p = core.at(-2, -95),
    q = core.at(0, -95);
  assert.equal(address(-0.01, 0), '-1,0');
  for (let i = 0; i < 257; i++) {
    const offset = i * 257 * 4;
    assert.deepEqual(p.topo.subarray(offset + 1024, offset + 1028), q.topo.subarray(offset, offset + 4));
  }
  const back = await get(-1, -1);
  for (const k of ['town', 'trees', 'cables', 'safety', 'ground', 'mask']) assert.deepEqual(p[k], back[k]);
  assert.ok(core.level(-4, -155) < 325 && core.maximum(-4, -155) > 327);
});
test('Union clearance crosses four pages, holds before a missing corner, climbs on unload', () => {
  const s = nav();
  probePose(s, [-90, -70, 430, 72, 90]);
  protect(s, core, null, 0.04, 2);
  const prev = s.clearance;
  probePose(s, [110, 90, 430, 72, 90]);
  protect(s, core, prev, 0.45, 2);
  assert.ok(!s.clearance.hold && s.km < 0.5);
  const missing = core.pages.get('0,0');
  core.pages.delete('0,0');
  assert.equal(core.maximum(-3, -3), Infinity);
  protect(s, core, prev, 0.45, 2);
  assert.equal(s.clearance.reason, 'Coverage hold');
  assert.equal(s.clearance.x, prev.x);
  s.evacuate = true;
  protect(s, core, s.clearance, 0.05, 2);
  assert.ok(s.km > 0.43 && s.km < 0.45);
  core.pages.set('0,0', missing);
});
test('A 320 metre stall still sweeps a narrow obstacle and a missing neighbor', () => {
  const from = {x: -180, z: 0},
    to = {x: 140, z: 0};
  const mock = {level: () => 300, maximum: (x) => (Math.abs(x - 50) < 2 ? 495 : 300)};
  assert.equal(sweep(mock, from, to, 0.32).minimum, 509);
  mock.maximum = (x) => (x > 140 ? Infinity : 300);
  assert.equal(sweep(mock, from, to, 0.32), null);
});
test('Return to D52 includes roll, weather clock remains independent, station within two metres', () => {
  const s = nav();
  s.homeTime = 417;
  s.weatherUTC = 82;
  const fn = routes.full[0];
  for (const [t, x, z] of [
    [7, 178, -100],
    [145, -7343, -1048],
    [323, -16726, -3243],
    [726, 178, -100],
  ]) {
    fn(s, t);
    const p = core.point(s.up);
    assert.ok(Math.hypot(p.x - x, p.z - z) < 2);
    if (t === 7 || t === 726) {
      assert.equal(Math.abs(s.roll), 0);
      assert.ok(Math.abs(s.km - 0.415) < 1e-6);
    }
    assert.equal(s.homeTime, 417);
    assert.equal(s.weatherUTC, 82);
  }
});
test('Bounded reversal, late decoded page disposal, interrupted upload and worker termination', async () => {
  const s = nav();
  routes.boundary[0](s, 0);
  const p = core.point(s.up);
  const run = (fx) => plan(rows, p, {fx, fz: 0}, new Map(), 420, 520, 414, null).map((r) => r.id);
  assert.notDeepEqual(run(-1), run(1));
  assert.ok(run(1).length < CAP);
  let operation,
    closed = 0,
    stopped = false;
  class Worker {
    postMessage(m) {
      operation = {...m, owner: this};
    }
    terminate() {
      stopped = true;
    }
  }
  const field = horizonField(meta);
  const cache = pageCache(pack, field, {domElement: {height: 410}, initTexture() {}}, Worker);
  const finish = async () => {
    const {token, row, owner} = operation;
    const d = await decodePage(file, pack.start, row, false);
    d.photo = {
      close() {
        closed++;
      },
    };
    owner.onmessage({data: {token, data: d}});
  };
  cache.tick(s, 0.05);
  cache.invalidate();
  await finish();
  assert.equal(closed, 1);
  cache.tick(s, 0.05);
  await finish();
  s.pauseUploads = true;
  for (let i = 0; i < 30; i++) cache.tick(s, 0.05);
  assert.equal(field.pages.size, 0);
  s.pauseUploads = false;
  for (let i = 0; i < 3; i++) cache.tick(s, 0.05);
  assert.equal(field.pages.size, 1);
  cache.dispose();
  assert.equal(closed, 2);
  assert.equal(field.pages.size, 0);
  assert.ok(stopped);
});
test('HTTP range transport checks status, size, revision isolation and offline failure', async (t) => {
  const orig = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = orig;
  });
  const remote = {url: 'https://example.invalid/mock', version: 'a'.repeat(64), size: 18};
  globalThis.fetch = async () => new Response('abcd', {status: 206, headers: {'Content-Range': 'bytes 4-7/18'}});
  assert.equal(await (await readRange(remote, 4, 8)).text(), 'abcd');
  for (const status of [200, 206]) {
    globalThis.fetch = async () => new Response('a', {status, headers: {'Content-Range': 'bytes 4-7/18'}});
    await assert.rejects(readRange({...remote, version: 'b'.repeat(64)}, 4, 8));
  }
  globalThis.fetch = async () => {
    throw Error('offline');
  };
  await assert.rejects(readRange(remote, 4, 8));
});
