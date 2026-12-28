import {MathUtils} from 'three';
import {track} from './shower.js';

// Project the site onto the known trajectory. The time since closest approach
// survives camera cuts, flight away/back, a loop and arbitrary timeline seeks.
// Accelerated seconds on the harbour track, not a meteorological forecast.
const speed2 = track.east ** 2 + track.south ** 2;
const fringe = track.radius / Math.sqrt(speed2);
const soak = 9,
  evaporation = 23;
const ramp = MathUtils.smoothstep;
export function moisture(cell, time, x, z) {
  const dx = x - cell.x,
    dz = z - cell.y;
  const lag = -(dx * track.east + dz * track.south) / speed2;
  const across = (dx * track.south - dz * track.east) ** 2 / (speed2 * track.radius ** 2);
  const close = time - lag;
  const peak = (1 - ramp(across, 0.03, 0.95)) * ramp(Math.min(close, track.duration - close), 0, 8);
  const age = MathUtils.euclideanModulo(lag + fringe, track.duration) - fringe;
  return peak * ramp(age, -fringe, -fringe + soak) * (1 - ramp(age, 10, 10 + evaporation));
}
export const moistureGLSL = `
float wetAt(vec2 site){
 if(stormFX.z<.5)return 0.;
 vec2 delta=site-shower.xy;
 vec2 drift=vec2(${track.east}.,${track.south}.);
 float lag=-dot(delta,drift)/${speed2}.;
 float across=dot(delta,vec2(drift.y,-drift.x))*shower.z;
 float closest=showerTime-lag;
 float peak=(1.-smoothstep(.03,.95,across*across/${speed2}.))*smoothstep(0.,8.,min(closest,${track.duration}.-closest));
 float age=mod(lag+${fringe},${track.duration}.)-${fringe};
 return peak*smoothstep(-${fringe},-${fringe - soak},age)*(1.-smoothstep(10.,${10 + evaporation}.,age));
}`;

// Only the nearby pad uses a detailed film. Its gutters dry last. Project the six
// pairs of guide lights into the reflection from the same layout as the meshes.
export const wetPaint = `
float water=wetAt(site.xz);
if(water>.002){
 vec3 V=normalize(cameraPosition-site);
 float grazing=1.-abs(V.y);
 float fresnel=.14+.74*grazing*grazing*grazing;
 vec2 groove=abs(fract(uv0*8.)-.5);
 float seam=smoothstep(.467,.5,max(groove.x,groove.y));
 float patchiness=texture2D(wearMap,uv0*1.35).g*.76+texture2D(wearMap,uv0*4.6).g*.24;
 float puddle=smoothstep(.46,.555,patchiness+.075*seam-.25*(1.-water))*water;
 float rings=0.;
 // Small impacts cross the larger ones on the close pad only.
 if(stormFX.y>0. && rain>.01){
   float primary=impactRing(site.xz,showerTime);
   float fine=dropWave(mat2(.3846,-.9231,.9231,.3846)*site.xz*2.15+vec2(4.7,1.3),showerTime*1.17);
   rings=(primary+.68*fine)*rain*mix(.44,1.22,puddle);
 }
 float grain=texture2D(wearMap,uv0*11.).g-.5;
 vec3 N=normalize(vec3(grain*.085+rings*.22,1.,grain*.12-rings*.17));
 vec3 R=reflect(-V,N);
 float glint=pow(max(0.,dot(R,uSkySun)),105.);
 if(glint>.0001){
   glint*=castLight(site,N);
   if(guardGlints){
     vec2 offset=uSkySun.xz*(max(0.,520.-site.y)/max(.08,uSkySun.y));
     glint*=cloudBeam((site.xz+offset-flightWind)/8960.+.5,flightLight.xyz)*flightLight.w*smoothstep(.01,.13,uSkySun.y);
   }
 }
 vec3 sky=mix(vec3(.015,.032,.069),mix(seaHorizon,vec3(.113,.21,.33),.51+.43*rain),flightLight.w);
 vec3 light=sky*(.52+abs(R.y)*.25)+vec3(2.,1.4,.74)*glint*(1.-rain);
 vec2 local=uv0-.5;
 vec2 reach=local+vec2(dot(R,padAxis.xyz),dot(R,vec3(padAxis.z,0.,-padAxis.x)))*(.16/(padAxis.w*max(.05,R.y)));
 float side=abs(abs(reach.x)-(.5-.24/padAxis.w));
 float row=abs(fract((reach.y/(1.-.48/padAxis.w)+.5)*5.+.5)-.5);
 float lamp=(1.-smoothstep(.0,.053,side))*(1.-smoothstep(.0,.14,row));
 light+=lamp*vec3(.045,1.08,.78)+strikeLight(site)*vec3(.47,.68,1.1);
 colour=mix(colour*(1.-.17*water),light,(.14*water+.8*puddle)*fresnel);
 colour+=vec3(.26,.41,.53)*rings*(.12+flightLight.w)*(.28+.88*puddle);
}`;
