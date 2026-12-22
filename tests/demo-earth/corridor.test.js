import {excursion} from '../../bench/demo-earth/flight/regions.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {indexPack, localSurvey, surfacePack, TILE} from '../../bench/demo-earth/survey/format.js';
import {decodeChunk} from '../../bench/demo-earth/survey/decode.js';
import {evolve, freeSlot} from '../../bench/demo-earth/survey/pages.js';
import {nearby} from '../../bench/demo-earth/survey/library.js';
import {portbou} from '../../bench/demo-earth/survey/portbou.js';
import {readRange} from '../../bench/demo-earth/survey/ranges.js';
import {address, children, CELLS as N} from '../../bench/demo-earth/terrain/projection.js';
import {buildPatch, STRIDE} from '../../bench/demo-earth/terrain/patch.js';
import {ramp} from '../../bench/demo-earth/terrain/morph.js';
import {border} from '../../bench/demo-earth/flight/vermeille.js';
import {localPoint, zone} from '../../bench/demo-earth/flight/track.js';
import {direction, nav} from '../../bench/demo-earth/navigation.js';

const file = readFileSync('bench/demo-earth/maps/Costa-Brava.earthpack');
const pack = await indexPack(new Blob([file]));
const root = await decodeChunk(pack, 0);
const region = surfacePack(pack.m, root.h);
const data = gunzipSync(readFileSync('bench/demo-earth/maps/portbou.gz'));
const shore = portbou(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));

