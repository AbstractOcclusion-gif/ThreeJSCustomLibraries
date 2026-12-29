// The look of a river: stones on gravel, water that fills the bed up to a level, and the foam and ripples that the
// current carries. Developed in Flyby (Lacabarede, December 2026). The GLSL is written for a host shader that declares
// surfaceSample, bedColour, groundDx, groundDy, groundRange, groundBump, slope, fresh, waterTilt, waterShelter and
// bankNoise. light.js declares them for this module's own meshes.
import {BANK_GLSL} from '../ocean/bank.js';
export {BANK_GLSL};
export const float = n => n.toFixed(4);
const LUMA = 'vec3(.2126,.7152,.0722)'; // Rec. 709 weights
const PAINT = {photoGrey: .16, shade: [.45, 1.5], softness: .12}; // evenly lit ground, how far its light and dark may push, m of edge
export const STREAM_LAYER = {bed: 0, water: 1}; // slices of riverbed.gz

// Small streams: stones on gravel, and water that fills the bed up to a level,
// so that the higher stones stand out of it. The ground shader calls it, and
// the light rig shades its stones and ripples as it does any ground.
const range = (r) => r.map(float).join(',');
export const BED = {
  widest: 1.5, // m of half width, from which a river has its own water
  tile: 5, // m, TILE in scripts/make-riverbed.py
  relief: 0.3, // m between the lowest gravel and the top of the tallest stone, TOP there
  ripple: 1.6, // m, RIPPLE there
};
export const LOOK = {
  meander: [0.45, 0.8], // waves per metre and metres by which the width varies
  ragged: [1.7, 0.3], // the same for the bank's own edge
  bank: 0.7, // m of stones beyond the water
  level: [0.12, 0.62], // share of the relief under water, at the bank and in the middle
  deepest: 0.6, // share of the half width where the bed is at its lowest
  pools: [0.3, 0.12], // waves per metre along the stream, share of the relief
  rapid: [0.05, 0.3], // fall over run
  shallow: 0.15, // share of the relief that a rapid runs shallower
  speed: [0.3, 1.3], // m/s
  tilt: [0.16, 0.55], // slope of the ripples
  swell: 0.06, // share of the relief by which ripples lap the stones
  absorb: [2.6, 1.3, 1.7], // per metre, there and back
  depths: [0.02, 0.05, 0.04], // colour of deep water
  damp: [0.14, 0.5], // share of the relief above the water that stays damp, and its brightness
  refract: 0.5, // m of shift per metre of depth and slope
  dapple: 0.7, // light gathered on the bed by the ripples
  foam: [0.72, 0.76, 0.75],
  churn: 0.7, // share of a full rapid under foam
  wake: [0.25, 0.4, 0.45], // m behind a stone, foam in still and in fast water
  collar: [0.12, 0.3], // share of the relief, foam where fast water touches a stone
  fine: [0.04, 0.25], // m per pixel over which foam lace becomes an even tone
  photo: 0.6, // share of the photographed light and shade
  dry: [0.35, 0.8], // leaves on the stones of a seasonal stream, and its cover
  distant: [0.12, 0.6, 0.3], // m per pixel over which bare stones give way, and what stays of a dry bed
  rough: [0.004, 0.02], // mean square slope below the ripples drawn
  shelter: [0.03, 0.14, 0.35], // photographed brightness from closed to open sky, and the sky left under trees
};
const CYCLE = 1.4; // s, life of a drifting ripple
// The texture of a wide river's current, written by current.js, and its look.
export const CURRENT = {
  side: 48, // texels across
  across: 24, // m they cover
  rows: 1024, // texels along, one per metre
  layer: 960, // m from one layer to the next
  overlap: 32, // m a layer shares with the one before
  speed: 4, // m/s, the range is that far either way
  depth: [-0.5, 1.5], // m, the range of the water's depth, below 0 on the bank
};
export const RIVER = {
  rim: 0.5, // m short of the texture's edge
  shore: [0.1, 0.3], // m above the water up to which stones cover the bank, and more under tall ones
  soft: [0.15, 0.3], // m over which they give way to the ground, and its growth with the pixel
  rapid: [0.7, 2.4], // m/s from smooth to rough water
  foam: 0.64, // share of the foam that is drawn at its whitest
  broad: [0.23, 0.8, 0.5], // scale of the wide waves, their slope, and their hold on the foam
  lifted: [44, 58], // m from the camera over which the paint takes over from the water's own surface
};

