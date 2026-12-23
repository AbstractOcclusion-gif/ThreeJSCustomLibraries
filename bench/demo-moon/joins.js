import {Vector3} from 'three';
import {cube} from '../demo-earth/terrain/projection.js';
import {BORDER, N, SIZE} from './relief-math.js';
import {keyOf, locate, onFace} from './tiles.js';

// Neighbours are stored in separate, lossy files, so their common edge comes out metres apart.
// Over their shared margin the heights turn from one into the other. The result depends on the place alone:
// every tile that touches a place computes the same height there, and the same slope.
const MARGIN = BORDER - 1, // samples on each side of an edge
  OUTSIDE = 1e-6,
  EVEN = 1e-6; // rounds a tie the same way on both sides

// The tile itself and all that touch it, on its own level.
export function around(f, z, x, y) {
  const n = 2 ** z,
    p = new Vector3(),
    found = new Map([[keyOf(f, z, x, y), [f, z, x, y]]]);
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) {
      cube(p, f, (2 * x + 1 + i * (1 + OUTSIDE)) / n - 1, (2 * y + 1 + j * (1 + OUTSIDE)) / n - 1);
      const [g, u, v] = locate(p),
        at = (t) => Math.min(n - 1, Math.floor(((t + 1) / 2) * n));
      found.set(keyOf(g, z, at(u), at(v)), [g, z, at(u), at(v)]);
    }
  return [...found.values()];
}
// get(key): decoded tile with its margin, or undefined.
export function createJoin(get) {
  const lists = new Map(),
    uv = [0, 0];
  const listOf = (f, z, x, y) => {
    const key = keyOf(f, z, x, y);
    if (!lists.has(key)) lists.set(key, around(f, z, x, y).map((at) => ({at, key: keyOf(...at)})));
    return lists.get(key);
  };
  // Height at a direction near an edge of the tile, in stored units. Tiles that are not on hand do not count.
  function height(q, f, z, x, y) {
    let sum = 0,
      total = 0;
    for (const {at, key} of listOf(f, z, x, y)) {
      if (!onFace(at[0], q, uv)) continue;
      const a = (((uv[0] + 1) / 2) * 2 ** z - at[2]) * N,
        b = (((uv[1] + 1) / 2) * 2 ** z - at[3]) * N,
        wa = Math.min(1, (Math.min(a, N - a) + MARGIN) / (2 * MARGIN)),
        wb = Math.min(1, (Math.min(b, N - b) + MARGIN) / (2 * MARGIN));
      if (wa <= 0 || wb <= 0) continue;
      const tile = get(key);
      if (!tile) continue;
      const i = Math.floor(a),
        j = Math.floor(b),
        s = a - i,
        t = b - j,
        k = (j + BORDER) * SIZE + i + BORDER,
        w = wa * wb;
      sum += w * ((tile[k] * (1 - s) + tile[k + 1] * s) * (1 - t) + (tile[k + SIZE] * (1 - s) + tile[k + SIZE + 1] * s) * t);
      total += w;
    }
    return total ? sum / total : NaN;
  }
  return {
    height,
    // a: sample position across a tile.
    nearEdge: (a, b) => a < MARGIN || b < MARGIN || a > N - MARGIN || b > N - MARGIN,
    missing: (f, z, x, y) => listOf(f, z, x, y).find(({key}) => !get(key))?.key,
    // The tile with shared edges, up to one sample outside, which the slopes need.
    tile(f, z, x, y) {
      const raw = get(keyOf(f, z, x, y)),
        out = raw.slice(),
        q = new Vector3(),
        n = 2 ** z;
      for (let j = -1; j <= N + 1; j++)
        for (let i = -1; i <= N + 1; i++) {
          if (i === MARGIN && j >= MARGIN && j <= N - MARGIN) i = N - MARGIN + 1;
          cube(q, f, (2 * (x + i / N)) / n - 1, (2 * (y + j / N)) / n - 1);
          out[(j + BORDER) * SIZE + i + BORDER] = Math.floor(height(q, f, z, x, y) + 0.5 + EVEN);
        }
      return out;
    },
  };
}

// Ground height in km at a point, from decoded tiles of `level` and coarser. Far samples read coarser tiles, whose heights
// are already averages. get(key): as for createJoin. lowest: the answer where nothing is decoded.
export function groundReader(get, join, level, radius, lowest) {
  let last = null,
    lf = -1,
    lx = 0,
    ly = 0,
    lz = 0;
  const q = {x: 0, y: 0, z: 0},
    base = (2 * radius) / 2 ** level / N;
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
        const found = get(keyOf(f, want, i, j));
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
    return lowest;
  };
}
