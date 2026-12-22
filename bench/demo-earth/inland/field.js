import {Vector3} from 'three';
import {RADIUS} from '../navigation.js';
const earth = RADIUS * 1000;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export function frame(m) {
  const up = new Vector3(...m.up),
    east = new Vector3(...m.east),
    south = new Vector3(...m.south);
  const u = east.clone().multiplyScalar(earth / east.lengthSq()),
    v = south.clone().multiplyScalar(earth / south.lengthSq());
  function point(n) {
    return {x: n.dot(u), z: n.dot(v)};
  }
  function normal(x, z) {
    return up
      .clone()
      .addScaledVector(east, x / earth)
      .addScaledVector(south, z / earth)
      .normalize();
  }
  return {up, east, south, u, v, point, normal};
}
export function localField(m, data) {
  const basis = frame(m);
  const {ground, safety} = data;
  const half = m.width / 2,
    N = 1024,
    step = m.spacing;
  function level(x, z) {
    const u = Math.max(0, Math.min(N - 0.00001, (x + half) / step)),
      v = Math.max(0, Math.min(N - 0.00001, (z + half) / step));
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * (N + 1) + i;
    const row = (a) => ground[a] * (1 - u + i) + ground[a + 1] * (u - i);
    return (row(k) * (1 - v + j) + row(k + N + 1) * (v - j)) * m.levelStep;
  }
  function maximum(x, z, radius = 8) {
    const f = (t) => Math.max(0, Math.min(511, Math.floor((t + half) / (2 * step))));
    let max = 0;
    const x0 = f(x - radius),
      x1 = f(x + radius),
      z1 = f(z + radius);
    for (let j = f(z - radius); j <= z1; j++) for (let i = x0; i <= x1; i++) max = Math.max(max, safety[j * 512 + i]);
    return max * m.levelStep;
  }
  function sample(n, km) {
    if (n.dot(basis.up) < 0.9999998) return km;
    const {x, z} = basis.point(n);
    const d = Math.max(Math.abs(x), Math.abs(z));
    if (d >= half) return km;
    return km + (level(x, z) * 0.001 - km) * smooth((half - d) / 95);
  }
  return {...basis, level, maximum, sample, half, ground, safety, meta: m};
}