// Ripples and foam lace drifting with the water. Needs surfaceSample and the derivatives groundDx, groundDy.
export const rippleGLSL = `
vec4 rippleAt(vec2 p){
 return surfaceSample(${STREAM_LAYER.water},p/${float(BED.ripple)},groundDx/${float(BED.ripple)},groundDy/${float(BED.ripple)});
}
// Two copies drift half a life apart. Each starts again while it is invisible.
vec4 drifting(vec2 p,vec2 velocity,float t){
 float a=fract(t/${float(CYCLE)}),b=fract(t/${float(CYCLE)}+.5);
 return mix(rippleAt(p-velocity*(a-.5)*${float(CYCLE)}),rippleAt(p.yx-velocity.yx*(b-.5)*${float(CYCLE)}).yxzw,abs(2.*a-1.));
}
// Wide waves under the ripples, so that no tile shows across a river.
vec4 riverRipple(vec2 p,vec2 velocity,float t){
 vec4 ripple=drifting(p,velocity,t),broad=drifting(p*${float(RIVER.broad[0])}+.37,velocity*${float(RIVER.broad[0])},t);
 ripple.xy+=(broad.xy-.5)*${float(RIVER.broad[1])};
 ripple.z=clamp(ripple.z+(broad.z-.5)*${float(RIVER.broad[2])},0.,1.);
 return ripple;
}`;
// The current at a place of a river: m/s along and across, foam, and depth in m.
export const currentGLSL = `
uniform highp sampler2DArray riverCurrent;
vec4 currentAt(float station,float side,float footprint){
 float layer=floor(station/${float(CURRENT.layer)});
 vec2 uv=vec2(side/${float(CURRENT.across)}+.5,(station-layer*${float(CURRENT.layer)}+${float(CURRENT.overlap)})/${float(CURRENT.rows)});
 vec4 here=textureLod(riverCurrent,vec3(uv,layer),max(0.,log2(footprint/${float(CURRENT.across / CURRENT.side)})));
 return vec4((here.rg*2.-1.)*${float(CURRENT.speed)},here.b,mix(${range(CURRENT.depth)},here.a));
}`;

