import {MathUtils, Vector2, Vector3, Vector4} from 'three';
import {advanceSea, seaTargets} from '../../demo-flyby/sea-state.js';
import {createSwell, swellGLSL} from './swell.js';
import {tileSizes} from '../../demo-flyby/spectrum.js';
import {APERIODIC_GLSL} from '../../../src/water/ocean/aperiodic.js';
import {RADIUS} from '../navigation.js';
import {anchor, anchorGLSL} from './anchor.js';
import {FOG_LAYER} from './height-fog.js';
import {seaSkyGLSL} from './sky-light.js';

// One sea for the globe and streamed tiles. Long Flyby waves carry the
// ripple texture. Slopes too fine to see turn into roughness from orbit.
export const SEA_LAYER = FOG_LAYER + 1,
  SEA_SIDE = 256; // of the Flyby texture
// Flyby's turn against the wind, drift in m/s and share of the slope, finest first.
const BANDS = [
    {turn: 0, drift: 1.6, share: 0.48},
    {turn: -0.4334, drift: 4, share: 0.38},
    {turn: 0.2838, drift: 7.5, share: 0.22},
    {turn: 0, drift: 12, share: 0.13},
  ],
  TEXTURE_DEVIATION = 0.162, // of one channel
  GUST_KM = 5.3; // patches of rougher and smoother water
const total = Math.hypot(...BANDS.map((b) => b.share));
// Turn a new wind into the pattern only where nobody sees it swing.
const HIDDEN_KM = 30,
  JUMP_KM = 40,
  YEAR_GUST_SPEED = 4, // m/s, stable at the same scrubber time
  WIND_RESPONSE = 3.2; // per second, like the short wind sea
export const SEA_TWEAKS = {on: true, waves: 1, glitter: 1, foam: 1};

// Resample the periodic texture to the side of the weather array.
export function seaLayer(source, n) {
  if (source.length !== 4 * SEA_SIDE * SEA_SIDE) throw Error('Sea spectrum dimensions');
  const out = new Uint8Array(4 * n * n),
    step = SEA_SIDE / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x * step,
        v = y * step,
        a = Math.floor(u),
        b = Math.floor(v),
        at = (i, j, c) => source[4 * (((b + j) % SEA_SIDE) * SEA_SIDE + ((a + i) % SEA_SIDE)) + c],
        p = u - a,
        q = v - b;
      for (let c = 0; c < 4; c++)
        out[4 * (y * n + x) + c] = Math.round(
          (at(0, 0, c) * (1 - p) + at(1, 0, c) * p) * (1 - q) + (at(0, 1, c) * (1 - p) + at(1, 1, c) * p) * q,
        );
    }
  return out;
}

