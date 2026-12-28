import * as T from 'three';

// Metres on the GT's sloping glass. The rain renderer and the blades use
// the same x and arc length, with origin at bottom centre.
const hubs = [0.352, -0.148],
  length = 0.484,
  park = 0.04,
  sweep = 1.88;
export const gtGlass = `vec3 gtSurface(vec2 p){
 return vec3(p.x,.883+.545*p.y-.055*p.x*p.x,.5-.839*p.y-.48*p.x*p.x);
}`;

export function createWipers(body, resources) {
  const geometry = new T.BufferGeometry();
  const segments = 12,
    row = (segments + 1) * 2;
  const positions = new T.BufferAttribute(new Float32Array(row * 2 * 3), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const indices = [];
  for (let b = 0; b < 2; b++)
    for (let j = 0; j < segments; j++) {
      const k = b * row + 2 * j;
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  geometry.setIndex(indices);
  const blade = new T.MeshBasicMaterial({color: 0x17181b, side: T.DoubleSide});
  const mesh = new T.Mesh(geometry, blade);
  mesh.frustumCulled = false;
  mesh.name = 'GT blades';
  body.add(mesh);
  resources.add(geometry);
  resources.add(blade);
  let phase = 0,
    angle = -1,
    lo = 0,
    hi = 0;
  function pose(a) {
    const c = Math.cos(a),
      s = Math.sin(a);
    let i = 0;
    for (const pivot of hubs)
      for (let j = 0; j <= segments; j++) {
        const r = (length * j) / segments;
        for (let edge = -1; edge <= 1; edge += 2) {
          const w = edge * (j < 3 ? 0.004 : 0.008);
          const x = pivot - r * c + w * s,
            y = r * s + w * c;
          positions.setXYZ(i++, x, 0.885 + 0.545 * y - 0.055 * x * x, 0.505 - 0.839 * y - 0.48 * x * x);
        }
      }
    positions.needsUpdate = true;
  }
  pose(park);
  angle = park;
  return {
    body,
    advance(dt, rain, mode) {
      const speed = mode === 'fast' ? 1.5 : mode === 'off' || rain < 0.03 ? 0 : 0.55 + 0.83 * rain;
      const next = phase + Math.max(0, dt) * (speed || 1);
      phase = speed ? next % 1 : phase === 0 || next >= 1 ? 0 : next;
      const a = park + sweep * (0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
      lo = Math.min(angle, a) - 0.036;
      hi = Math.max(angle, a) + 0.036;
      if (angle !== a) pose(a);
      angle = a;
    },
    clears(x, y) {
      for (const hub of hubs) {
        const dx = hub - x,
          d = dx * dx + y * y;
        if (d < 0.009 || d > length * length) continue;
        const a = Math.atan2(y, dx);
        if (a >= lo && a <= hi) return true;
      }
      return false;
    },
  };
}
