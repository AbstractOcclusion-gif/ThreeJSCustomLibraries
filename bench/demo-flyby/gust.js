import {MathUtils} from 'three';

// Gusts cross the leading arc first, followed by weaker wind in the rain core.
// One dimensionless envelope for surface contact, the flight model and shaders.
export function windFront(cell, x, z, time, scale) {
  if (!scale || !cell.w) return 0;
  const u = (x - cell.x) * cell.z,
    v = (z - cell.y) * cell.z;
  const front = 1 - MathUtils.smoothstep((u - 0.86) ** 2 + (v - 0.38) ** 2, 0, 0.62);
  const core = 1 - MathUtils.smoothstep(u * u + v * v, 0.05, 1);
  const pulse = 0.85 + 0.15 * Math.sin(17 * u - 23 * v + time * 1.6);
  return Math.min(1.35, scale * cell.w * (front + 0.375 * core) * pulse);
}
export const gustGLSL = `
uniform vec4 shower,stormFX;
uniform float showerTime;
float windFront(vec2 site){
 if(stormFX.w<=0.)return 0.;
 vec2 q=(site-shower.xy)*shower.z;
 vec2 f=q-vec2(.86,.38);
 float core=1.-smoothstep(.05,1.,dot(q,q));
 float front=1.-smoothstep(0.,.62,dot(f,f));
 float pulse=.85+.15*sin(dot(q,vec2(17.,-23.))+showerTime*1.6);
 return min(1.35,stormFX.w*shower.w*(front+.375*core)*pulse);
}`;
