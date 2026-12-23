import {BANK_GLSL} from '../../../src/water/ocean/bank.js';

// Shared by the survey masks and the streamed, signed-distance atlas.
// Keep the deep lake path cheap. Only the first few metres need shore wash.
export const freshwaterGLSL = BANK_GLSL + `
vec3 freshWater(vec3 bed,vec2 p,float depthM,float t,float pixel,float fresnel,float current){
 float fine=1.-smoothstep(.85,5.,pixel);
 vec3 water;
 if(current<.01 && depthM>4.){
   // Broad wind lanes survive minification. Fade the small wavelets
   // before their wavelength falls below the ground pixel footprint.
   float wind=bankNoise(p*vec2(.036,.105)+t*vec2(.06,.029))-.5;
   float crest=sin(p.x*.51+p.y*1.25+wind*5.+t*1.38);
   float ripple=crest*(1.-smoothstep(.48,2.,pixel));
   float sky=clamp(.035+.31*fresnel+.034*wind+.016*ripple,0.,.65);
   water=mix(vec3(.009,.058,.068),vec3(.31,.47,.56),sky);
   water+=vec3(.042,.065,.07)*smoothstep(.69,1.,ripple)*smoothstep(-.17,.37,wind);
 }else water=bankWater(bed,p,depthM,t,pixel,fresnel,current);
 if(depthM<4. && fine>.001){
   vec3 wash=bankWash(p,depthM,t,mix(.27,.46,current),pixel);
   water+=vec3(.18,.24,.25)*wash.y*fine*(1.-smoothstep(2.,4.,depthM));
 }
 return water;
}
// A tint on the existing ground texture. No clock, wave, glint or noise.
// Keep minor water legible at contact. From normal flying distance
// let the imagery carry it without drawing another blue line.
float minorWaterWeight(float km){
 return .55*(1.-smoothstep(.06,.24,km));
}
vec3 streamPaint(vec3 ground,float depthM){
 return mix(ground,mix(vec3(.095,.145,.125),vec3(.024,.094,.092),
                        smoothstep(-.4,1.8,depthM)),.86);
}
// The map already contains the downstream phase. Rotate its second
// harmonic directly, without recovering an angle or sampling noise.
vec3 riverPaint(vec3 ground,float depthM,vec2 flow,float t,float pixel,float fresnel){
 vec2 phase=vec2(flow.x*flow.x-flow.y*flow.y,2.*flow.x*flow.y);
 float wave=dot(phase,vec2(cos(t*.84),sin(t*.84)));
 float crest=smoothstep(.42,.98,wave)*(1.-smoothstep(1.,5.,pixel));
 return streamPaint(ground,depthM)+vec3(.11,.18,.21)*(.68*fresnel+.30*crest);
}
vec3 roadPaint(vec3 ground,vec3 pigment,float wetness){
 // Retain the photograph's grain and colour even along the centre of a road.
 return mix(ground,pigment*(1.-.24*wetness),.65);
}
`;
