import {key} from './format.js';
export const CAP = 21,
  MiB = 1048576,
  POOL = 52 * MiB;
export function plan(rows, p, v, loaded, lead, pixels, height, future) {
  const ranked = [];
  for (const row of rows) {
    const [, a, b] = row,
      id = key(a, b);
    const dx = 500 * a + 250 - p.x,
      dz = 500 * b + 250 - p.z;
    const gap = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - 250), Math.max(0, Math.abs(z) - 250));
    const near = gap(dx, dz),
      ahead = gap(dx - v.fx * lead, dz - v.fz * lead);
    const path = future ? gap(500 * a + 250 - future.x, 500 * b + 250 - future.z) : ahead;
    const front = dx * v.fx + dz * v.fz;
    const error = (pixels * (13.96 - 0.977)) / Math.max(1, Math.hypot(near, height));
    if (near > 1500 || (near > 550 && error < 0.62)) continue;
    const score =
      (near < 145 ? -4500 : 0) +
      near +
      0.24 * Math.min(path, ahead) -
      0.29 * front +
      (loaded.has(id) ? -95 : 0) +
      (path < 75 ? -230 : 0);
    ranked.push({row, id, score, near});
  }
  return ranked.sort((a, b) => a.score - b.score).slice(0, CAP - 1);
}
