import {MathUtils} from 'three';
import {BAY, REGION, SOUTH, gridGLSL} from './coast.js';

// Signed metres to the baked shoreline, positive seaward. Read the same
// linear-filtered texels for the wave solver, the camera and the fragment mask.
const BREAKER_RUN = 34;
function sample(t, x, z, span) {
  const {width: n, data} = t.image;
  const fx = MathUtils.clamp((x / span + 0.5) * n - 0.5, 0, n - 1),
    fz = MathUtils.clamp((z / span + 0.5) * n - 0.5, 0, n - 1);
  const i = Math.min(n - 2, Math.floor(fx)),
    j = Math.min(n - 2, Math.floor(fz)),
    k = (j * n + i) * 4;
  const row = (offset) => MathUtils.lerp(data[offset], data[offset + 4], fx - i);
  return (MathUtils.lerp(row(k), row(k + n * 4), fz - j) - 32) / 0.75;
}
export function shoreDistance(u, x, z) {
  const r = Math.max(Math.abs(x), Math.abs(z - SOUTH)) / BAY;
  if (r <= 0.44) return sample(u.bayShelf.value, x, z - SOUTH, BAY);
  const far = sample(u.wideShelf.value, x, z, REGION);
  return r >= 0.5
    ? far
    : MathUtils.lerp(sample(u.bayShelf.value, x, z - SOUTH, BAY), far, MathUtils.smoothstep(r, 0.44, 0.5));
}
export function shoreGain(u, x, z) {
  return MathUtils.smoothstep(shoreDistance(u, x, z), 0, BREAKER_RUN);
}
export const shelfField = `
${gridGLSL}
uniform sampler2D wideShelf,bayShelf;
vec4 shoreField(vec2 p){
 vec2 uv=detailUV(p);
 float weight=detailWeight(uv);
 vec4 field=textureLod(wideShelf,regionUV(p),0.);
 if(weight>0.)field=mix(field,textureLod(bayShelf,uv,0.),weight);
 return vec4((field.r*255.-32.)/.75,(field.gb*255.-128.)/127.,field.a);
}`;
export function limitBreakers(source) {
  const key = 'vec3 d = choppiness * field.derivative;';
  if (!source.includes(key)) throw Error('Missing ocean displacement hook');
  return (
    shelfField +
    source.replace(
      key,
      `
   float gain=smoothstep(0.,${BREAKER_RUN}.,shoreField(vSource).x);
   field.height*=gain;
   field.shift*=gain;
   field.slope*=gain;
   field.derivative*=gain;
   ${key}`,
    )
  );
}
