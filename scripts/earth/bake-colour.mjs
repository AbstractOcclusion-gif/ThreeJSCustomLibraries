// Bake the terrain colour match of metropolitan France, see france/harmony.js.
//
//   node scripts/earth/bake-colour.mjs list > requests.tsv
//   python scripts/earth/fetch_colour.py requests.tsv <folder>
//   node scripts/earth/bake-colour.mjs solve <folder>
//
// The solve step runs the page's own solver over every neighbourhood, so a baked gain
// is the one a visitor would have reached there once every photograph had arrived.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {tile, xy, source} from '../../bench/demo-earth/france/grid.js';
import {coverage, url} from '../../bench/demo-earth/france/world.js';
import {LOW, createHarmony, lowColours} from '../../bench/demo-earth/france/harmony.js';
import {BAKE_ZOOM, packBake} from '../../bench/demo-earth/france/colour-bake.js';

const METRO = {north: 51.6, west: -5.6, south: 41.0, east: 10.0}, // degrees, Corsica included
  PHOTO = 12, // one request covers the ground of one tile at this zoom
  REFERENCE = 10,
  CLOSE = 14, // the close-range set is solved from pages at this zoom
  TAPS = 4, // pixels along the side of a cell, as in raster.js
  // IGN serves one mosaic at every scale. At this width a zoom 12 request agrees with
  // the zoom 14 photographs to about a hundredth, for a sixteenth of the requests.
  CLOSE_WIDTH = 1026,
  WINDOW = 1, // reference tiles around the one being solved, about what a visitor has loaded
  OUT = 'bench/demo-earth/maps/colour.gz';
const SIDES = {far: LOW[PHOTO] * TAPS, near: LOW[PHOTO] * TAPS, eox: LOW[REFERENCE] * TAPS};
const children = 2 ** (CLOSE - PHOTO),
  perReference = 2 ** (PHOTO - REFERENCE);

function tiles() {
  const [x0, y0] = xy(METRO.north, METRO.west, PHOTO).map(Math.floor),
    [x1, y1] = xy(METRO.south, METRO.east, PHOTO).map(Math.floor);
  const far = [],
    near = new Map(), // photograph → its zoom 14 tiles inside France
    reference = new Set();
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const t = tile(PHOTO, x, y),
        close = [];
      for (let j = 0; j < children; j++)
        for (let i = 0; i < children; i++) {
          const c = tile(CLOSE, x * children + i, y * children + j);
          if (coverage(c).name === 'Fr') close.push(c);
        }
      const national = coverage(t).name === 'Fr';
      if (national) far.push(t);
      if (close.length) near.set(t.key, {t, close});
      if (national || close.length) reference.add((x >> 2) + '/' + (y >> 2));
    }
  return {far, near, reference};
}
const referenceTile = (name) => tile(REFERENCE, ...name.split('/').map(Number));

// Reference tiles over France and the ring around them: a node on the edge of the country
// is solved from the neighbourhood of the tile beside it.
function neighbourhoods(reference) {
  const wanted = new Set();
  for (const name of reference) {
    const [x, y] = name.split('/').map(Number);
    for (let j = -WINDOW; j <= WINDOW; j++) for (let i = -WINDOW; i <= WINDOW; i++) wanted.add(x + i + '/' + (y + j));
  }
  return wanted;
}

function list() {
  const {far, near, reference} = tiles(),
    wanted = neighbourhoods(reference);
  const rows = [];
  for (const name of wanted) {
    const t = referenceTile(name);
    rows.push(['eox', t.key, SIDES.eox, url(t, 'eox')]);
  }
  for (const t of far) rows.push(['far', t.key, SIDES.far, source(t, 'rgb')]);
  for (const {t} of near.values()) {
    const wide = new URL(source(t, 'rgb'));
    wide.searchParams.set('WIDTH', CLOSE_WIDTH);
    wide.searchParams.set('HEIGHT', CLOSE_WIDTH);
    rows.push(['near', t.key, SIDES.near, wide.href]);
  }
  process.stdout.write(rows.map((r) => r.join('\t')).join('\n') + '\n');
  console.error(`${wanted.size} reference, ${far.length} far, ${near.size} near`);
}

// Pixels stored by fetch_colour.py: one RGBA square per name, in the order of the index.
function colours(folder, kind, cells) {
  const names = readFileSync(`${folder}/${kind}.txt`, 'utf8').split('\n').filter(Boolean),
    side = SIDES[kind],
    size = 4 * side * side,
    bytes = readFileSync(`${folder}/${kind}.bin`);
  if (bytes.length !== names.length * size) throw Error(`${kind}.bin does not match its index`);
  return new Map(names.map((name, i) => [name, lowColours(bytes.subarray(i * size, (i + 1) * size), side, cells)]));
}