const f = (x) => x.toFixed(5);
// What any flat water mirrors: the sea, rivers and lakes share the sky and the sun.
// Needs sun and skyGloom. Comes before the first shader that uses it, so it guards itself.
export const mirrorGLSL = `
#ifndef WATER_MIRROR
#define WATER_MIRROR
uniform vec4 seaLook; // waves, glitter, foam, on
uniform float seaCover;
${seaSkyGLSL}// Bruneton: the mean Fresnel term of a rough surface.
float roughFresnel(float nv,float sigma){
 return .02+.98*pow(1.-min(1.,nv),5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
}
// Cox and Munk: mean square slope of open water against the wind at 10 m.
float windSlopes(vec2 wind){return .003+.00512*sqrt(dot(wind,wind)+2.5);}
// The sun in facets around the normal. rough: their mean square slope.
float sunGlint(vec3 n,vec3 v,float nv,float rough){
 vec3 h=normalize(v+sun);
 float nh=max(.05,dot(n,h)),nh2=nh*nh;
 float spread=exp(-(1.-nh2)/(nh2*rough))/(rough*nh2*nh2);
 return (.02+.98*pow(1.-max(0.,dot(v,h)),5.))*spread/(4.*max(nv,.12));
}
// Relative to the sun on a level plane, as the direct light of the ground.
vec3 glitter(float glint,float mu){
 return min(glint*seaLook.y*smoothstep(-.02,.06,mu),14.)*vec3(1.1,1.,.8);
}
#endif
`;
export const seaGLSL = `
${APERIODIC_GLSL}
${anchorGLSL}
${mirrorGLSL}
${swellGLSL}
uniform vec3 seaState; // speed, significant height, breaking strength
// Turn and scale from metres east and south of the eye, then phase at the eye.
uniform vec4 seaBands[5];
struct Sea{vec3 direct,rest;};
vec4 seaTap(vec2 uv,float lod){return textureLod(weatherCube,vec3(uv,${SEA_LAYER}.),lod)-.5;}
// Water over sand keeps the turquoise of the photograph, deep water has its own colour.
vec3 seaBody(vec3 photo){
 // An optical shoal hint in already-wet pixels only. Retain regional
 // colour in the distance without sampling another texture or baking glint.
 float clear=smoothstep(.025,.16,photo.b-photo.r)*(1.-smoothstep(.59,.83,photo.r));
 float shoal=clear*smoothstep(.112,.48,photo.g)*smoothstep(.56,1.05,photo.g/max(.08,photo.b));
 vec3 bottom=mix(vec3(.009,.087,.134),vec3(.037,.30,.245),smoothstep(.21,.56,photo.g));
 vec3 body=mix(bottom,photo*photo*vec3(.35,.8,.85),.44);
 return mix(vec3(.004,.025,.061),body,shoal);
}
// up: vertical at the point. rel: km from the eye. wind: m/s east and north.
// body: colour of the water itself. direct is relative to the sun on a level plane.
Sea seaSurface(vec3 up,vec3 ray,vec3 rel,vec2 wind,vec3 body,float mu){
 vec2 p=1000.*vec2(dot(rel,fogAxis),dot(rel,fogSouth));
 float footprint=groundFootprint(p);
 // Keep the wind field spatially varying on the distant planet.
 float nearSea=(1.-smoothstep(18.,30.,heightKm))*(1.-smoothstep(40.,100.,length(rel)));
 float speed=mix(length(wind),seaState.x,nearSea);
 float slopes=windSlopes(vec2(speed,0.))*seaLook.x*seaLook.x;
 vec3 wave=vec3(0.);
 if(nearSea>0.&&footprint<67.)wave=swellAt(p,footprint)*nearSea*seaLook.x;
 float face=clamp(wave.z*3./max(1.,seaState.y),-1.,1.);
 // Tilt the finer facets onto the swell. Compress the crests and
 // spread the troughs without moving the wet mask or the shoreline.
 float steep=1.+.32*face;
 // Shift the small ripples towards the eye on high crests. Limit
 // parallax at grazing angles so a distant wave cannot fold back.
 vec2 viewPlane=vec2(dot(ray,fogAxis),dot(ray,fogSouth));
 p-=viewPlane*(wave.z/max(.4,-dot(ray,up)));

 float gust=textureLod(weatherCube,vec3(anchored(p,seaBands[4]),72.),0.).r;
 gust=mix(gust,.5,smoothstep(50.,170.,footprint));
 slopes*=mix(.45,1.55,smoothstep(.25,.75,gust));
 // A quarter of it is ripples that no texture shows.
 float seen=.75*slopes,rough=max(.00065,.25*slopes);
 float deviation=sqrt(.5*seen)/${f(TEXTURE_DEVIATION * total)};
 vec2 slope=vec2(0.),warp=vec2(0.);
 float crest=0.,crests=.0001,flecks=0.;
 float shares[4]=float[4](${BANDS.map((b) => f(b.share)).join(',')});
 for(int i=3;i>=0;i--){
   vec4 band=seaBands[i];
   float scale=length(band.xy);
   float lod=log2(max(footprint*scale*193.,1.));
   float kept=exp(-pow(lod/3.4,2.));
   vec4 w=vec4(0.);
   if(lod<6.5){
     vec2 uv=anchored(p,band)+warp;
     if(i==2){
       // Three taps on one band hide the repeat, and it bends the finer ones.
       OceanAperiodicTriangle tri=oceanAperiodicTriangleAt(uv-band.zw,1.42);
       vec3 k=oceanAperiodicVarianceWeights(tri.weights);
       w=seaTap(oceanAperiodicSampleUv(uv,tri.vertex0),lod)*k.x+
         seaTap(oceanAperiodicSampleUv(uv,tri.vertex1),lod)*k.y+
         seaTap(oceanAperiodicSampleUv(uv,tri.vertex2),lod)*k.z;
     }else w=seaTap(uv,lod);
     warp=(i==2?.057:.089)*w.ba;
     if(i==3)warp=vec2(0.);
   }
   vec2 axis=band.xy/scale;
   slope+=shares[i]*(w.x*axis+w.y*vec2(-axis.y,axis.x));
   if(i<2)flecks+=w.b+.6*w.a;
   // Only waves of some length break.
   if(i>0){crest+=shares[i]*w.a;crests+=shares[i]*shares[i]*kept*kept;}
   float share=shares[i]/${f(total)};
   rough+=seen*share*share*(1.-kept*kept);
 }
 slope=slope*deviation+wave.xy*steep;
 vec3 n=normalize(up-slope.x*fogAxis-slope.y*fogSouth);
 #ifdef LIVE_SHELF
 body=shelfBody(body,ray,up,n,rel,footprint);
 #endif
 vec3 v=-ray;
 float nv=max(.02,dot(n,v));
 float sigma=sqrt(rough);
 // Retain a sharper sky reflection on the visible wave faces.
 float fresnel=roughFresnel(nv,sigma);
 float resolved=nearSea*(1.-smoothstep(4.,38.,footprint));
 fresnel=mix(fresnel,.045+.82*pow(1.-min(1.,nv),4.),.68*resolved);
 vec3 r=reflect(ray,n);
 float height=abs(dot(r,up))+.6*sigma;
 Sea sea;
 vec3 skyColour=seaSky(r,height,mu);
 if(projected&&castShadows&&cloudAmount>0.&&resolved>0.&&mu>.04){
   // Intersect the reflected ray with the same 2 km cloud sheet as
   // the shadow grid. Undo lightAt's solar projection back to sea level.
   vec3 cloud=rel+r*(referenceKm/max(.10,dot(r,up)))-sun*(referenceKm/max(.055,dot(sun,vertical)));
   float weight,open=lightAt(cloud,0.,weight);
   vec3 silver=vec3(.69,.75,.83)*mix(.15,1.,smoothstep(.04,.5,mu))*(1.-.72*skyGloom);
   skyColour=mix(skyColour,silver,.72*resolved*weight*(1.-open));
 }
 float glint=sunGlint(n,v,nv,rough);
 // A bright core and a wider sheen. Both use the direct beam so
 // cloud shadows, sunset and the existing glitter control still apply.
 float toward=max(0.,dot(r,sun));
 glint+=resolved*(.12*pow(toward,12.)+.56*pow(toward,180.));
 // Whitecaps cover this share of the sea (Monahan). Streaks beside them trail wider.
 float cover=min(.35,2.2*3.84e-6*pow(max(speed,.01),3.41)*seaLook.z*mix(.5,1.6,gust));
 float level=sqrt(max(0.,-2.*log(clamp(2.5*cover,.0001,1.))));
 float ridge=crest/(${f(TEXTURE_DEVIATION)}*sqrt(crests));
 float lost=smoothstep(3.,16.,footprint);
 float breaker=seaState.z*resolved;
 float peak=mix(ridge,.61*ridge+1.16*face+.83*flecks-.66,breaker);
 float foam=mix(smoothstep(level-.18,level+.42,peak),cover,lost)*step(.0002,cover);
 foam*=1.-breaker*(1.-lost)*(.5-.5*smoothstep(-.35,.35,flecks));
 float day=smoothstep(-.13,.14,mu);
 vec3 light=vec3(.005,.012,.034)+vec3(.115,.16,.22)*day;
 // Thin crests let light through.
 body*=1.+.48*clamp(ridge,-1.,1.6)*(1.-lost);
 body*=1.+.48*face;
 float flank=clamp(.45+.42*face+.7*dot(wave.xy,seaBands[3].xy/length(seaBands[3].xy)),0.,1.);
 body+=vec3(.01,.17,.15)*flank*flank*breaker;
 sea.rest=mix(body*light*(1.-fresnel)+fresnel*skyColour,vec3(.72)*light*1.5,foam);
 // Moonlight follows the astronomical phase and vanishes below the horizon.
 if(mu<0.&&resolved>0.){
   float lunar=.5*(1.-dot(moon,sun))*smoothstep(.0,.13,dot(up,moon));
   float path=pow(max(0.,dot(r,moon)),115.);
   sea.rest+=vec3(.035,.058,.094)*path*lunar*(1.-seaCover)*(1.-foam)*seaLook.y*resolved*(1.-day);
 }
 sea.direct=mix(body*(1.-fresnel)*max(mu,0.)+glitter(glint,mu),vec3(.62)*max(mu,0.),foam);
 return sea;
}
`;

