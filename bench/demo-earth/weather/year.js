import {direction} from '../navigation.js';
import {MIDNIGHT, WEATHER_DAYS} from './source-time.js';

// The yearly film is orbital only. Five templates constrain a scripted
// animation. They cannot establish climatological means or forecast a day.
const [jan,mar,sep,dec] = WEATHER_DAYS;
const sources = [jan,mar,MIDNIGHT,sep,dec];
export const YEAR_LAYERS = sources.length;
export const DAYS = 365;
const DAY = 86400000, START = Date.UTC(2025,0,1);
const N = 193, ROWS = 96;
const dates = sources.map(ms => {
  const d = new Date(ms);
  return (Date.UTC(2025,d.getUTCMonth(),d.getUTCDate())-START)/DAY;
});
export const wrapDay = d => d - DAYS*Math.floor(d/DAYS);
export function yearPair(out, first, day) {
  const d = wrapDay(day);
  let b = dates.findIndex(t => t>d);
  if (b < 0) b = 0;
  const a = (b+sources.length-1)%sources.length;
  const t = wrapDay(d-dates[a])/wrapDay(dates[b]-dates[a]);
  return out.set(first+a,first+b,t*t*(3-2*t),d/DAYS);
}

// One westward circuit, with a daylight observation on every date. Skip
// the nights so a short film never flashes between daylight and darkness.
export function yearShot(day) {
  const d = wrapDay(day), phase = d/DAYS;
  const lon = -360*phase, lat = 11+30*Math.cos(2*Math.PI*phase);
  const utc = START + (Math.floor(d)+((.5+phase)%1))*DAY;
  return {lat,lon,utc};
}

// Lazy, once per app. Each slice holds a 193 x 96 periodic strip of
// cloud fractions and another of surface snow and seasonal colour.
export function packYear(out, original, calendar, lookup) {
  const work = new Uint8Array(72*N*N*4);
  const points = Array.from({length: N*ROWS}, (_,i) =>
    direction(Math.floor(i/N)*180/(ROWS-1)-90, (i%N+.5)*360/N-180));
  for (let layer=0;layer<sources.length;layer++) {
    const day = sources[layer];
    if (day!==MIDNIGHT) calendar(day,work);
    const data = day===MIDNIGHT ? original : work;
    for (let i=0;i<points.length;i++) {
      const p=points[i], at=4*(layer*N*N+i);
      for (let k=0;k<3;k++) {
        const cover = .25*lookup(data,p,1,0,k)+.5*lookup(data,p,3,0,k)+.25*lookup(data,p,4,0,k);
        out[at+k]=Math.round(cover);
        out[at+4*N*ROWS+k]=day===MIDNIGHT ? (k===0?0:128) : Math.round(lookup(data,p,3,3,k+1));
      }
    }
  }
}

export const yearGLSL = `
uniform vec4 yearTime;
vec2 yearUV(vec3 n){
 return vec2(atan(n.y,n.x+1.e-8)*.159154943+.5,asin(clamp(n.z,-1.,1.))*.318309886+.5);
}
vec3 seasonSample(vec2 uv,float row){
 vec2 st=vec2(uv.x,(row+.5+clamp(uv.y,0.,1.)*95.)/193.);
 return mix(textureLod(weatherCube,vec3(st,yearTime.x),0.).rgb,
            textureLod(weatherCube,vec3(st,yearTime.y),0.).rgb,yearTime.z);
}
// Integer annual turns keep the seam closed. Perturb the paths with a
// travelling wave, then mix tropical easterlies and midlatitude westerlies.
// This is an authored film, independent of the archive replay clock.
vec3 yearCloud(vec3 n){
 vec2 uv=yearUV(n);
 float y=yearTime.w, a=6.2831853*(uv.x-10.*y);
 float belt=smoothstep(.15,.55,abs(n.z));
 float pole=1.-smoothstep(.85,1.,abs(n.z));
 vec2 bend=vec2(.024*sin(15.*n.z+2.*a)+.009*cos(7.*a-18.849556*y),
                 .027*sin(3.*a+9.*n.z)+.012*sin(6.*a+31.41593*y))*pole;
 vec3 anchor=seasonSample(uv,0.);
 vec3 west=seasonSample(uv+vec2(5.*y,0.)-.7*bend,0.);
 vec3 east=seasonSample(uv-vec2(11.*y,0.)+bend,0.);
 vec3 cirrus=seasonSample(uv-vec2(17.*y,0.)+bend.yx*.72,0.);
 vec3 cloud=mix(west,east,belt);
 cloud.yz=mix(cloud.yz,cirrus.yz,vec2(.27,.75));
 // Restore some of the contrast lost in the temporal and spatial blends.
 cloud=mix(anchor,cloud,.86*pole);
 return clamp(vec3(.44,.31,.32)+(cloud-vec3(.44,.31,.32))*vec3(1.38,1.31,1.27),0.,1.);
}
`;
