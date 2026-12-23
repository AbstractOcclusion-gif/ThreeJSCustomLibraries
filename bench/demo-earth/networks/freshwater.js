import {BANK_GLSL} from '../../../src/water/ocean/bank.js';
import {mirrorGLSL} from '../weather/sea.js';

// With FRESH_LIGHT the paint is only the body of the water. The sky and the sun on its
// surface are added by freshLight once the ground is lit. The Flyby bay has neither
// uniform and keeps the fixed sky colour in its paint.
export const freshLightGLSL = '#define FRESH_LIGHT\n';
// The mapped phase makes one turn in 48 m of channel. Its eighth harmonic is a ripple.
const PHASE_METRES = 48,
  RIPPLE_METRES = PHASE_METRES / 8,
  RIPPLE_SPEED = 1.5, // m/s downstream
  RIPPLE_TURN = ((2 * Math.PI) / RIPPLE_METRES) * RIPPLE_SPEED, // rad/s
  // Slope of the ripples and of the long waves under them.
  RIPPLE_TILT = 0.075,
  WAVE_TILT = 0.022,
  LAKE_TILT = 0.05, // two crossing trains of short waves
  // Banks and a short fetch leave this share of the slopes of the open sea.
  SHELTER = {river: 0.35, lake: 0.6};
const f = (x) => x.toFixed(4);

// Shared by the survey masks and the streamed, signed-distance atlas.
// Keep the deep lake path cheap. Only the first few metres need shore wash.
export const freshwaterGLSL = BANK_GLSL + `
#ifdef FRESH_LIGHT
${mirrorGLSL}
uniform vec2 seaWind;
// Set by the paint, read by freshLight: share of water, tilt towards the eye, mean square slope.
vec3 fresh=vec3(0.);
// glint: what the sun adds on top, apart so that a cloud can still take it away.
vec3 freshLight(vec3 lit,vec3 up,vec3 ray,float mu,vec3 beam,out vec3 glint){
 glint=vec3(0.);
 if(fresh.x<.002||seaLook.w<.5)return lit;
 vec3 along=ray-up*dot(ray,up);
 vec3 n=normalize(up-along*(fresh.y/max(.05,length(along))));
 float nv=max(.02,-dot(n,ray)),sigma=sqrt(fresh.z);
 float fresnel=roughFresnel(nv,sigma);
 vec3 r=reflect(ray,n);
 vec3 mirrored=fresnel*seaSky(r,abs(dot(r,up))+.6*sigma,mu);
 glint=fresh.x*glitter(sunGlint(n,-ray,nv,fresh.z),mu)*beam;
 return mix(lit,lit*(1.-fresnel)+mirrored,fresh.x);
}
#endif
vec3 freshWater(vec3 bed,vec2 p,float depthM,float t,float pixel,float fresnel,float current){
 float fine=1.-smoothstep(.85,5.,pixel);
 #ifdef FRESH_LIGHT
 fresnel=0.;
 fresh.yz=vec2(0.,${f(SHELTER.lake)}*windSlopes(seaWind));
 #endif
 vec3 water;
 if(current<.01 && depthM>4.){
   // Broad wind lanes survive minification. Fade the small wavelets
   // before their wavelength falls below the ground pixel footprint.
   float wind=bankNoise(p*vec2(.036,.105)+t*vec2(.06,.029))-.5;
   float crest=sin(p.x*.51+p.y*1.25+wind*5.+t*1.38);
   float ripple=crest*(1.-smoothstep(.48,2.,pixel));
   #ifdef FRESH_LIGHT
   float cross=sin(p.x*1.9-p.y*1.1+wind*9.+t*2.1)*(1.-smoothstep(.3,1.2,pixel));
   fresh.y=${f(LAKE_TILT)}*(.55*ripple+.45*cross)*(.6+1.6*max(0.,wind+.3));
   fresh.z*=1.+.8*wind;
   water=vec3(.009,.058,.068);
   #else
   float sky=clamp(.035+.31*fresnel+.034*wind+.016*ripple,0.,.65);
   water=mix(vec3(.009,.058,.068),vec3(.31,.47,.56),sky);
   water+=vec3(.042,.065,.07)*smoothstep(.69,1.,ripple)*smoothstep(-.17,.37,wind);
   #endif
 }else water=bankWater(bed,p,depthM,t,pixel,fresnel,current);
 if(depthM<4. && fine>.001){
   vec3 wash=bankWash(p,depthM,t,mix(.27,.46,current),pixel);
   water+=vec3(.18,.24,.25)*wash.y*fine*(1.-smoothstep(2.,4.,depthM));
 }
 return water;
}
// A tint on the existing ground texture. No clock, wave or noise. Its light does not move.
vec3 streamPaint(vec3 ground,float depthM){
 #ifdef FRESH_LIGHT
 fresh.yz=vec2(0.,${f(SHELTER.river)}*windSlopes(seaWind));
 #endif
 return mix(ground,mix(vec3(.095,.145,.125),vec3(.024,.094,.092),
                        smoothstep(-.4,1.8,depthM)),.86);
}
vec2 doubled(vec2 z){return vec2(z.x*z.x-z.y*z.y,2.*z.x*z.y);}
// The map already contains the downstream phase. Rotate its second
// harmonic directly, without recovering an angle or sampling noise.
vec3 riverPaint(vec3 ground,vec2 p,float depthM,vec2 flow,float t,float pixel,float fresnel){
 vec2 phase=doubled(flow);
 vec3 water=streamPaint(ground,depthM);
 #ifdef FRESH_LIGHT
 float broad=1.-smoothstep(1.,5.,pixel),near=1.-smoothstep(.5,2.,pixel);
 // Filtering shortens the vector along the banks, where the water is slower as well.
 float strength=min(1.,1.3*dot(flow,flow));
 fresh.y=${f(WAVE_TILT)}*broad*dot(phase,vec2(-sin(t*.84),cos(t*.84)));
 if(near>.001){
   // The same phase three times doubled. Noise bends the crests out of straight bars.
   vec2 fine=doubled(doubled(phase/max(.05,length(phase))));
   float gust=bankNoise(p*.31);
   float a=t*${f(RIPPLE_TURN)}+5.*gust;
   fresh.y+=${f(RIPPLE_TILT)}*near*(.35+.65*bankNoise(p*.83))*dot(fine,vec2(-sin(a),cos(a)));
 }
 fresh.y*=strength;
 return water;
 #else
 float wave=dot(phase,vec2(cos(t*.84),sin(t*.84)));
 float crest=smoothstep(.42,.98,wave)*(1.-smoothstep(1.,5.,pixel));
 return water+vec3(.11,.18,.21)*(.68*fresnel+.30*crest);
 #endif
}
vec3 roadPaint(vec3 ground,vec3 pigment,float wetness){
 // Retain the photograph's grain and colour even along the centre of a road.
 return mix(ground,pigment*(1.-.24*wetness),.65);
}
`;
