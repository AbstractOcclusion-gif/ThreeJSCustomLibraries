import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {detailWeights} from '../../bench/demo-earth/france/detail.js';
import {LOW, NODES, createHarmony, lowColours} from '../../bench/demo-earth/france/harmony.js';

// Fields and woods, the same ground for every provider, in squared colour per z16 cell.
const ground = (x, y) => {
  const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1,
    wood = Math.sin(x / 9) * Math.sin(y / 7) > 0.3;
  return wood ? [0.03, 0.07, 0.025] : [0.2 + 0.2 * r, 0.2 + 0.12 * r, 0.08 + 0.06 * r];
};
const CASTS = {IGN: [1.21, 1.04, 0.77], PNOA: [0.61, 0.76, 0.74], EOX: [0.71, 0.81, 0.64]};
const page = (z, x, y, name, cast = CASTS[name]) => {
  const n = LOW[z],
    k = 2 ** (16 - z) / n,
    low = new Float32Array(4 * n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = ground((x * n + i) * k, (y * n + j) * k);
      for (let q = 0; q < 3; q++) low[4 * (j * n + i) + q] = c[q] * cast[q];
      low[4 * (j * n + i) + 3] = 1;
    }
  return [`${z}/${x}/${y}`, {z, x, y, page: `${z}/${x}/${y}`, origins: {rgb: name}, rgb: {low}}];
};
// France north of a z12 row, Spain south of it.
const X = 2080,
  Y = 1512;
const scene = [page(10, X >> 2, Y >> 2, 'EOX')];
for (let i = 0; i < 4; i++) {
  scene.push(page(12, X + i, Y, 'IGN'), page(12, X + i, Y + 1, 'IGN'));
  scene.push(page(12, X + i, Y + 2, 'PNOA'), page(12, X + i, Y + 3, 'PNOA'));
}
const run = (pages, seconds = 20) => {
  const h = createHarmony();
  h.tweaks.strength = 1;
  for (let t = 0; t < seconds; t += 0.25) h.update(pages, 0.25);
  return h;
};
const gains = (h, name, p) => {
  const out = Array.from({length: NODES * NODES}, () => new Vector3());
  h.write(out, name + (p.z <= 12 ? ' far' : ' near'), p);
  return out.map((v) => v.toArray().map((g) => g * g));
};

test('both sides of a border end up with the cast of the common reference', () => {
  const h = run(new Map(scene)),
    north = gains(h, 'IGN', {z: 12, x: X + 1, y: Y + 1}).slice(-NODES),
    south = gains(h, 'PNOA', {z: 12, x: X + 1, y: Y + 2}).slice(0, NODES);
  let before = 0,
    after = 0;
  north.forEach((g, i) =>
    g.forEach((v, c) => {
      before = Math.max(before, Math.abs(Math.log(CASTS.IGN[c] / CASTS.PNOA[c])));
      after = Math.max(after, Math.abs(Math.log((CASTS.IGN[c] * v) / (CASTS.PNOA[c] * south[i][c]))));
    }),
  );
  assert.ok(before > 0.3 && after < 0.02, `${before} → ${after}`);
});

test('neighbours share their gains and the order of arrival does not matter', () => {
  const h = run(new Map(scene)),
    west = gains(h, 'IGN', {z: 12, x: X, y: Y}),
    east = gains(h, 'IGN', {z: 12, x: X + 1, y: Y});
  for (let j = 0; j < NODES; j++) assert.deepEqual(west[j * NODES + NODES - 1], east[j * NODES]);
  const other = gains(run(new Map([...scene].reverse())), 'IGN', {z: 12, x: X, y: Y});
  west.flat().forEach((v, i) => assert.ok(Math.abs(v - other.flat()[i]) < 1e-9));
});

test('without a reference, with the switch off, or for the reference itself nothing changes', () => {
  const none = run(new Map(scene.slice(1))),
    h = run(new Map(scene)),
    tile = {z: 12, x: X, y: Y};
  assert.ok(
    gains(none, 'IGN', tile)
      .flat()
      .every((v) => v === 1),
  );
  assert.ok(
    gains(h, 'EOX', tile)
      .flat()
      .every((v) => v === 1),
  );
  h.tweaks.on = false;
  assert.ok(
    gains(h, 'IGN', tile)
      .flat()
      .every((v) => v === 1),
  );
});

test('a new neighbour eases in instead of jumping', () => {
  const pages = new Map(scene.slice(0, 2)),
    h = run(pages),
    tile = {z: 12, x: X, y: Y},
    first = gains(h, 'IGN', tile).flat();
  scene.slice(2).forEach(([k, p]) => pages.set(k, p));
  h.update(pages, 1 / 30);
  gains(h, 'IGN', tile)
    .flat()
    .forEach((v, i) => assert.ok(Math.abs(v - first[i]) < 0.02));
});

test('water, clouds and gaps are left out of the average', () => {
  const side = 4,
    pixels = new Uint8ClampedArray(4 * side * side);
  const put = (i, c) => pixels.set([...c, 255], 4 * i);
  for (let i = 0; i < side * side; i++) put(i, [102, 102, 51]);
  put(0, [10, 40, 80]);
  put(1, [250, 250, 250]);
  put(2, [0, 0, 0]);
  const [r, g, b, w] = lowColours(pixels, side, 1);
  assert.ok(Math.abs(r - 0.16) < 1e-6 && Math.abs(g - 0.16) < 1e-6 && Math.abs(b - 0.04) < 1e-6);
  assert.equal(w, 13 / 16);
});

