import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {indexPack, localSurvey, surfacePack, TILE} from '../../bench/demo-earth/survey/format.js';
import {decodeChunk, pyramid} from '../../bench/demo-earth/survey/decode.js';
import {surveys} from '../../bench/demo-earth/survey/stream.js';
import {demand} from '../../bench/demo-earth/survey/demand.js';
import {nav} from '../../bench/demo-earth/navigation.js';
import {vermeille} from '../../bench/demo-earth/flight/vermeille.js';
import {localPoint, zone, atSite} from '../../bench/demo-earth/flight/track.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {address, CELLS} from '../../bench/demo-earth/terrain/projection.js';
import {buildPatch, STRIDE} from '../../bench/demo-earth/terrain/patch.js';

const file = readFileSync('bench/demo-earth/maps/Vermeille.earthpack');
const pack = await indexPack(new Blob([file]));
const root = await decodeChunk(pack, 0);
const survey = surfacePack(pack.m, root.h);
const data = gunzipSync(readFileSync('bench/demo-flyby/assets/collioure.gz'));
const world = decodeCoast(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
test('Vermeille centres, sea, headlands and overlap use the Flyby coordinate system', () => {
  const s = nav();
  assert.equal(localSurvey(pack.m), true);
  assert.equal(localSurvey({...pack.m, rect: [0, 0, 8000]}), false);
  for (const [x, z] of [
    [4200, 5800],
    [5750, 6300],
    [5400, 4300],
    [7230, 8200],
    [3200, 2900],
    [2000, 7777],
  ]) {
    atSite(s, x, z, 1, 1, 0);
    const {u, v} = survey.frame;
    close(u(s.up), (x - 1000) / 8000);
    close(v(s.up), (z - 2000) / 8000);
    const h = world.heightAt(x, z);
    close(survey.apply(u(s.up), v(s.up), h), h);
    close(survey.sample(s.up, Math.max(0, h) * 0.001), Math.max(0, h) * 0.001);
  }
  assert.equal(survey.apply(0, 0.5, 77), 77);
  assert.equal(survey.apply(0.2, 0.15, 77), 77);
  assert.ok(survey.apply(0.45, 0.5, 0) > 10);
  assert.ok(survey.apply(0.8, 0.5, 0) < 0);
});
test('index rejects wrong version, truncation, corrupt header and damaged payloads before publication', async () => {
  for (const byte of [0, 3, 7, 23]) {
    const bad = file.slice().map((n, i) => (i === byte ? n ^ 1 : n));
    await assert.rejects(indexPack(new Blob([bad])));
  }
  await assert.rejects(indexPack(new Blob([file.subarray(0, -1)])));
  for (const id of [0, 16]) {
    const bad = new Uint8Array(file);
    bad[pack.start + pack.m.chunks[id][0]] ^= 1;
    await assert.rejects(decodeChunk(await indexPack(new Blob([bad])), id));
  }
});
test('one indexed range per child and neighbouring texels agree in both gutters', async () => {
  const ranges = [];
  const input = {
    ...pack,
    file: {
      slice(a, b) {
        ranges.push([a, b]);
        return pack.file.slice(a, b);
      },
    },
  };
  const [a, b, c] = await Promise.all([1, 2, 5].map((i) => decodeChunk(input, i).then((r) => r.pixels)));
  assert.equal(ranges.length, 3);
  assert.ok(ranges.every(([a, b]) => b - a === 4 * TILE * TILE));
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < 8; i++) {
      assert.equal(a[4 * (j * TILE + TILE - 2) + i], b[4 * j * TILE + i]);
      assert.equal(a[4 * TILE * (TILE - 2) + j * 8 + i], c[j * 8 + i]);
    }
});
test('physical slopes point west and north on a plane rising east and south on both normal levels', () => {
  const dem = Uint16Array.from({length: 65536}, (_, i) => 2048 + 32 * (i % 256) + 64 * (i >> 8));
  for (const data of pyramid(dem, 10)) {
    const k = 4 * (Math.sqrt(data.length / 4) * 51 + 15);
    close((data[k] - 128) / 127, -0.1 / Math.sqrt(1.05), 0.005);
    close((data[k + 1] - 128) / 127, -0.2 / Math.sqrt(1.05), 0.005);
  }
});
test('shared border positions and two-sided normals match, including mixed-level vertices', () => {
  const s = nav();
  atSite(s, 4020, 6230, 0.6, 0.7, 1);
  const z = 13,
    n = 2 ** (z - 1),
    x = Math.floor((1 + s.up.y / s.up.x) * n),
    y = Math.floor((1 + s.up.z / s.up.x) * n);
  const l = address(0, z, x, y),
    r = address(0, z, x + 1, y),
    child = address(0, z + 1, 2 * (x + 1), 2 * y);
  const make = (t) => buildPatch(t, (v) => survey.sample(v, 0));
  const a = make(l),
    b = make(r),
    c = make(child),
    row = CELLS + 1;
  const vector = (buf, j, i, k = 0) => new Vector3().fromArray(buf, (j * row + i) * STRIDE + k);
  for (let j = 0; j <= CELLS; j++) {
    const p = vector(a, j, CELLS).add(l.center);
    assert.ok(p.distanceTo(vector(b, j, 0).add(r.center)) < 0.000002);
    assert.ok(vector(a, j, CELLS, 3).dot(vector(b, j, 0, 3)) > 0.99999);
    if (j <= CELLS / 2) assert.ok(p.distanceTo(vector(c, j * 2, 0).add(child.center)) < 0.000002);
  }
});
test('the coast run stays on verified terrain and genuinely leaves the old low-flight zone', () => {
  const s = nav();
  let outside = 0;
  for (let i = 0; i < 680; i++) {
    vermeille(s, i / 10);
    s.surveyZone = 0;
    if (!zone(s)) outside++;
    s.surveyZone = 1;
    const {x, z} = localPoint(s);
    assert.ok(s.km * 1000 > world.heightAt(x, z) + 5, 'land at ' + i);
    assert.ok(s.km >= 2 * (1 - zone(s)), 'floor at ' + i);
  }
  assert.ok(outside > 25);
});
test('flight priority, reversal and source resolution bound survey requests', () => {
  const base = {u: 0.39, v: 0.385, km: 0.3, du: 0, dv: 220, descent: 3, fx: 0, fz: 1, pixels: 390};
  const run = (opts, m = pack.m) => demand({...base, ...opts}, m, new Map());
  assert.equal(run({})[0], 6);
  assert.ok(run({}).length <= 8);
  assert.notDeepEqual(run({}), run({fz: -1, dv: -220}));
  assert.deepEqual(run({km: 35}), []);
  assert.deepEqual(run({}, {...pack.m, sourceRGB: 40}), []);
});
test('worker tokens, damaged replacements, cancellation, disposal and fallback preserve pose and time', async (t) => {
  const nodes = {},
    pending = [];
  globalThis.document = {querySelectorAll: () => [], getElementById: (id) => (nodes[id] ??= {checked: true})};
  globalThis.innerWidth = 520;
  globalThis.innerHeight = 320;
  t.after(() => {
    delete globalThis.document;
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  });
  class WorkerStub {
    postMessage(msg) {
      pending.push({owner: this, ...msg});
    }
    terminate() {
      this.stopped = true;
    }
  }
  const renderer = {domElement: {height: 320}, initTexture() {}, copyTextureToTexture() {}};
  const manager = surveys(renderer, WorkerStub);
  const s = nav();
  vermeille(s, 39);
  s.weatherUTC = 7137;
  const up = s.up.clone();
  const tick = () => manager.update(s, 0.05);
  await manager.open(pack.file);
  tick();
  const stale = pending.shift();
  manager.switchEngine();
  tick();
  const current = pending.shift();
  stale.owner.onmessage({data: {...stale, result: root}});
  tick();
  assert.ok(!manager.field);
  current.owner.onmessage({data: {...current, result: root}});
  tick();
  assert.ok(manager.field);
  let released = 0;
  manager.uniforms.packMap.value.addEventListener('dispose', () => released++);
  await manager.open(new Blob(['bad']));
  tick();
  assert.ok(manager.field);
  const old = pending.shift();
  manager.unload();
  old.owner.onmessage({data: {...old, result: {pixels: new Uint8Array(67600)}}});
  for (let i = 0; i < 102; i++) tick();
  assert.equal(manager.stats.cpu + manager.stats.gpu + manager.stats.pending + manager.stats.tiles, 0);
  assert.equal(manager.uniforms.packMap.value, null);
  assert.equal(zone(s), 0);
  assert.equal(s.weatherUTC, 7137);
  assert.ok(up.equals(s.up));
  assert.equal(released, 1);
  assert.ok(manager.stats.cancelled >= 2);
  manager.dispose();
});