function solve(folder) {
  const {far, near, reference} = tiles();
  const eox = colours(folder, 'eox', LOW[REFERENCE]),
    farLow = colours(folder, 'far', LOW[PHOTO]),
    nearLow = colours(folder, 'near', LOW[PHOTO]);
  const missing = far.filter((t) => !farLow.has(t.key)).length + [...near.keys()].filter((k) => !nearLow.has(k)).length;
  if (missing) console.error(`${missing} photographs are missing. Their ground keeps the average gain.`);

  // The close set as the zoom 14 pages the solver expects: cut each photograph's cells apart.
  const cells = LOW[PHOTO],
    part = LOW[CLOSE];
  const closePages = new Map(); // photograph → pages
  for (const [name, {close}] of near) {
    const low = nearLow.get(name);
    if (!low) continue;
    const [, px, py] = name.split('/').map(Number);
    closePages.set(
      name,
      close.map((c) => {
        const out = new Float32Array(4 * part * part),
          i0 = (c.x - px * children) * part,
          j0 = (c.y - py * children) * part;
        for (let j = 0; j < part; j++)
          for (let i = 0; i < part; i++)
            out.set(low.subarray(4 * ((j0 + j) * cells + i0 + i), 4 * ((j0 + j) * cells + i0 + i) + 4), 4 * (j * part + i));
        return {z: CLOSE, x: c.x, y: c.y, rgb: {low: out}, origins: {rgb: 'IGN'}};
      }),
    );
  }
  const farPages = new Map(far.filter((t) => farLow.has(t.key)).map((t) => [
    t.key, {z: PHOTO, x: t.x, y: t.y, rgb: {low: farLow.get(t.key)}, origins: {rgb: 'IGN'}},
  ]));

  const nodesPerReference = 2 ** (BAKE_ZOOM - REFERENCE);
  const gains = new Map(); // set → Map(node → gain)
  let done = 0;
  const centres = neighbourhoods(reference);
  for (const name of centres) {
    const [cx, cy] = name.split('/').map(Number),
      pages = new Map();
    for (let j = -WINDOW; j <= WINDOW; j++)
      for (let i = -WINDOW; i <= WINDOW; i++) {
        const x = cx + i,
          y = cy + j,
          low = eox.get(REFERENCE + '/' + x + '/' + y);
        if (low) pages.set(`e${x}/${y}`, {z: REFERENCE, x, y, rgb: {low}, origins: {rgb: 'EOX'}});
        for (let b = 0; b < perReference; b++)
          for (let a = 0; a < perReference; a++) {
            const key = PHOTO + '/' + (x * perReference + a) + '/' + (y * perReference + b);
            if (farPages.has(key)) pages.set('f' + key, farPages.get(key));
            closePages.get(key)?.forEach((p, n) => pages.set('n' + key + '/' + n, p));
          }
      }
    const harmony = createHarmony();
    harmony.update(pages, 0);
    // Keep the nodes of the centre tile. Its neighbours solve their own.
    for (const [set, field] of Object.entries(harmony.snapshot())) {
      const kept = gains.get(set) ?? gains.set(set, new Map()).get(set);
      for (const [x, y, aim] of field.nodes)
        if (Math.floor(x / nodesPerReference) === cx && Math.floor(y / nodesPerReference) === cy) kept.set(y * 65536 + x, aim);
    }
    if (++done % 100 === 0) console.error(`${done} of ${centres.size} neighbourhoods`);
  }

  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const nodes of gains.values())
    for (const at of nodes.keys()) {
      const x = at % 65536,
        y = Math.floor(at / 65536);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (!Number.isFinite(x0)) throw Error('Nothing was solved. Is the reference missing?');
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1,
    sets = {};
  for (const [set, nodes] of gains) {
    const grid = Array(w * h).fill(null),
      mean = [0, 0, 0];
    for (const [at, aim] of nodes) {
      grid[(Math.floor(at / 65536) - y0) * w + (at % 65536) - x0] = aim;
      for (let c = 0; c < 3; c++) mean[c] += aim[c] / nodes.size;
    }
    sets[set] = {mean, grid};
    console.error(`${set}: ${nodes.size} nodes, average gain ${mean.map((v) => v.toFixed(3)).join(' ')}`);
  }
  const packed = gzipSync(packBake({x0, y0, w, h, sets}), {level: 9});
  writeFileSync(OUT, packed);
  console.error(`${OUT}: ${w} × ${h} nodes, ${(packed.length / 1024).toFixed(0)} KB`);
}

const [command, folder] = process.argv.slice(2);
if (command === 'list') list();
else if (command === 'solve' && folder) solve(folder);
else {
  console.error('Usage: bake-colour.mjs list | solve <folder>');
  process.exit(1);
}
