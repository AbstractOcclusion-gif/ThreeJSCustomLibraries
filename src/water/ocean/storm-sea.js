// The breaking waves of a storm in open water: the surf fronts of surf-waves.js with their set, their thrown crest, their
// bore and their foam, run before the wind over a depth that stands for the wave's own limit, since no bottom breaks them
// here. From Flyby (Flyby-project, bench/demo-flyby/storm-sea.js), less its island. An ocean has them with `storm: true`.
import {MathUtils, Vector4} from 'three';
import {SURF_DEFAULTS, setSurfTime} from './surf-waves.js';

export const STORM_SEA = Object.freeze({
  height: 20, // m, of a crest about to break
  spacing: 270, // m between crests
  overshoot: 1.52, // of the height, that the highest waves of a set ask for: past 1.05 they fall into a bore
  slope: 0.3, // of the beach that would break them this way: plunging
  from: 4.6, // m of sea, wind and swell together, where the first of these waves shows
  full: 10.6, // m of sea, where they have all their height
  still: 0.45, // share of the ordinary sea that they take the place of
});
const PERIOD = Math.sqrt(STORM_SEA.spacing / 1.56); // s, of deep water waves of that length
const GAMMA = 1.1, // SURF_GAMMA_MAX, for a slope over 0.1
  DEPTH = STORM_SEA.height / GAMMA;
const settings = {
  ...SURF_DEFAULTS,
  crestVariation: 0,
  setStrength: 0.5,
  lean: 0.35,
  crestThrow: 0.8,
  foamTrailLength: 1.5,
  foamTileSize: 37, // m, for waves this size
  foamStrength: 0.62, // under 1 the crest stays torn into lace
  foamFeather: 0.35,
  ambientFade: 1, // the share of the ordinary sea is in the mask
  lastingFoam: 0, // that of a shore
};
const DRAWN = [365, 1057], // m from the eye, between which the waves sink into a mesh too coarse for them
  LINES = [9, 40]; // m across a pixel, between which the fronts no longer stand out as lines
// Crests are not straight, and no two bend alike: [metres to and fro, radians a metre along the crest, across it, phase].
const BENDS = [
  [95, 0.0013, 0.0009, 0.4],
  [44, 0.0034, -0.0021, 0],
  [31, 0.0071, 0.0033, 1.7],
  [9, 0.0163, 0.0061, 4.1],
];
// Wave groups, as in the water library's waves.js: the size of a sum of four long waves that never line up twice the same
// way. They run before the wind at half the speed of the crests, which are high where a group is. Its own variation of
// the crests, two sines, comes back every 220 m along a crest in this wind.
// waves: [m long, heading]. full: size of the sum where a crest has all its height. least: share left between groups.
const GROUPS = {
  waves: [
    [430, 0.3],
    [610, 1.75],
    [990, 2.9],
    [1600, 4.35],
  ].map(([length, way]) => [((2 * Math.PI) / length) * Math.cos(way), ((2 * Math.PI) / length) * Math.sin(way), 7 * way]),
  full: 3.3,
  least: 0.14,
  speed: (0.5 * STORM_SEA.spacing) / PERIOD, // m/s
};
// Round the foot of a tornado, as over a shoal: the waves that come near meet a depth that shrinks, break and fall. The
// water is drawn up in a ring round the foot, in arms that turn with it. reach, ring, width: radii of its strongest wind.
const SHOAL = {
  reach: [1.4, 9],
  depth: 0.3,
  calm: 0.65,
  ring: 1.15,
  width: 0.75,
  rise: 5,
  dip: 4,
  arms: 3,
  wind: 2.2,
  turn: 0.9,
};
const f = (x) => (Number.isInteger(x) ? x + '.' : x.toFixed(6));
const bend = (of) => `vec4(${BENDS.map(of).join(',')})`;

