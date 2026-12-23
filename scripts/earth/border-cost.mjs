// Fixed synthetic border using the same z10/z12 layout as harmony.test.js.
// Time the actual CPU path. Excludes imagery fetch, graphics and frame pacing.
import {Vector3} from 'three';
import {LOW, NODES, createHarmony, setOf} from '../../bench/demo-earth/france/harmony.js';
const page = (z, x, y, name) => {
  const low = new Float32Array(4 * LOW[z] ** 2);
  const c = name === 'IGN' ? 0.26 : name === 'PNOA' ? 0.14 : 0.19;
  for (let i = 0; i < low.length; i += 4) low.set([c, 0.21 + 0.01 * Math.sin(i), 0.12, 1], i);
  return {z, x, y, page: [z, x, y].join('/'), origins: {rgb: name}, rgb: {low}};
};
const pages = new Map(),
  tiles = [];
function add(p) {
  pages.set(p.page, p);
  return p;
}
add(page(10, 520, 378, 'EOX'));
for (let i = 0; i < 4; i++)
  for (let j = 0; j < 4; j++) tiles.push(add(page(12, 2080 + i, 1512 + j, j < 2 ? 'IGN' : 'PNOA')));
for (let i = 0; i < 8; i++)
  for (let j = 0; j < 8; j++) tiles.push(add(page(14, 8324 + i, 6052 + j, j < 4 ? 'IGN' : 'PNOA')));
const out = Array.from({length: NODES * NODES}, () => new Vector3());
const time = (n, fn) => {
  const a = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    fn(i);
    a.push(performance.now() - t);
  }
  a.sort((x, y) => x - y);
  return [0.5, 0.95, 0.99].map((q) => Number(a[Math.floor(n * q)].toFixed(4)));
};
const h = createHarmony(),
  extra = page(16, 33320, 24200, 'IGN');
const arrival = (i) => {
  if (i % 2) add(extra);
  else pages.delete(extra.page);
  h.update(pages, 1 / 30);
};
const write = () => {
  for (const t of tiles) {
    const parent = pages.get([t.z - 2, t.x >> 2, t.y >> 2].join('/'));
    h.write(out, setOf(t), t);
    h.write(out, setOf(parent), t);
  }
};
time(16, arrival);
if (!h.write(out, setOf(tiles[0]), tiles[0])) throw Error('Missing border colour field');
time(20, write);
for (let r = 0; r < 3; r++) {
  const solve = time(50, arrival),
    writes = time(80, write);
  h.update(pages, 20);
  const settled = time(500, () => h.update(pages, 1 / 30));
  h.tweaks.on = false;
  const off = time(20, arrival);
  h.tweaks.on = true;
  console.log(JSON.stringify({solve, writes, settled, off}));
}
