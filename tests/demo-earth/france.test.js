import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Journey, envelope, course} from '../../bench/demo-earth/france/flight.js';
import {tile, id, xy, ll, source, heights, at, SIDE, demand} from '../../bench/demo-earth/france/grid.js';
import {transfer, validate} from '../../bench/demo-earth/france/source.js';
import {features} from '../../bench/demo-earth/france/vectors.js';
const flat = (h) => new Float32Array(SIDE * SIDE).fill(h);
const level = (h) => heights(flat(h).buffer);
test('BIL physical metres include signed, sea, legacy overflow and Alpine values', () => {
  for (const h of [-23.75, 0, 1024, 1350, 2048, 4810, 6000]) assert.equal(at(level(h), 0.6, 0.4), h);
  const grid = flat(-12);
  grid[1] = 6000;
  grid[3] = -99999;
  grid[7] = -1540.2;
  const a = heights(grid.buffer);
  assert.equal(a.max, 6000);
  assert.equal(a.missing, 2);
  assert.ok(Number.isNaN(at(a, 3 / 128, 0)));
  for (const h of [NaN, Infinity, -Infinity, 9001, -99999]) assert.throws(() => level(h));
  assert.throws(() => heights(new ArrayBuffer(17)));
});
test('WGS84 to PM controls, roundtrip, shared raster sampling and cold demand', () => {
  for (const [lat, lon, x, y] of [
    [43.488, 2.759, 33270, 23959],
    [-20.882, 55.45, 42862, 36656],
    [4.938, -52.333, 23241, 31867],
    [42.306, 9.15, 34433, 24252],
  ]) {
    const [u, v] = xy(lat, lon);
    assert.deepEqual([Math.floor(u), Math.floor(v)], [x, y]);
    const [a, b] = ll(u, v);
    assert.ok(Math.abs(lat - a) + Math.abs(lon - b) < 1e-10);
    for (const angle of [0, 1.57, 3.14, -1.57]) {
      const rows = demand(lat, lon, angle, false);
      assert.equal(new Set(rows.map(({t, k}) => t.key + k)).size, 65);
      assert.equal(rows[0].k, 'dem');
      assert.equal(rows[0].t.z, 12);
      assert.ok(rows.some(({t, k}) => t.key === id(16, x, y) && k === 'rgb'));
    }
  }
  const bbox = (t) => new URL(source(t, 'dem')).searchParams.get('BBOX').split(',').map(Number);
  const a = bbox(tile(16, 123, 456)),
    b = bbox(tile(16, 124, 456));
  assert.ok(Math.abs(a[2] - (a[2] - a[0]) / 258 - b[0] - (b[2] - b[0]) / 258) < 0.00002);
});
test('The guard spans tiles and roof bins, rejects unknown ground, and retains coarser terrain', () => {
  const z = 16,
    x = 33001,
    y = 23002,
    [a, b] = ll(x, y + 0.5, z);
  const s = {pages: new Map()};
  s.pages.set(id(16, x, y), {dem: level(0)});
  assert.equal(envelope(s, a, b, 10), Infinity);
  s.pages.set(id(16, x - 1, y), {dem: level(2000.1)});
  assert.equal(envelope(s, a, b, 10), 2097);
  s.pages.set(id(15, x >> 1, y >> 1), {map: {box: new Float32Array(1024).fill(2300)}});
  assert.equal(envelope(s, a, b, 10), 2342);
  s.pages.delete(id(16, x, y));
  assert.equal(envelope(s, a, b, 10), Infinity);
  s.pages.set(id(14, x >> 2, y >> 2), {dem: level(2410)});
  assert.equal(envelope(s, a, b, 10), 2506);
});
test('Real IGN vector fixture yields bounded mapped buildings, lights and trees', () => {
  const bytes = readFileSync('tests/demo-earth/fixtures/st-pons.pbf');
  const v = features(Uint8Array.from(bytes).buffer, tile(15, 16635, 11979), level(300));
  assert.ok(v.count > 100 && v.lights.length === v.count * 2 && v.trees.length > 0 && v.trees.length <= 4800);
  assert.ok(v.town.every(Number.isFinite));
});
test('Flight rebase, missing ridge, recovery, takeover and non-teleporting rejoin', () => {
  const dem = level(4810),
    p = {dem, origins: {dem: 'record'}},
    stream = {pages: {get: () => p}, update() {}, sample: () => ({p, h: 4810, z: 16})};
  const f = new Journey({lat: 45.8, lon: 6.8, heading: 270, agl: 240}, stream);
  const neutral = {x: 0, y: 0, throttle: 0};
  for (let i = 0; i < 650; i++) f.advance(0.09, neutral);
  assert.ok(f.shifts >= 1 && f.lon < 6.78 && f.sim.pos.y > 4810 && Math.abs(f.bank) < 0.1);
  const prev = f.sim.pos.clone();
  stream.pages.get = () => null;
  f.advance(0.09, neutral);
  assert.deepEqual(f.sim.pos, prev);
  assert.match(f.block, /Hold/);
  stream.pages.get = () => p;
  f.advance(0.09, {...neutral, x: 1});
  assert.equal(f.auto, false);
  const last = f.sim.pos.clone();
  f.rejoin();
  assert.ok(f.auto);
  assert.deepEqual(f.sim.pos, last);
  assert.ok(course(43, 2, 43, 1) < 0);
});
test('Local fault server exercises the production bounded reader and throttling signals', async (t) => {
  const good = Buffer.from(flat(0).buffer);
  const server = createServer((req, res) => {
    if (req.url === '/limit') {
      res.writeHead(429, {'Retry-After': '7'});
      return res.end();
    }
    if (req.url === '/missing') {
      res.writeHead(404);
      return res.end();
    }
    if (req.url === '/delay') return setTimeout(() => res.end(), 80);
    res.writeHead(200, {'Content-Type': req.url === '/mime' ? 'text/xml' : 'image/x-bil;bits=32'});
    res.end(
      req.url === '/short' ? good.subarray(5) : req.url === '/large' ? Buffer.concat([good, good]) : good,
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const read = (name, signal) =>
    transfer('http://127.0.0.1:' + server.address().port + '/' + name, 'dem', signal);
  await assert.rejects(read('limit'), (e) => e.retry === 7000);
  await assert.rejects(read('missing'), (e) => e.permanent);
  await assert.rejects(read('delay', AbortSignal.timeout(10)));
  for (const name of ['short', 'large', 'mime']) await assert.rejects(read(name));
  assert.equal((await read('good')).bytes.byteLength, good.length);
  assert.throws(() => validate('rgb', 'image/jpeg', 1e7));
});