// Needs SHORE_GLSL and SURF_GLSL. Takes the place of the shore's own surfSampleAt and surfLastCrestAt (fft.js).
export const STORM_GLSL = `
// x and z of a tornado's foot, its radius, and how far it has grown.
uniform vec4 waterspout;
// How close, 0 to 1.
float shoaling(vec2 p){
 if(waterspout.w<=0.)return 0.;
 return waterspout.w*(1.-smoothstep(${SHOAL.reach.map(f).join(',')},distance(p,waterspout.xy)/waterspout.z));
}
// The depth that breaks the waves: their own limit, less in the shoal of a tornado.
float breakDepth(vec2 p){return ${f(DEPTH)}*(1.-${f(1 - SHOAL.depth)}*shoaling(p));}
float spoutArms(vec2 rel,float r){
 return .5+.5*sin(${f(SHOAL.arms)}*(atan(rel.y,rel.x)+${f(SHOAL.wind)}*log(max(r,.05))+uSurfBeatTime*${f(SHOAL.turn)}));
}
float spoutLift(vec2 p){
 vec2 rel=(p-waterspout.xy)/waterspout.z;
 float r=length(rel);
 if(waterspout.w<=0.||r>6.)return 0.;
 float ring=(r-${f(SHOAL.ring)})/${f(SHOAL.width)};
 return waterspout.w*(${f(SHOAL.rise)}*exp(-ring*ring)*(.55+.45*spoutArms(rel,r))-${f(SHOAL.dip)}*exp(-r*r*2.));
}
float spoutFoam(vec2 p){
 vec2 rel=(p-waterspout.xy)/waterspout.z;
 float r=length(rel);
 if(waterspout.w<=0.||r>9.)return 0.;
 return waterspout.w*exp(-max(0.,r-1.)*.55)*mix(1.,spoutArms(rel,r),smoothstep(.7,2.,r));
}
float seaGroups(vec2 p){
 p-=uSurfWindDirXZ*uSurfBeatTime*${f(GROUPS.speed)};
 vec4 at=vec4(${GROUPS.waves.map(([x, z, o]) => `dot(p,vec2(${x.toFixed(8)},${z.toFixed(8)}))+${f(o)}`).join(',')});
 return mix(${f(GROUPS.least)},1.,min(1.,length(vec2(dot(cos(at),vec4(1.)),dot(sin(at),vec4(1.))))/${f(GROUPS.full)}));
}
// Metres down the wind, along the bend of the crests, and how that grows with x and z.
float stormAlong(vec2 p,out vec2 way){
 vec2 w=uSurfWindDirXZ,side=vec2(-w.y,w.x);
 vec4 at=${bend(([, k, l, o]) => `dot(p,${f(k)}*side+${f(l)}*w)+${f(o)}`)},turn=cos(at);
 way=w+side*dot(turn,${bend(([a, k]) => f(a * k))})+w*dot(turn,${bend(([a, , l]) => f(a * l))});
 return dot(p,w)+dot(sin(at),${bend(([a]) => f(a))});
}
float stormDrawn(float range){return 1.-smoothstep(${DRAWN.map(f).join(',')},range);}
SurfWaveSample surfSampleAt(vec2 p,ShoreData shore){
 SurfWaveSample o=surfWaveSampleInert();
 if(waterspout.w>0.){
  o.height=spoutLift(p);
  o.slopeXZ=vec2(spoutLift(p+vec2(1.,0.)),spoutLift(p+vec2(0.,1.)))-o.height;
  o.whitewash=spoutFoam(p);
 }
 // The ordinary sea gives way to these waves, and to the whirl of a tornado.
 o.mask=1.-(1.-uSurfActive*uSurfAmplitude*${f(STORM_SEA.still / (STORM_SEA.height * STORM_SEA.overshoot))})*(1.-${f(SHOAL.calm)}*shoaling(p));
 if(uSurfActive<.5)return o;
 vec2 way;
 float s=-stormAlong(p,way),phase=surfFrontPhase(s,uSurfBeatTime),amp=surfPhaseAmp(p,phase)*seaGroups(p);
 float depth=breakDepth(p);
 SurfFrontTerms t=surfComputeFrontTerms(amp,phase,depth,${f(STORM_SEA.slope)});
 SurfFrontTerms next=surfComputeFrontTerms(amp,surfFrontPhase(s+SURF_SLOPE_EPSILON,uSurfBeatTime),depth,${f(STORM_SEA.slope)});
 SurfFrontFoam foam=surfFrontFoamFromTerms(t);
 float front=surfFrontHeightFromTerms(t);
 o.height+=front;
 o.crestThrow=surfFrontThrow(t);
 float stretch=1.-(surfFrontThrow(next)-o.crestThrow)/SURF_SLOPE_EPSILON;
 vec2 slope=way*(front-surfFrontHeightFromTerms(next))/(SURF_SLOPE_EPSILON*max(stretch,SURF_THROW_MIN_STRETCH));
#ifdef OCEAN_SCREEN_FILTER
 slope*=1.-smoothstep(${LINES.map(f).join(',')},max(length(dFdx(p)),length(dFdy(p))));
#endif
 o.slopeXZ+=slope;
 o.whitewash=max(o.whitewash,foam.whitewash);
 o.front=o.whitewash;
 o.breaker=clamp(foam.breaker,0.,1.);
 o.overCap=t.overCap;
 o.lipShape=foam.lipShape;
 o.trailAge=foam.trailAge;
 o.carry=foam.carry;
 return o;
}
SurfCrest surfLastCrestAt(vec2 p,ShoreData shore){
 SurfCrest o;o.age=0.;o.height=0.;o.strength=0.;o.speed=uSurfWavelength/uSurfPeriod;
 if(uSurfActive<.5)return o;
 vec2 way;
 float since=surfFrontPhase(-stormAlong(p,way),uSurfBeatTime)-.5,crest=floor(since);
 SurfFrontTerms t=surfComputeFrontTerms(surfFrontAmp(p,crest)*seaGroups(p),.5,breakDepth(p),${f(STORM_SEA.slope)});
 o.age=(since-crest)*uSurfPeriod;
 o.height=surfFrontHeightFromTerms(t);
 o.strength=t.cresting*(1.-SURF_BORE_CALM*t.broken);
 return o;
}`;

