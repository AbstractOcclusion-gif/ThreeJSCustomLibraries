import {protect} from '../horizon/field.js';
import {MathUtils} from 'three';
export function corridor(core, prior, p, dt) {
  const dx = p.x - (prior?.x ?? p.x),
    dz = p.z - (prior?.z ?? p.z);
  const length = Math.hypot(dx, dz);
  const lead = Math.min(50, (length / Math.max(0.016, dt)) * 0.72);
  let high = 0;
  const steps = Math.ceil((length + lead) / 3);
  for (let i = 0; i <= steps; i++) {
    const t = length ? ((i * (length + lead)) / steps - length) / length : 0;
    high = Math.max(high, core.maximum(p.x + t * dx, p.z + t * dz, 10));
  }
  const distance = Math.max(Math.abs(p.x), Math.abs(p.z));
  const edge = 2000 * MathUtils.smoothstep(distance, 670, 933);
  const ground = core.level(p.x, p.z);
  const minimum = Math.max(edge, ground + 22, high + 14);
  return {
    ...p,
    ground,
    high,
    lead,
    minimum,
    reason: minimum === edge ? 'Apron' : minimum === high + 14 ? 'Obstacle' : 'Ground',
  };
}
export function guard(s, survey, floor, dt) {
  const core = survey.field?.core;
  const prev = s.clearance;
  s.clearance = null;
  if (core?.horizon && s.up.dot(core.up) > 0.99998 && s.km < 2.01) return protect(s, core, prev, dt, floor);
  if (!core?.horizon && core && survey.site?.ready && s.up.dot(core.up) > 0.9999999 && s.km < 3) {
    const p = core.point(s.up);
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) < core.half) {
      const from = prev && Math.hypot(p.x - prev.x, p.z - prev.z) < 160 ? prev : null;
      const c = corridor(core, from, p, dt);
      const wanted = s.km * 1000;
      const alt = Math.max(wanted, c.minimum, s.evacuate ? (prev?.alt ?? wanted) + dt * 310 : 0);
      s.km = alt * 0.001;
      s.clearance = {
        ...c,
        alt,
        agl: alt - c.ground,
        margin: alt - core.maximum(p.x, p.z, 10),
        correction: alt - wanted,
      };
      return;
    }
  }
  s.km = Math.max(s.km, floor);
}
