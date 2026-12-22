import {CHILD_BYTES, smooth, sideCount} from './format.js';
import {SLOTS} from './atlas.js';
export const BYTE_LIMIT = SLOTS * CHILD_BYTES;
// One cell past the edge of the frustum, also keeping a short tail behind.
export const capacity = (m) => (m.version === 2 ? SLOTS : 8);
export function demand({u, v, km, du, dv, descent, fx, fz, pixels}, m, cached) {
  const side = m.rect[2],
    cols = sideCount(m) * 4,
    cell = side / cols;
  const future = Math.max(40, km * 1000 - Math.max(0, descent) * 2);
  const predict = Math.min(4, (1.5 * cell) / Math.max(1, Math.hypot(du, dv)));
  const ranked = [];
  for (let id = 1; id <= cols * cols; id++) {
    const x = ((((id - 1) % cols) + 0.5) / cols - u) * side,
      z = ((Math.floor((id - 1) / cols) + 0.5) / cols - v) * side;
    const d = Math.hypot(x, z),
      front = x * fx + z * fz;
    const gap = (a, b) => Math.hypot(Math.max(0, Math.abs(a) - cell / 2), Math.max(0, Math.abs(b) - cell / 2));
    const now = gap(x, z),
      ahead = gap(x - du * predict, z - dv * predict);
    const footprint = Math.hypot(Math.min(now, ahead), future) / pixels;
    const error = Math.max(0, m.levels[0] - Math.max(m.levels[1], m.sourceRGB)) / footprint;
    const visible = front > -0.7 * cell || now < 0.28 * cell;
    const held = cached.has(id);
    if (error < (held ? 0.78 : 1.04) || (!visible && ahead > cell * 0.62)) continue;
    const score =
      (now === 0 ? -8 : 0) +
      (ahead === 0 ? -3 : 0) +
      (visible ? -1 : 0) +
      (d - 0.55 * front + 0.45 * ahead) / cell -
      (held ? 0.56 : 0);
    ranked.push({id, score});
  }
  return ranked
    .sort((a, b) => a.score - b.score)
    .slice(0, Math.min(capacity(m), Math.floor(BYTE_LIMIT / CHILD_BYTES)))
    .map((r) => r.id);
}
export function coverage(u, v) {
  return smooth(Math.min(u, v, 1 - u, 1 - v) / 0.14);
}