export function createSea(u, frame, atlas) {
  const bands = Array.from({length: 5}, () => new Vector4()),
    swell = createSwell(u),
    heights = {wind: 0, swell: 0},
    targets = {},
    state = new Vector3(),
    look = new Vector4(),
    wind = new Vector2(),
    seen = new Vector3(),
    tweaks = {...SEA_TWEAKS};
  Object.assign(u, {
    seaBands: {value: bands},
    seaState: {value: state},
    seaLook: {value: look},
    seaWind: {value: wind},
    seaCover: {value: 0},
  });
  let clock = 0,
    gustDrift = 0,
    heading = null,
    annual = false;
  return {
    tweaks,
    heights,
    get speed() {
      return state.x;
    },
    update(s, dt) {
      const [east, north] = atlas.vector(s.up, 0);
      wind.set(east, north); // Freshwater keeps its own archived wind.
      const year = s.year;
      const reset = heading === null || !!year !== annual || s.km > HIDDEN_KM ||
        seen.distanceTo(s.up) * RADIUS > JUMP_KM;
      annual = !!year;
      const x = year?.windEast ?? east, y = year?.windNorth ?? north;
      if (reset) heading = Math.atan2(-y, x);
      seen.copy(s.up);
      const target = (!annual ? s.sky?.presetWind : null) ?? Math.hypot(x, y);
      const speed = reset || annual ? target : MathUtils.damp(state.x, target, WIND_RESPONSE, dt);
      seaTargets('auto', target, targets);
      advanceSea(heights, targets, dt, reset || annual);
      state.set(speed, heights.combined, heights.breakers);
      if (!annual) {
        clock += dt;
        gustDrift += speed * dt;
      }
      const seconds = year?.seconds ?? clock;
      swell(frame.centre, heading, seconds, heights);
      BANDS.forEach(({turn, drift}, i) =>
        anchor(bands[i], frame.centre, heading + turn, tileSizes[i], drift * seconds),
      );
      anchor(bands[4], frame.centre, heading + 0.7, GUST_KM * 1000, annual ? YEAR_GUST_SPEED * seconds : gustDrift);
      look.set(tweaks.waves, tweaks.glitter, tweaks.foam, tweaks.on ? 1 : 0);
      u.seaCover.value = s.year?.cover[0] ?? s.sky?.amount ?? atlas.coverage(s.up)[0];
    },
  };
}