test('nine verified regional roots align at shared edges and recover a known sea and ridge', () => {
  assert.ok(localSurvey(pack.m));
  assert.equal(pack.m.chunks.length, 153);
  assert.equal(root.h.length, 768 * 768);
  for (const i of [60, 255, 256, 511, 512, 687])
    for (const j of [80, 255, 256, 511, 512, 685]) {
      const h = region.apply((i + 0.5) / 768, (j + 0.5) / 768, 0);
      assert.ok(Math.abs(h - (root.h[i + j * 768] / 32 - 64)) < 1e-5);
    }
  assert.equal(region.sample(direction(42.31, 3.31), 1), 0);
  const point = region.sample(direction(42.319, 3.316), 0);
  assert.ok(point > 0.05 && point < 0.1);
  assert.ok(!localSurvey({...pack.m, chunks: pack.m.chunks.map((r, i) => (i === 8 ? [r[0], r[1], 0] : r))}));
});
test('transport ink and gutter pixels meet across a survey boundary', async () => {
  const [a, b] = await Promise.all([4, 5].map((i) => decodeChunk(pack, i).then((r) => r.pixels)));
  for (let j = 0; j < TILE; j++)
    assert.deepEqual(a.slice(4 * (j * TILE + 128), 4 * (j * TILE + 130)), b.slice(4 * j * TILE, 4 * j * TILE + 8));
  const both = await Promise.all([1, 2, 3, 13, 14, 15, 25, 26, 27, 37, 38, 39].map((i) => decodeChunk(pack, i)));
  const alpha = both.flatMap((r) => Array.from(r.pixels.filter((_, i) => i % 4 === 3)));
  assert.ok(alpha.some((a) => a > 156));
  assert.ok(alpha.some((a) => a < 108));
});
test('a damaged compressed child or ninth root is rejected', async () => {
  for (const id of [0, 144]) {
    const bad = Uint8Array.from(file);
    bad[pack.start + pack.m.chunks[id === 0 ? 8 : 152][0]] ^= 1;
    await assert.rejects(decodeChunk(await indexPack(new Blob([bad])), id));
  }
});
test('Portbou shelf and low-flight floor distinguish the real harbour from inland terrain', () => {
  const image = {data: new Uint8Array(1024 * 1024 * 4), width: 1024};
  shore.attach({traverse: (fn) => fn({material: {uniforms: {terrainMorph: {}, wideShelf: {value: {image}}}}})});
  for (const [x, z, water] of [
    [6600, 11450, true],
    [6900, 11350, true],
    [5900, 11500, false],
    [6350, 11800, false],
  ]) {
    assert.equal(shore.sample(x, z, 0) < 0, water);
    assert.equal(image.data[4 * (Math.floor(z / 31.25 + 512) * 1024 + Math.floor(x / 31.25 + 512))] > 32, water);
    assert.ok(Math.abs(shore.sample(x, z, 0) - region.apply((x - 1000) / 24000, (z - 4000) / 24000, 0)) < 0.001);
  }
  const s = nav();
  s.portZone = s.surveyZone = 1;
  for (let i = 0; i < 1140; i++) {
    border(s, i / 10);
    const {x, z} = localPoint(s);
    assert.ok(s.km >= 2 * (1 - zone(s)) - 0.00001, 'unsafe apron at ' + i);
    if (z > 9500 && s.km < 2) assert.ok(s.km * 1000 > shore.sample(x, z, 0) + 5);
  }
});
test('reversal rescues a fading page and holds the GPU slot until the old detail is gone', () => {
  const slots = new Float32Array(144),
    cache = new Map([[3, {slot: 0, opacity: 1}]]);
  assert.equal(evolve(cache, slots, [], 0.12), 0);
  assert.equal(slots[2], 1.25);
  assert.equal(freeSlot(cache, 1), -1);
  evolve(cache, slots, [3], 0.3);
  assert.equal(slots[2], 1.5);
  assert.equal(evolve(cache, slots, [], 0.3), 1);
  assert.equal(freeSlot(cache, 1), 0);
  assert.equal(slots[2], 0);
});
test('morph starts on the actual parent triangle and ends on the child after 350 ms', () => {
  const parent = address(0, 10, 530, 600);
  const height = (v) => 0.5 + 0.45 * Math.sin(v.z * 32000);
  const a = buildPatch(parent, height);
  const point = (data, i, j, offset = 0) => new Vector3().fromArray(data, STRIDE * (i + j * (N + 1)) + offset);
  for (const t of children(parent)) {
    const b = buildPatch(t, height);
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        const u = ((t.x % 2) * N) / 2 + i / 2,
          v = ((t.y % 2) * N) / 2 + j / 2;
        const c = point(a, Math.ceil(u), Math.floor(v))
          .lerp(point(a, Math.floor(u), Math.ceil(v)), 0.5)
          .add(parent.center);
        const d = point(b, i, j)
          .add(point(b, i, j, 8))
          .add(t.center);
        assert.ok(c.distanceTo(d) < 0.000002);
      }
    const m = {userData: {tile: t}};
    ramp(m, new Set([parent.id]), 350, 50, true);
    assert.equal(m.userData.refine, 0);
    ramp(m, new Set([t.id]), 350, 400, true);
    assert.equal(m.userData.refine, 1);
  }
});
test('a catalogued region retains priority in overlaps and changes on leaving', () => {
  const e = {frame: region.frame},
    a = {frame: {...region.frame, u: (n) => region.frame.u(n) - 0.75}};
  assert.equal(nearby([e, a], e, direction(42.35, 3.36)), e);
  assert.equal(nearby([e, a], e, direction(42.35, 3.45)), a);
});
test('HTTP full bodies and wrong offsets cannot masquerade as indexed bytes', async (t) => {
  const file = {url: 'https://example.invalid/fixture.earthpack', version: 'a', size: 64};
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async () => new Response('1234');
  await assert.rejects(readRange(file, 2, 6));
  globalThis.fetch = async () => new Response('1234', {status: 206, headers: {'Content-Range': 'bytes 0-3/64'}});
  await assert.rejects(readRange(file, 2, 6));
  globalThis.fetch = async (_, options) => {
    assert.equal(options.headers.Range, 'bytes=2-5');
    return new Response('1234', {status: 206, headers: {'Content-Range': 'bytes 2-5/64'}});
  };
  assert.equal(await (await readRange(file, 2, 6)).text(), '1234');
});

test('regional tours stay inside the highland survey and outside the Flyby envelope', () => {
  for (const [name, lat, lon, high] of [
    ['Lacabarède · Thoré', 43.4696, 2.58165, 1.22],
    ['Pico · Açores', 38.47, -28.4, 2.34],
  ]) {
    const trip = excursion(name);
    const s = nav();
    const centre = direction(lat, lon);
    for (let frame = 0; frame <= 10 * trip.seconds; frame++) {
      trip.sample(s, frame / 10);
      assert.ok(s.up.angleTo(centre) * 6371 < 9);
      assert.ok(s.km > Math.max(2, high + 0.75));
      assert.equal(zone(s), 0);
      assert.ok(Math.abs(s.north.dot(s.east)) < 1e-8);
    }
  }
  assert.equal(excursion('Unfamiliar region'), undefined);
});
