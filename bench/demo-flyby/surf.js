import * as T from 'three';
import {SHORE_DEFAULTS} from '../../src/water/ocean/bed.js';
import {
  SURF_DEFAULTS,
  SURF_GLSL,
  applySurf,
  createSurfUniforms,
  setSurfTime,
} from '../../src/water/ocean/surf-waves.js';
import {loadPacked, gridGLSL} from './coast.js';

const settings = {
  ...SURF_DEFAULTS,
  crestLength: 63,
  crestVariation: 0.97,
  waterlineFoam: 0.42,
  smallWaveFoam: 0.32,
  period: 10,
};
export const shelfGLSL = `
${gridGLSL}
${SURF_GLSL}
uniform sampler2D wideShelf,bayShelf;
uniform float surfGain;
vec4 shoreField(vec2 p){
 vec2 uv=detailUV(p);
 float weight=detailWeight(uv);
 vec4 field=texture2D(wideShelf,regionUV(p));
 if(weight>0.)field=mix(field,texture2D(bayShelf,uv),weight);
 return vec4((field.r*255.-32.)/.75,(field.gb*255.-128.)/127.,field.a);
}
// Resolve individual fronts only within a few pixels of a real, visible
// waterline. The coarse regional map contributes a broad shoal colour only.
float shoreFoam(vec4 bed,vec2 p,float range,float footprint,vec2 chop,float lace){
 float resolved=(1.-smoothstep(2.2,9.,footprint))*(1.-smoothstep(470.,1450.,range));
 resolved*=detailWeight(detailUV(p))*surfGain;
 if(resolved<.002||bed.x>66.||bed.x< -6.)return 0.;
 float s=max(0.,bed.x+4.8*chop.x+1.6*chop.y);
 float grade=clamp(bed.w*.45,.055,.23);
 float water=max(.08,s*grade);
 SurfWaveSample wave=evaluateSurfWaves(p,water,s,bed.yz,grade,1.,uSurfBeatTime);
 float broken=wave.whitewash+.24*wave.breaker;
 float wet=smoothstep(-6.,1.,bed.x);
 float segment=smoothstep(-.19,.13,chop.y+.28*(lace-.5));
 return resolved*wet*smoothstep(.055,.64,broken+chop.y*.12)*(.25+.75*lace)*(.38+.62*segment);
}`;

export async function createSurf(water, size) {
  const bytes = await loadPacked(new URL('./assets/surf.gz', import.meta.url));
  if (bytes.byteLength !== size * size * 8) throw Error('Invalid shoreline grid');
  function map(offset) {
    const t = new T.DataTexture(new Uint8Array(bytes, offset, size * size * 4), size, size, T.RGBAFormat);
    t.minFilter = t.magFilter = T.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
  const wide = map(0),
    bay = map(bytes.byteLength / 2);
  const surf = createSurfUniforms();
  Object.assign(water, surf, {wideShelf: {value: wide}, bayShelf: {value: bay}, surfGain: {value: 0}});
  return {
    update(heights, foam) {
      applySurf(surf, settings, heights.swell, water.heading.value, SHORE_DEFAULTS);
      setSurfTime(surf, water.clock.value, settings.period);
      water.surfGain.value = Math.min(1.3, foam * T.MathUtils.smoothstep(heights.combined, 0, 1.8));
    },
    dispose() {
      wide.dispose();
      bay.dispose();
    },
  };
}
