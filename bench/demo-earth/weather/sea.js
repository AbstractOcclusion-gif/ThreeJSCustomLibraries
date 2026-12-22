import {Vector2, Vector3, Vector4} from 'three';
import {tileSizes} from '../../demo-flyby/spectrum.js';
import {APERIODIC_GLSL} from '../../../src/water/ocean/aperiodic.js';
import {RADIUS} from '../navigation.js';
import {FOG_LAYER} from './height-fog.js';

// The open sea for the globe and the streamed tiles. Waves are Flyby 17's slope
// texture, filtered with distance: slopes too fine to see turn into roughness, so
// that the same sea carries ripples below the aircraft and one sun glint from orbit.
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
  JUMP_KM = 40;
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
export const seaGLSL = `
${APERIODIC_GLSL}
// Turn and scale from metres east and south of the eye, then phase at the eye.
uniform vec4 seaBands[5];
uniform vec4 seaLook; // waves, glitter, foam, on
uniform float seaCover;
struct Sea{vec3 direct,rest;};
vec2 seaUV(vec2 p,vec4 band){return vec2(dot(p,band.xy),dot(p,vec2(-band.y,band.x)))+band.zw;}
vec4 seaTap(vec2 uv,float lod){return textureLod(weatherCube,vec3(uv,${SEA_LAYER}.),lod)-.5;}
// Radiance of the sky in one direction. The same haze as in valleyAir.
vec3 seaSky(vec3 r,float height,float mu){
 float day=smoothstep(-.093,.27,mu);
 float dusk=smoothstep(-.12,.025,mu)*(1.-smoothstep(.025,.31,mu));
 vec3 horizon=mix(vec3(.0026,.0048,.012),vec3(.41,.56,.74),day);
 float toward=max(0.,dot(r,sun));
 horizon+=dusk*vec3(.62,.24,.055)*pow(toward,5.);
 vec3 clear=mix(horizon,horizon*vec3(.26,.46,.84),smoothstep(0.,.55,height));
 vec3 grey=mix(vec3(.002,.003,.006),vec3(.40,.45,.52),day);
 clear=mix(clear,grey,.8*seaCover);
 return clear*mix(1.,.5,skyGloom);
}
// Water over sand keeps the turquoise of the photograph, deep water has its own colour.
vec3 seaBody(vec3 photo){
 float shallow=smoothstep(.27,.5,photo.g)*smoothstep(-.02,.06,photo.b-photo.r);
 return mix(vec3(.004,.025,.061),photo*photo*vec3(.35,.8,.85),shallow);
}
// up: vertical at the point. rel: km from the eye. wind: m/s east and north.
// body: colour of the water itself. direct is relative to the sun on a level plane.
Sea seaSurface(vec3 up,vec3 ray,vec3 rel,vec2 wind,vec3 body,float mu){
 vec2 p=1000.*vec2(dot(rel,fogAxis),dot(rel,fogSouth));
 vec2 px=dFdx(p),py=dFdy(p);
 float wide=max(length(px),length(py));
 float narrow=abs(px.x*py.y-px.y*py.x)/max(wide,.0001);
 float footprint=mix(narrow,wide,.55);
 // Even a calm sea keeps some old swell.
 float speed=sqrt(dot(wind,wind)+2.5);
 // Cox and Munk: mean square slope against the wind at 10 m.
 float slopes=(.003+.00512*speed)*seaLook.x*seaLook.x;
 float gust=textureLod(weatherCube,vec3(seaUV(p,seaBands[4]),72.),0.).r;
 gust=mix(gust,.5,smoothstep(50.,170.,footprint));
 slopes*=mix(.45,1.55,smoothstep(.25,.75,gust));
 // A quarter of it is ripples that no texture shows.
 float seen=.75*slopes,rough=.25*slopes;
 float deviation=sqrt(.5*seen)/${f(TEXTURE_DEVIATION * total)};
 vec4 waves[4];
 vec2 slope=vec2(0.),warp=vec2(0.);
 float crest=0.,crests=.0001;
 float shares[4]=float[4](${BANDS.map((b) => f(b.share)).join(',')});
 for(int i=3;i>=0;i--){
   vec4 band=seaBands[i];
   float scale=length(band.xy);
   float lod=log2(max(footprint*scale*193.,1.));
   float kept=exp(-pow(lod/3.4,2.));
   vec4 w=vec4(0.);
   if(lod<6.5){
     vec2 uv=seaUV(p,band)+warp;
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
   // Only waves of some length break.
   if(i>0){crest+=shares[i]*w.a;crests+=shares[i]*shares[i]*kept*kept;}
   float share=shares[i]/${f(total)};
   rough+=seen*share*share*(1.-kept*kept);
 }
 slope*=deviation;
 vec3 n=normalize(up-slope.x*fogAxis-slope.y*fogSouth);
 vec3 v=-ray;
 float nv=max(.02,dot(n,v));
 // Bruneton: the mean Fresnel term of a rough sea.
 float sigma=sqrt(rough);
 float fresnel=.02+.98*pow(1.-min(1.,nv),5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
 vec3 r=reflect(ray,n);
 float height=abs(dot(r,up))+.6*sigma;
 Sea sea;
 vec3 h=normalize(v+sun);
 float nh=max(.05,dot(n,h)),nh2=nh*nh;
 float spread=exp(-(1.-nh2)/(nh2*rough))/(rough*nh2*nh2);
 float glint=(.02+.98*pow(1.-max(0.,dot(v,h)),5.))*spread/(4.*max(nv,.12));
 // Whitecaps cover this share of the sea (Monahan). Streaks beside them trail wider.
 float cover=min(.35,2.2*3.84e-6*pow(max(speed,.01),3.41))*seaLook.z*mix(.5,1.6,gust);
 float level=sqrt(max(0.,-2.*log(clamp(2.5*cover,.0001,1.))));
 float ridge=crest/(${f(TEXTURE_DEVIATION)}*sqrt(crests));
 float lost=smoothstep(3.,16.,footprint);
 float foam=mix(smoothstep(level-.18,level+.42,ridge),cover,lost)*step(.0002,cover);
 float day=smoothstep(-.13,.14,mu);
 vec3 light=vec3(.005,.012,.034)+vec3(.115,.16,.22)*day;
 // Thin crests let light through.
 body*=1.+.55*clamp(ridge,-1.,1.6)*(1.-lost);
 sea.rest=mix(body*light*(1.-fresnel)+fresnel*seaSky(r,height,mu),vec3(.72)*light*1.5,foam);
 sea.direct=mix(body*(1.-fresnel)*max(mu,0.)+min(glint*seaLook.y*smoothstep(-.02,.06,mu),14.)*vec3(1.1,1.,.8),vec3(.62)*max(mu,0.),foam);
 return sea;
}
`;