// leaves: the linear colour of a dry bed's litter.
export const streamBedGLSL = (leaves) => `
// How much of the water is drawn by surface.js above this ground: its foam, its waves and its light.
float waterLifted=0.;
float riverCover=0.; // what the river hides of the ground under it
vec4 bedAt(vec2 p){
 return surfaceSample(${STREAM_LAYER.bed},p/${float(BED.tile)},groundDx/${float(BED.tile)},groundDy/${float(BED.tile)});
}
${rippleGLSL}
// Water up to a level over the bed, both as shares of its relief. churn: foam the water brings along.
vec3 streamWater(vec3 ground,vec2 p,vec4 stone,float level,vec2 velocity,float rapid,float churn,vec4 ripple,float cover,float shade,float bright,float footprint){
 vec2 bump=stone.xy*2.-1.;
 vec2 tilt=(ripple.xy*2.-1.)*mix(${range(LOOK.tilt)},rapid);
 float over=level+${float(LOOK.swell)}*(ripple.w*2.-1.)-stone.w;
 float wet=smoothstep(-1.,1.,over/(.03+.35*footprint));
 float depth=max(0.,over)*${float(BED.relief)};
 vec2 q=(p-tilt*depth*${float(LOOK.refract)})/${float(BED.tile)};
 vec3 bed=bedColour(q,groundDx/${float(BED.tile)},groundDy/${float(BED.tile)}).rgb;
 bed*=mix(1.,${float(LOOK.damp[1])},smoothstep(-${float(LOOK.damp[0])},0.,over));
 vec3 water=mix(vec3(${range(LOOK.depths)}),bed*(1.+${float(LOOK.dapple)}*(ripple.w*2.-1.)*wet),exp(-vec3(${range(LOOK.absorb)})*2.*depth));
 vec3 colour=mix(bed,water,wet);
 // White water: down a rapid, in the wake of a stone that stands out, and around it.
 float upstream=smoothstep(0.,.15,bedAt(p-velocity/max(length(velocity),1e-3)*${float(LOOK.wake[0])}).w-level);
 float touching=1.-smoothstep(0.,${float(LOOK.collar[0])},over);
 churn+=upstream*mix(${range(LOOK.wake.slice(1))},rapid)+touching*${float(LOOK.collar[1])}*rapid;
 churn=min(churn,.95);
 float lace=mix(smoothstep(1.-churn,1.15-churn,ripple.z),churn*.6,smoothstep(${range(LOOK.fine)},footprint))*wet*(1.-waterLifted);
 colour=mix(colour,vec3(${range(LOOK.foam)}),lace);
 groundBump=mix(groundBump,bump*mix(1.,.5,wet)+tilt*wet*(1.-waterLifted),cover);
 fresh=vec3(cover*wet*(1.-lace)*(1.-waterLifted),0.,mix(${range(LOOK.rough)},rapid));
 waterTilt=slope.xz/max(.3,slope.y)+tilt;
 waterShelter=mix(${float(LOOK.shelter[2])},1.,smoothstep(${range(LOOK.shelter.slice(0, 2))},bright));
 riverCover=cover;
 return mix(ground,colour*shade,cover);
}
// edge: metres outside the surveyed width. fade: what distance leaves of the stream.
vec3 stonyStream(vec3 ground,vec2 p,vec3 kind,float edge,vec2 heading,float t,float footprint,float fade){
 vec2 flow=heading/max(length(heading),1e-3);
 edge+=(bankNoise(p*${float(LOOK.meander[0])})-.5)*${float(LOOK.meander[1])}+(bankNoise(p*${float(LOOK.ragged[0])})-.5)*${float(LOOK.ragged[1])};
 vec4 stone=bedAt(p);
 float soft=max(footprint,${float(PAINT.softness)});
 // From the air a stream is its water: grey banks would make a road of it.
 float close=1.-smoothstep(${range(LOOK.distant.slice(0, 2))},footprint),bank=${float(LOOK.bank)}*close;
 float cover=clamp(.5+(bank*(.2+stone.w)-edge)/soft,0.,1.)*min(1.,2.*(kind.x+bank)/soft)*fade;
 if(cover<.003)return ground;
 float bright=dot(ground,${LUMA});
 float shade=mix(1.,clamp(bright/${float(PAINT.photoGrey)},${range(PAINT.shade)}),${float(LOOK.photo)});
 vec3 up=normalize(slope);
 float rapid=smoothstep(${range(LOOK.rapid)},dot(up.xz,flow)/max(.3,up.y));
 vec2 bump=stone.xy*2.-1.;
 if(kind.y<.5){
  vec3 dry=bedColour(p/${float(BED.tile)},groundDx/${float(BED.tile)},groundDy/${float(BED.tile)}).rgb;
  cover*=${float(LOOK.dry[1])}*mix(${float(LOOK.distant[2])},1.,close);
  dry=mix(vec3(${range(leaves)}),dry,close);
  groundBump=mix(groundBump,bump,cover);
  return mix(ground,mix(dry,vec3(${range(leaves)}),${float(LOOK.dry[0])}*(1.-stone.w))*shade,cover);
 }
 float level=mix(${range(LOOK.level)},smoothstep(0.,${float(LOOK.deepest)},-edge/kind.x))
  +${float(LOOK.pools[1])}*(2.*bankNoise(p*${float(LOOK.pools[0])})-1.)-${float(LOOK.shallow)}*rapid;
 return streamWater(ground,p,stone,level,flow*mix(${range(LOOK.speed)},rapid),rapid,${float(LOOK.churn)}*rapid,drifting(p,flow*mix(${range(LOOK.speed)},rapid),t),cover,shade,bright,footprint);
}
// A wide river. station and side: metres along it and to the left of its middle line.
${currentGLSL}
uniform float riverLift;
vec3 currentRiver(vec3 ground,vec2 p,float station,float side,vec2 heading,float t,float footprint,float fade){
 if(abs(side)>${float(CURRENT.across / 2 - RIVER.rim)})return ground;
 vec4 here=currentAt(station,side,footprint);
 float depth=here.a;
 vec4 stone=bedAt(p);
 float cover=smoothstep(0.,1.,(depth+${float(RIVER.shore[0])}+${float(RIVER.shore[1])}*stone.w)/(${float(RIVER.soft[0])}+${float(RIVER.soft[1])}*footprint))*fade;
 if(cover<.003)return ground;
 vec2 flow=heading/max(length(heading),1e-3);
 vec2 velocity=flow*here.x+vec2(-flow.y,flow.x)*here.y;
 float rapid=smoothstep(${range(RIVER.rapid)},length(here.xy));
 vec4 ripple=riverRipple(p,velocity,t);
 waterLifted=riverLift*(1.-smoothstep(${range(RIVER.lifted)},groundRange));
 float bright=dot(ground,${LUMA});
 float shade=mix(1.,clamp(bright/${float(PAINT.photoGrey)},${range(PAINT.shade)}),${float(LOOK.photo)});
 return streamWater(ground,p,stone,depth/${float(BED.relief)},velocity,rapid,here.b*${float(RIVER.foam)},ripple,cover,shade,bright,footprint);
}`;
