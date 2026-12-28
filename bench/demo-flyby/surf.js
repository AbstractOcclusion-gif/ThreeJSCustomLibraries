import {arrivalGLSL} from './beach.js';
import * as T from 'three';
import {SHORE_DEFAULTS} from '../../src/water/ocean/bed.js';
import {
  SURF_DEFAULTS,
  SURF_GLSL,
  applySurf,
  createSurfUniforms,
  setSurfTime,
} from '../../src/water/ocean/surf-waves.js';
import {shelfField} from './waterline.js';
import {loadPacked} from './coast.js';

const settings = {
  ...SURF_DEFAULTS,
  crestLength: 63,
  crestVariation: 0.97,
  waterlineFoam: 0.42,
  smallWaveFoam: 0.32,
  period: 10,
};
export const shelfGLSL = `
${shelfField}
${SURF_GLSL}
${arrivalGLSL}

uniform float surfGain;
uniform bool brightSurf,returnFlow,coastDrift;
// Resolve individual fronts only within a few pixels of a real, visible
// waterline. The coarse regional map contributes a broad shoal colour only.
float shoreFoam(vec4 bed,vec2 p,float range,float footprint,vec2 chop,float lace,sampler2D pattern){
 float resolved=(1.-smoothstep(2.2,9.,footprint))*(1.-smoothstep(470.,1450.,range));
 resolved*=detailWeight(detailUV(p))*surfGain;
 if(resolved<.002||bed.x>66.||bed.x< -6.)return 0.;
 float s=max(0.,bed.x+4.8*chop.x+1.6*chop.y);
 float grade=clamp(bed.w*.45,.055,.23);
 float water=max(.08,s*grade);
 SurfWaveSample wave=evaluateSurfWaves(p,water,s,bed.yz,grade,1.,uSurfBeatTime);
 // The kit fronts advance with increasing time and decreasing signed
 // distance. Phase zero is their arrival at this stretch of shoreline.
 vec3 arrival=localArrival(p);
 float lobe=arrival.y,fringe=arrival.z;
 float phase=fract(arrival.x-.5);
 float run=smoothstep(0.,SURF_SWASH_UPRUSH,phase);
 float ebb=smoothstep(SURF_SWASH_UPRUSH,1.,phase);
 float pulse=run-ebb;
 float travel=clamp(1.3+uSurfAmplitude*.92,1.6,6.);
 float broken=wave.whitewash+.24*wave.breaker;
 float wet=smoothstep(-6.,1.,bed.x);
 float edge=1.-smoothstep(5.,21.,s);
 if(coastDrift&&edge>0.){
   // Move lace over fixed world coordinates. Rotate only the displacement
   // so adjacent sections of curved shore cannot tear the texture apart.
   vec2 normal=bed.yz/max(.18,length(bed.yz));
   vec2 tangent=vec2(-normal.y,normal.x);
   float eddy=sin(dot(p,vec2(.041,.062))+uSurfBeatTime*SURF_TWO_PI/uSurfPeriod);
   float crossFlow=.72*eddy+.55*dot(tangent,uSurfWindDirXZ);
   vec2 moved=p-normal*(travel*pulse)-tangent*crossFlow;
   float mip=max(0.,log2(max(.001,footprint)*float(textureSize(pattern,0).x)*.146));
   float localLace=textureLod(pattern,moved*vec2(.137,.151)+chop*.24,mip).r;
   lace=mix(lace,localLace,edge);
 }
 if(returnFlow&&edge>0.){
   // The thin return front runs seaward after the fast uprush. It fragments
   // on its way out and dies before the next crest. No new land pixels.
   float age=max(0.,phase-SURF_SWASH_UPRUSH)/(1.-SURF_SWASH_UPRUSH);
   float centre=.65+travel*2.35*ebb;
   float width=.67+1.24*age+min(.9,footprint*.48);
   float trail=1.-smoothstep(.0,width,abs(s-centre+.76*chop.y));
   float gate=smoothstep(.0,.11,age)*(1.-smoothstep(.48,.97,age));
   broken+=edge*gate*trail*(.32+.59*lace)*(.65+.35*surfExposure(bed.yz));
 }
 if(brightSurf){
   float lip=wave.lipShape*.34+wave.breaker*.28;
   float strand=smoothstep(-.86,.64,.67*lobe+.41*fringe+1.35*chop.y);
   float beach=1.-smoothstep(.27,2.1+2.6*pulse+strand,s);
   float froth=broken*1.38+lip+beach*(.14+.44*pulse)*(.38+.62*lace);
   froth*=.54+.6*strand;
   float foam=smoothstep(.028,.71,froth+.074*chop.y);
   return clamp(resolved*wet*foam*(.32+.68*smoothstep(.04,.77,lace))*(.53+.47*strand),0.,1.);
 }
 float segment=smoothstep(-.19,.13,chop.y+.28*(lace-.5));
 return resolved*wet*smoothstep(.055,.64,broken+chop.y*.12)*(.25+.75*lace)*(.38+.62*segment);
}`;

export function breakerGain(combined, foam, bright) {
  // Clear-weather residual swell used to vanish after two contrast gates.
  // Keep the calm preset and Whitecaps zero exactly foam-free.
  const energy = bright
    ? Math.sqrt(T.MathUtils.smoothstep(combined, 0, 1.18))
    : T.MathUtils.smoothstep(combined, 0, 1.8);
  return Math.min(1.3, foam * energy);
}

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
  Object.assign(water, surf, {
    beachWash: {value: true},
    runupGain: {value: 0},
    brightSurf: {value: true},
    returnFlow: {value: true},
    coastDrift: {value: true},
    wideShelf: {value: wide},
    bayShelf: {value: bay},
    surfGain: {value: 0},
  });
  return {
    beachUniforms: {
      ...surf,
      beachWash: water.beachWash,
      runupGain: water.runupGain,
      beachLace: water.lace,
      returnFlow: water.returnFlow,
      surfGain: water.surfGain,
    },
    update(heights, foam) {
      water.runupGain.value = T.MathUtils.smoothstep(heights.combined, 0, 0.62);
      applySurf(surf, settings, heights.swell, water.heading.value, SHORE_DEFAULTS);
      setSurfTime(surf, water.clock.value, settings.period);
      water.surfGain.value = breakerGain(heights.combined, foam, water.brightSurf.value);
    },
    dispose() {
      wide.dispose();
      bay.dispose();
    },
  };
}
