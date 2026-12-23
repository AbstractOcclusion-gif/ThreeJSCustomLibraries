import {cube} from '../demo-earth/terrain/projection.js';
import {MOON} from './body.js';
import {BORDER, N, SIZE, decodeGroup, horizon, slopes, trim} from './relief-math.js';
import {createJoin} from './joins.js';
import {keyOf, locate} from './tiles.js';

const KEPT = 340; // decoded tiles held for predictions and for shadows cast from outside a tile
const tiles = new Map(),
  join = createJoin((key) => tiles.get(key));
let sun = {x: 1, y: 0, z: 0};
let pen;

function keep(key, tile) {
  tiles.delete(key);
  tiles.set(key, tile);
  if (tiles.size <= KEPT) return;
  for (const old of tiles.keys())
    if (old.split('_')[1] !== '0') {
      tiles.delete(old);
      break;
    }
}
async function greys(bytes) {
  const bitmap = await createImageBitmap(new Blob([bytes], {type: 'image/avif'}), {colorSpaceConversion: 'none'});
  pen ??= new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', {willReadFrequently: true});
  pen.drawImage(bitmap, 0, 0);
  bitmap.close();
  return pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height).data;
}
// Ground height in km at a point. Far samples read coarser tiles, whose heights are already averages.
function groundAt(level) {
  let last = null,
    lf = -1,
    lx = 0,
    ly = 0,
    lz = 0;
  const q = {x: 0, y: 0, z: 0},
    base = (2 * MOON.radius) / 2 ** level / N;
  return (x, y, z, distance) => {
    q.x = x;
    q.y = y;
    q.z = z;
    const [f, u, v] = locate(q);
    let want = Math.max(0, Math.min(level, level - Math.floor(Math.log2(distance / base / 12))));
    for (; want >= 0; want--) {
      const n = 2 ** want,
        s = ((u + 1) / 2) * n,
        t = ((v + 1) / 2) * n,
        i = Math.min(n - 1, Math.max(0, Math.floor(s))),
        j = Math.min(n - 1, Math.max(0, Math.floor(t)));
      if (f !== lf || want !== lz || i !== lx || j !== ly) {
        const found = tiles.get(keyOf(f, want, i, j));
        if (!found) continue;
        last = found;
        lf = f;
        lz = want;
        lx = i;
        ly = j;
      }
      if (join.nearEdge((s - i) * N, (t - j) * N)) return join.height(q, f, want, i, j) / 2000;
      const a = (s - i) * N + BORDER,
        b = (t - j) * N + BORDER,
        ia = Math.floor(a),
        ib = Math.floor(b),
        fa = a - ia,
        fb = b - ib,
        at = ib * SIZE + ia;
      return ((last[at] * (1 - fa) + last[at + 1] * fa) * (1 - fb) + (last[at + SIZE] * (1 - fa) + last[at + SIZE + 1] * fa) * fb) / 2000;
    }
    return MOON.lowest;
  };
}
const shade = (tile, [f, z, x, y]) => horizon(groundAt(z), tile, f, z, x, y, sun, MOON.radius, cube, MOON.highest);
function finish(at, stamp) {
  const tile = join.tile(...at);
  const mips = slopes(tile, at[1], at[2], at[3], MOON.radius),
    heights = trim(tile),
    light = shade(tile, at);
  return {key: keyOf(...at), heights, mips, light, stamp};
}
const jobs = {
  async root({f, bytes}) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const tile = new Int16Array(await new Response(stream).arrayBuffer());
    keep(keyOf(f, 0, 0, 0), tile);
  },
  // A group needs its parent decoded. The page only asks in that order, but the parent may have been dropped since.
  async group({f, z, x, y, bytes}) {
    const parent = tiles.get(keyOf(f, z, x, y));
    if (!parent) return {missing: keyOf(f, z, x, y)};
    keep(keyOf(f, z, x, y), parent);
    decodeGroup(parent, await greys(bytes), 4, z + 1).forEach((tile, k) => keep(keyOf(f, z + 1, 2 * x + (k & 1), 2 * y + (k >> 1)), tile));
  },
  tile({at, stamp}) {
    const missing = join.missing(...at);
    if (missing) return {missing};
    keep(keyOf(...at), tiles.get(keyOf(...at)));
    return finish(at, stamp);
  },
  light({at, stamp}) {
    const missing = join.missing(...at);
    return missing ? {missing} : {light: shade(join.tile(...at), at), stamp};
  },
  sun(value) {
    sun = value.sun;
  },
};
self.onmessage = async ({data}) => {
  try {
    const result = (await jobs[data.job](data)) ?? {};
    const moved = [result.heights?.buffer, result.light?.buffer, ...(result.mips ?? []).map((m) => m.buffer)].filter(Boolean);
    self.postMessage({id: data.id, result}, moved);
  } catch (error) {
    self.postMessage({id: data.id, error: String(error.stack ?? error)});
  }
};