test('switching off colour matching skips arrivals and solves the current set on return', () => {
  const h = createHarmony(), pages = new Map(scene);
  h.tweaks.on = false;
  h.update(pages, 1);
  assert.equal(h.counters.solves, 0);
  h.tweaks.on = true;
  h.update(pages, 20);
  assert.equal(h.counters.solves, 1);
  h.update(pages, 1);
  assert.equal(h.counters.solves, 1);
  assert.deepEqual(gains(h,'IGN',scene[1][1]), gains(runDefault(), 'IGN',scene[1][1]));
  function runDefault() {
    const other=createHarmony();
    other.update(pages, 20);
    return other;
  }
});

test('another mosaic at small scale gets its own correction, and children agree with their parent', () => {
  const NEAR = [0.9, 1.3, 1.1],
    pages = new Map(scene),
    near = {z: 14, x: 4 * X + 1, y: 4 * Y + 1};
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) pages.set(...page(14, 4 * X + i, 4 * Y + j, 'IGN', NEAR));
  const h = run(pages),
    close = gains(h, 'IGN', near),
    wide = gains(h, 'IGN', {z: 12, x: X, y: Y});
  for (let c = 0; c < 3; c++) {
    assert.ok(Math.abs(Math.log((close[12][c] * NEAR[c]) / CASTS.EOX[c])) < 0.02);
    assert.ok(Math.abs(Math.log((wide[12][c] * CASTS.IGN[c]) / CASTS.EOX[c])) < 0.02);
  }
  const child = gains(h, 'IGN', {z: 16, x: 4 * near.x, y: 4 * near.y});
  child[0].forEach((v, c) => assert.ok(Math.abs(v - close[0][c]) < 1e-9));
});

test('one odd place cannot pull its tile far from the rest of the set', () => {
  const pages = new Map(scene.map(([k, p]) => [k, {...p, rgb: {low: p.rgb.low.slice()}}])),
    odd = pages.get(`12/${X}/${Y}`).rgb.low;
  for (let k = 0; k < odd.length; k += 4) for (let c = 0; c < 3; c++) odd[k + c] *= c === 2 ? 0.2 : 0.5;
  const plain = gains(run(new Map(scene)), 'IGN', {z: 12, x: X, y: Y}).flat(),
    pulled = gains(run(pages), 'IGN', {z: 12, x: X, y: Y}).flat();
  pulled.forEach((v, i) => assert.ok(v / plain[i] < 1.6 && v / plain[i] > 0.7, String(v / plain[i])));
});

test('a neutral draw skips its grid and resets the colours borrowed by finer pages', () => {
  const h = createHarmony(), tile = scene[1][1];
  const out = Array.from({length: NODES * NODES}, () => new Vector3());
  const write = (name, active) => {
    assert.equal(h.write(out, name, tile), active);
    assert.equal(out.some(v => v.x !== 1 || v.y !== 1 || v.z !== 1), active);
  };
  write('IGN far', false);
  h.update(new Map(scene), 20);
  write('IGN far', true);
  write('EOX far', false);
  write('IGN far', true);
  h.tweaks.strength = 0;
  write('IGN far', false);
  h.tweaks.strength = .9;
  write('IGN far', true);
  h.tweaks.on = false;
  write('IGN far', false);
});

test('photo detail keeps the old per-pixel weights across fallback and resolution changes', () => {
  const out = new Vector3();
  for (const metres of [0, .25, .26, .86, .9, 1.4, 3, 3.45, 4, 5, 10, 20, 27, .86, 0]) {
    const ramp = (a, b) => {
      const t = Math.max(0, Math.min(1, (metres - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const bands = [ramp(3, 20), ramp(.9, 5), ramp(.25, 1.4)];
    const scale = (1 - .45 * ramp(4, 20)) / Math.sqrt(Math.max(1, bands.reduce((n, x) => n + x*x, 0)));
    detailWeights(out, metres);
    bands.forEach((value, i) => assert.ok(Math.abs(value * scale - out.getComponent(i)) < 1e-7));
  }
});

test('fine arrivals only rebuild their mosaic and reference changes invalidate every dependent set', () => {
  const pages = new Map(scene), h = run(pages);
  const old = [h.revisionOf('IGN far'), h.revisionOf('PNOA far')];
  const [id, near] = page(16, 16 * X, 16 * Y, 'IGN');
  pages.set(id, near);
  h.update(pages, 20);
  assert.deepEqual([h.revisionOf('IGN far'), h.revisionOf('PNOA far')], old);
  const first = h.revisionOf('IGN near');
  assert.ok(first > 0);
  pages.set(id, page(16, near.x, near.y, 'IGN', [.75, 1, 1])[1]);
  h.update(pages, 20);
  assert.ok(h.revisionOf('IGN near') > first);
  const count = h.counters.mosaics;
  const [key, ref] = scene[0];
  pages.delete(key);
  h.update(pages, 20);
  assert.equal(h.counters.mosaics, count);
  pages.set(key, {...ref, rgb: {low: ref.rgb.low.slice()}});
  h.update(pages, 20);
  assert.equal(h.counters.mosaics, count + 3);
  assert.deepEqual(gains(h, 'IGN', near), gains(run(pages), 'IGN', near));
});

test('moving an image between providers invalidates the old and new mosaics on the same frame', () => {
  const pages = new Map(scene), h = run(pages);
  const [id, tile] = scene[1];
  pages.set(id, {...tile, origins: {rgb: 'Cache · PNOA'}});
  const before = h.counters.mosaics;
  h.update(pages, 20);
  assert.equal(h.counters.mosaics, before + 2);
  const fresh = run(pages);
  for (const name of ['IGN', 'PNOA']) assert.deepEqual(gains(h, name, tile), gains(fresh, name, tile));
  pages.delete(id);
  h.update(pages, 20);
  assert.equal(h.counters.mosaics, before + 3);
});