// u: createSurfUniforms() of the ocean.
export function createStormSea(u) {
  u.uSurfWavelength.value = STORM_SEA.spacing;
  u.uSurfPeriod.value = PERIOD;
  u.uSurfBandDepth.value = DEPTH;
  u.uSurfSetStrength.value = settings.setStrength;
  u.uSurfLean.value = settings.lean;
  u.uSurfCrestThrow.value = settings.crestThrow;
  u.uSurfCrestVariation.value = settings.crestVariation;
  u.uSurfFoamTrailLength.value = settings.foamTrailLength;
  u.uSurfFoamTileSize.value = settings.foamTileSize;
  u.uSurfFoamStrength.value = settings.foamStrength;
  u.uSurfFoamFeather.value = settings.foamFeather;
  u.uSurfAmbientFade.value = settings.ambientFade;
  u.uSurfLastingFoam.value = settings.lastingFoam;
  return {
    // The host may put a tornado's own `foot` there (weather/three/tornado.js), as its value.
    uniforms: {waterspout: {value: new Vector4(0, 0, 1, 0)}},
    // height: m of sea, wind and swell together. heading: radians. clock: s.
    update(height, heading, clock) {
      const strength = MathUtils.smoothstep(height, STORM_SEA.from, STORM_SEA.full);
      u.uSurfActive.value = strength > 0 ? 1 : 0;
      u.uSurfAmplitude.value = STORM_SEA.height * STORM_SEA.overshoot * strength;
      u.uSurfWindDirXZ.value.set(Math.cos(heading), Math.sin(heading));
      setSurfTime(u, clock, PERIOD);
    },
  };
}
