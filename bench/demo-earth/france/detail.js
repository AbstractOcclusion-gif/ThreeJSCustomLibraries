import {Vector4} from 'three';
import {anchor, anchorGLSL} from '../weather/anchor.js';

// Structure that a photograph is too coarse to show: 10 m per pixel over most of the
// world, against 1 m in France. As in InvestorsJourney, only the brightness of the detail
// against its own average is laid on the photograph, which keeps the colour. Each scale
// fades in where the photograph runs out and out before a pixel grows larger than it.
const NOISE_LAYER = 72,
  SIZES = [710, 263, 89], // metres of one repeat
  // The two fine channels of the noise have 20 waves or more to a repeat. Broader ones show it.
  TURNS = [0.3, 1.27, 2.2],
  // Metres per pixel of the photograph at which each scale starts to help.
  NEEDED = [
    [3, 20],
    [0.9, 5],
    [0.25, 1.4],
  ];
export const DETAIL_TWEAKS = {on: true, strength: 1};

export const detailGLSL = `
${anchorGLSL}
uniform vec4 detailBands[3];
uniform float detailStrength;
// Skip the contrast sample as well when all detail bands have faded out.
float detailWeight(float footprint,float metres){
 return metres<=${NEEDED[2][0]} ? 0. : 1.-smoothstep(5.,14.,footprint);
}
// c: the photograph. n: the normal, bent by the same relief.
vec3 groundDetail(vec3 c,vec2 p,float footprint,float metres,float share,float near,inout vec3 n){
 if(share<=0.)return c;
 // Dark green is canopy, light green is grass or crops. Grey is mostly built and stays clean.
 float luma=dot(c,vec3(.27,.6,.13));
 float green=smoothstep(.0,.07,c.g-max(c.r*.98,c.b));
 float canopy=green*(1.-smoothstep(.2,.4,luma));
 float built=1.-smoothstep(.03,.1,max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)));
 float amount=mix(mix(.42,.12,built),mix(.3,1.25,canopy),green);
 vec3 need=vec3(smoothstep(${NEEDED[0].map((x) => x.toFixed(2)).join(',')},metres),smoothstep(${NEEDED[1].map((x) => x.toFixed(2)).join(',')},metres),smoothstep(${NEEDED[2].map((x) => x.toFixed(2)).join(',')},metres));
 // Several scales together are as strong as one, and a blurred photograph says less
 // about what grows there.
 need*=inversesqrt(max(1.,dot(need,need)))*(1.-.45*smoothstep(4.,20.,metres));
 float relief=0.;
 vec2 bend=vec2(0.);
 for(int i=0;i<3;i++){
   if(need[i]<=0.)continue;
   vec4 band=detailBands[i];
   float lod=log2(max(footprint*length(band.xy)*193.,1.));
   vec4 t=textureLod(weatherCube,vec3(anchored(p,band),${NOISE_LAYER}.),lod)-.5;
   // Crowns are round lumps between narrow dark gaps. Their average fades with the mip levels.
   float crown=2.*(.136*exp(-pow(lod/2.2,2.))-abs(t.b));
   relief+=need[i]*mix(t.b+.6*t.a,crown,canopy);
   bend+=need[i]*t.ba;
 }
 amount*=detailStrength*near*share;
 n=normalize(n+vec3(bend.x,0.,bend.y)*.8*amount);
 return c*clamp(1.+.75*amount*relief,.55,1.5);
}
`;

export function createDetail(u, frame) {
  const tweaks = {...DETAIL_TWEAKS};
  Object.assign(u, {detailBands: {value: SIZES.map(() => new Vector4())}, detailStrength: {value: 0}});
  return {
    tweaks,
    update() {
      SIZES.forEach((size, i) => anchor(u.detailBands.value[i], frame.centre, TURNS[i], size));
      u.detailStrength.value = tweaks.on ? tweaks.strength : 0;
    },
  };
}
