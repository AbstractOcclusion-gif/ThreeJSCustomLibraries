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
