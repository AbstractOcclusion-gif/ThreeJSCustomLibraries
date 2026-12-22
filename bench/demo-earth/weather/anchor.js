// A repeating texture fixed to the ground or the water. The shader works in metres from
// the eye, so the phase at the eye is found here in double precision.
// out: turn and scale from metres east and south of the eye to texture units, then the phase.
export function anchor(out, eye, angle, metres, drift = 0) {
  const c = Math.cos(angle) / metres,
    s = Math.sin(angle) / metres,
    a = c * eye.x + s * eye.y - drift / metres,
    b = c * eye.y - s * eye.x;
  return out.set(c, s, a - Math.floor(a), b - Math.floor(b));
}
export const anchorGLSL = `
#ifndef ANCHOR
#define ANCHOR
vec2 anchored(vec2 p,vec4 band){return vec2(dot(p,band.xy),dot(p,vec2(-band.y,band.x)))+band.zw;}
// Metres across a pixel on the ground, leaning towards its long side at grazing angles.
float groundFootprint(vec2 p){
 vec2 px=dFdx(p),py=dFdy(p);
 float wide=max(length(px),length(py));
 return mix(abs(px.x*py.y-px.y*py.x)/max(wide,.0001),wide,.55);
}
#endif
`;
