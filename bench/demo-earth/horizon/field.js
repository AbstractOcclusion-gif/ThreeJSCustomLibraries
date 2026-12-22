import {frame} from '../inland/field.js';
import {key, PAGE, STEP, address} from './format.js';
export function horizonField(meta, pages = new Map()) {
  const basis = frame(meta);
  const at = (x, z) => pages.get(address(x, z));
  function level(x, z) {
    const p = at(x, z);
    if (!p) return NaN;
    const u = Math.min(255.999999, (x - p.x * PAGE) / STEP),
      v = Math.min(255.999999, (z - p.z * PAGE) / STEP);
    const i = Math.floor(u),
      j = Math.floor(v),
      k = 257 * j + i;
    const row = (a) => p.ground[a] * (1 - u + i) + p.ground[a + 1] * (u - i);
    return (row(k) * (1 - v + j) + row(k + 257) * (v - j)) / 32;
  }
  // Iterate the union in half-open world coordinates. Missing cells fail closed.
  function maximum(x, z, r = 10) {
    const cell = 2 * STEP;
    let high = 0;
    for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) {
      for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell);) {
        const a = Math.floor(i / 128),
          b = Math.floor(j / 128);
        const p = pages.get(key(a, b));
        if (!p?.safety) return Infinity;
        const end = Math.min((a + 1) * 128 - 1, Math.floor((x + r) / cell));
        for (; i <= end; i++) high = Math.max(high, p.safety[(j & 127) * 128 + (i & 127)]);
      }
    }
    return high / 32;
  }
  function sample(n, km) {
    if (n.dot(basis.up) < 0.99998) return km;
    const {x, z} = basis.point(n),
      y = level(x, z);
    return Number.isFinite(y) ? y / 1000 : km;
  }
  return {...basis, pages, meta, level, maximum, sample, at, horizon: true};
}
export function sweep(core, from, to, dt) {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    length = Math.hypot(dx, dz);
  const speed = length / Math.max(0.016, dt),
    lead = Math.min(50, speed * 0.72);
  let high = 0;
  const steps = Math.max(1, Math.ceil((length + lead) / 3));
  for (let i = 0; i <= steps; i++) {
    const f = length ? (i / steps) * (1 + lead / length) : 0;
    high = Math.max(high, core.maximum(from.x + dx * f, from.z + dz * f, 12));
    if (!Number.isFinite(high)) return null;
  }
  const ground = core.level(to.x, to.z);
  if (!Number.isFinite(ground)) return null;
  const minimum = Math.max(ground + 22, high + 14);
  return {...to, ground, high, lead, speed, minimum, reason: minimum === ground + 22 ? 'Ground' : 'Obstacle'};
}
export function protect(s, core, prev, dt, floor) {
  const target = core.point(s.up);
  const prior = prev?.horizon && !s.relocate ? prev : null;
  s.relocate = false;
  let c = sweep(core, prior || target, target, dt);
  const wanted = s.km * 1000;
  if (prior && (!c || (c.minimum > prior.alt + 45 * dt && wanted < c.minimum))) {
    // Keep orientation and last supported point, including after a long frame.
    s.up.copy(core.normal(prior.x, prior.z));
    s.east.crossVectors(s.north, s.up).normalize();
    s.north.crossVectors(s.up, s.east);
    const obstacle = !!c;
    c = sweep(core, prior, prior, dt);
    if (c) {
      c.reason = obstacle ? 'Climb' : 'Coverage hold';
      c.hold = true;
      c.minimum = Math.max(c.minimum, prior.alt + (obstacle ? 35 * dt : 0));
    }
  }
  if (!c) {
    s.km = Math.max(floor, s.km);
    return;
  }
  const alt = Math.max(wanted, c.minimum, s.evacuate ? (prior?.alt ?? wanted) + dt * 310 : 0);
  const vy = prior ? (alt - prior.alt) / Math.max(0.001, dt) : 0;
  s.km = alt * 0.001;
  s.clearance = {
    ...c,
    horizon: true,
    alt,
    agl: alt - c.ground,
    margin: alt - core.maximum(c.x, c.z),
    predicted: alt - c.high,
    correction: alt - wanted,
    vy,
    acceleration: prior ? (vy - prior.vy) / Math.max(0.001, dt) : 0,
  };
}