export function createSea(u, frame, atlas) {
  const bands = Array.from({length: 5}, () => new Vector4()),
    look = new Vector4(),
    wind = new Vector2(),
    seen = new Vector3(),
    tweaks = {...SEA_TWEAKS};
  Object.assign(u, {
    seaBands: {value: bands},
    seaLook: {value: look},
    seaWind: {value: wind},
    seaCover: {value: 0},
  });
  let clock = 0,
    heading = null;
  return {
    tweaks,
    update(s, dt) {
      clock += dt;
      const [east, north] = atlas.vector(s.up, 0);
      wind.set(east, north);
      if (heading === null || s.km > HIDDEN_KM || seen.distanceTo(s.up) * RADIUS > JUMP_KM)
        heading = Math.atan2(-north, east);
      seen.copy(s.up);
      const {x, y} = frame.centre;
      const set = (i, turn, size, drift) => {
        const c = Math.cos(heading + turn) / size,
          d = Math.sin(heading + turn) / size,
          a = c * x + d * y - (drift * clock) / size,
          b = c * y - d * x;
        bands[i].set(c, d, a - Math.floor(a), b - Math.floor(b));
      };
      BANDS.forEach(({turn, drift}, i) => set(i, turn, tileSizes[i], drift));
      set(4, 0.7, GUST_KM * 1000, Math.hypot(east, north));
      look.set(tweaks.waves, tweaks.glitter, tweaks.foam, tweaks.on ? 1 : 0);
      u.seaCover.value = s.sky?.amount ?? atlas.coverage(s.up)[0];
    },
  };
}
