import {BANK_GLSL} from '../../../src/water/ocean/bank.js';

// Shared by the survey masks and the streamed, signed-distance atlas.
// Keep the deep lake path cheap. Only the first few metres need shore wash.
export const freshwaterGLSL = BANK_GLSL + `
vec3 freshWater(vec3 bed,vec2 p,float depthM,float t,float pixel,float fresnel,float current){
 float fine=1.-smoothstep(.85,5.,pixel);
 vec3 water=bankWater(bed,p,depthM,t,pixel,fresnel,current);
 if(depthM<4. && fine>.001){
   vec3 wash=bankWash(p,depthM,t,mix(.27,.46,current),pixel);
   water+=vec3(.18,.24,.25)*wash.y*fine*(1.-smoothstep(2.,4.,depthM));
 }
 return water;
}
vec3 roadSurface(vec3 pavement,float grain,float fringe,float closeUp,float wetness){
 vec3 grit=vec3(.16,.132,.096)*(.82+.36*grain);
 vec3 paved=pavement+.014*(grain-.5)*closeUp;
 return mix(paved,grit,fringe*.49*closeUp)*mix(1.,.76,wetness);
}
`;
