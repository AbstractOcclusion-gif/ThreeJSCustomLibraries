import {direction, eastAt, northAt} from '../navigation.js';
// Identical ordered poses, one per rendered frame. Include a dive, a turn and
// a withdrawal so a slower engine cannot skip the expensive parts.
export const FRAMES = 300;
const keys = [
  [0, 42.5256, 3.0848, 12100, 0, 0],
  [28, 42.5256, 3.0848, 1250, 0, 0],
  [66, 42.54, 3.13, 75, 0, -12],
  [96, 42.509, 3.174, 8, 35, -60],
  [125, 42.533, 3.144, 2.4, 69, -98],
  [163, 42.522, 3.105, 2, 63, -109],
  [177, 42.522, 3.105, 2, 67, 55],
  [210, 42.539, 3.061, 2.2, 57, 102],
  [237, 42.555, 3.032, 8, 35, 100],
  [265, 42.53, 3.09, 205, 10, 20],
  [299, 42.5256, 3.0848, 12100, 0, 0],
];
export function pose(s, lat, lon, km, pitch, heading) {
  s.up.copy(direction(lat, lon));
  s.east.copy(eastAt(s.up)).applyAxisAngle(s.up, (-heading * Math.PI) / 180);
  s.north.copy(northAt(s.up)).applyAxisAngle(s.up, (-heading * Math.PI) / 180);
  s.km = km;
  s.tilt = (pitch * Math.PI) / 180;
  s.goal = null;
  s.magnification = 1;
}
export function coast(s) {
  pose(s, 42.533, 3.144, 2.4, 69, -98);
}
export function replay(s, frame) {
  let k = 1;
  while (k < keys.length - 1 && frame > keys[k][0]) k++;
  const a = keys[k - 1],
    b = keys[k],
    f = (frame - a[0]) / (b[0] - a[0]);
  const t = f * f * (3 - 2 * f);
  const blend = (i) => a[i] + (b[i] - a[i]) * t;
  pose(s, blend(1), blend(2), a[3] * Math.pow(b[3] / a[3], t), blend(4), blend(5));
}
export function summarize(rows) {
  const quantile = (field, q) => {
    const seq = rows.map((r) => r[field]).sort((a, b) => a - b);
    return seq[Math.max(0, Math.ceil(q * seq.length) - 1)];
  };
  const sum = (field) => rows.reduce((s, r) => s + r[field], 0);
  return {
    fps: (1000 * rows.length) / sum('interval'),
    p90: quantile('interval', 0.9),
    cpu: quantile('ms', 0.9),
    full: (100 * rows.filter((r) => r.visible > 0 && r.coarse === 0).length) / rows.length,
    blank: rows.filter((r) => !r.visible).length,
    built: quantile('generated', 1),
    peak: quantile('bytes', 1) / 1048576,
    evictions: quantile('evicted', 1),
    draws: sum('visible') / rows.length,
  };
}
