import {N} from './relief-math.js';
import {DATA_LEVEL} from './tiles.js';

const W = N + 1;
const clamp = (x) => Math.min(N, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
const bilinear = (a, b, c, d, x, y) => mix(mix(a, b, x), mix(c, d, x), y);

// At low altitude the mesh has one cell per finest sample, even during a
// parent fade. Mirror heightAt() at its vertices, then use gridGeometry's
// diagonal. A bilinear patch through the same four samples can miss by metres.
export function contactKm(u, v, own, parent = own, corners = null) {
  const scale = 2 ** (DATA_LEVEL - 1) * N;
  const x = (u + 1) * scale, y = (v + 1) * scale;
  const i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
  const fading = corners && parent !== own && corners.some((c) => c.share < 1);

  function sample(entry, a, b) {
    const [, z, tx, ty] = entry.at, step = 2 ** (z - DATA_LEVEL);
    const px = clamp(a * step - tx * N), py = clamp(b * step - ty * N);
    const col = Math.min(N - 1, Math.floor(px)), row = Math.min(N - 1, Math.floor(py));
    const k = row * W + col, h = entry.heights;
    return bilinear(h[k], h[k + 1], h[k + W], h[k + W + 1], px - col, py - row);
  }
  function vertex(a, b) {
    const h = sample(own, a, b);
    if (!fading) return h;
    const [, z, tx, ty] = own.at, unit = 2 ** (z - DATA_LEVEL) / N;
    const w = bilinear(corners[0].share, corners[1].share, corners[2].share, corners[3].share, a * unit - tx, b * unit - ty);
    return mix(sample(parent, a, b), h, w);
  }
  const b = vertex(i + 1, j), c = vertex(i, j + 1);
  const height = s + t <= 1
    ? vertex(i, j) * (1 - s - t) + b * s + c * t
    : vertex(i + 1, j + 1) * (s + t - 1) + b * (1 - t) + c * (1 - s);
  return height / 2000;
}
