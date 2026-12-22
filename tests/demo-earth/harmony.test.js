import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {LOW, NODES, createHarmony, lowColours} from '../../bench/demo-earth/france/harmony.js';

// Fields and woods, the same ground for every provider, in squared colour per z16 cell.
const ground = (x, y) => {
  const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1,
    wood = Math.sin(x / 9) * Math.sin(y / 7) > 0.3;
  return wood ? [0.03, 0.07, 0.025] : [0.2 + 0.2 * r, 0.2 + 0.12 * r, 0.08 + 0.06 * r];
};
const CASTS = {IGN: [1.21, 1.04, 0.77], PNOA: [0.61, 0.76, 0.74], EOX: [0.71, 0.81, 0.64]};
const page = (z, x, y, name) => {
  const n = LOW[z],
    k = 2 ** (16 - z) / n,
    low = new Float32Array(4 * n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = ground((x * n + i) * k, (y * n + j) * k);
      for (let q = 0; q < 3; q++) low[4 * (j * n + i) + q] = c[q] * CASTS[name][q];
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
  h.write(out, name, p);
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
  // A child covers a part of its parent's ground.
  const child = gains(h, 'IGN', {z: 14, x: 4 * X + 1, y: 4 * Y});
  child[0].forEach((v, c) => assert.ok(Math.abs(v - west[1][c]) < 1e-9));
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
