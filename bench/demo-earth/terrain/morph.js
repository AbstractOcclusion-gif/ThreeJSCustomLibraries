import {Vector3} from 'three';
import {CELLS as N, ERROR_PX} from './projection.js';

// Pack the unit normal into two 12-bit octahedral coordinates. All 24 bits
// are exactly representable in a Float32 vertex attribute.
export function encodeDirection(v) {
  const k = 1 / (Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)),
    a = v.x * k,
    b = v.y * k;
  const x = v.z >= 0 ? a : (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
  const y = v.z >= 0 ? b : (1 - Math.abs(a)) * (b < 0 ? -1 : 1);
  return Math.round((x + 1) * 2047.5) + 4096 * Math.round((y + 1) * 2047.5);
}
// Even vertices lie on the exact parent lattice. For odd/odd vertices the
// parent triangles share the top-right to bottom-left diagonal.
export function parentOffsets(data, stride, vertex) {
  const row = N + 1,
    normal = new Vector3(),
    p = new Vector3(),
    dz = new Vector3(),
    other = new Vector3();
  const index = (i, j) => (i + j * row) * stride;
  for (let j = 0; j <= N; j += 2)
    for (let i = 0; i <= N; i += 2) {
      vertex(normal, i + 2, j).sub(vertex(p, i - 2, j));
      vertex(dz, i, j + 2).sub(vertex(p, i, j - 2));
      normal
        .cross(dz)
        .normalize()
        .toArray(data, index(i, j) + 8);
    }
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const dx = i & 1,
        dy = j & 1,
        at = index(i, j),
        a = index(i + dx, j - dy),
        b = index(i - dx, j + dy);
      normal
        .fromArray(data, a + 8)
        .add(other.fromArray(data, b + 8))
        .normalize();
      data[at + 11] = encodeDirection(normal);
      if (dx || dy) for (let c = 0; c < 3; c++) data[at + 8 + c] = (data[a + c] + data[b + c]) * 0.5 - data[at + c];
    }
  for (let j = 0; j <= N; j += 2) for (let i = 0; i <= N; i += 2) data.fill(0, index(i, j) + 8, index(i, j) + 11);
}
const MORPH_MS = 350;
export function ramp(mesh, previous, pixels, now, enabled) {
  const d = mesh.userData,
    t = d.tile;
  if (!enabled || t.z < 5) {
    d.birth = null;
    d.refine = 1;
    d.distance = 0;
    return;
  }
  if (!previous.has(t.id)) {
    const parent = [t.f, t.z - 1, t.x >> 1, t.y >> 1].join('_');
    d.birth = previous.has(parent) ? now : null;
  }
  d.refine = d.birth == null ? 1 : Math.min(1, (now - d.birth) / MORPH_MS);
  d.distance = (pixels * t.error) / ERROR_PX;
}
export const morphGLSL = `
attribute vec4 coarse;
uniform vec2 lod;
vec3 parentNormal(float bits){
 vec2 a=vec2(mod(bits,4096.),floor(bits/4096.))/2047.5-1.;
 vec3 n=vec3(a,1.-abs(a.x)-abs(a.y));
 n.xy-=clamp(-n.z,0.,1.)*(step(vec2(0.),a)*2.-1.);
 return normalize(n);
}`;
