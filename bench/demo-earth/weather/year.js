import {ORBIT_HANDOFF_KM} from './altitude.js';
import {WIDTH,HEIGHT,STEPS,CELL_SPEED,WIND_SCALE,WIND_ZERO} from './fluid.js';
import {direction} from '../navigation.js';
import {MIDNIGHT, WEATHER_DAYS} from './source-time.js';

// The three views share five weather templates for the scripted
// animation. They cannot establish climatological means or forecast a day.
const [jan,mar,sep,dec] = WEATHER_DAYS;
const sources = [jan,mar,MIDNIGHT,sep,dec];
export const YEAR_LAYERS = sources.length;
export const DAYS = 365;
const DAY = 86400000, START = Date.UTC(2025,0,1);
// Each square array layer has two periodic strips and one unused row.
// These dimensions belong to the archived templates, not the fluid grid.
export const YEAR_SIDE = 193, YEAR_ROWS = 96;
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
export function yearShot(day,pin=null,solarOffset=null) {
  const d = wrapDay(day), phase = d/DAYS;
  const lon = pin?.lon ?? -360*phase, lat = pin?.lat ?? 11+30*Math.cos(2*Math.PI*phase);
  const utc = START + (solarOffset==null
    ? Math.floor(d)+((.5-lon/360)%1)
    : d+solarOffset-lon/360)*DAY;
  return {lat,lon,utc};
}

// Lazy, once per app. Each slice holds a 193 x 96 periodic strip of
// cloud fractions and another of surface snow and seasonal colour.
export function packYear(out, original, calendar, lookup) {
  const work = new Uint8Array(72*YEAR_SIDE*YEAR_SIDE*4);
  const points = Array.from({length: YEAR_SIDE*YEAR_ROWS}, (_,i) =>
    direction(Math.floor(i/YEAR_SIDE)*180/(YEAR_ROWS-1)-90, (i%YEAR_SIDE+.5)*360/YEAR_SIDE-180));
  for (let layer=0;layer<sources.length;layer++) {
    const day = sources[layer];
    if (day!==MIDNIGHT) calendar(day,work);
    const data = day===MIDNIGHT ? original : work;
    for (let i=0;i<points.length;i++) {
      const p=points[i], at=4*(layer*YEAR_SIDE*YEAR_SIDE+i);
      for (let k=0;k<3;k++) {
        const cover = .25*lookup(data,p,1,0,k)+.5*lookup(data,p,3,0,k)+.25*lookup(data,p,4,0,k);
        out[at+k]=Math.round(cover);
        out[at+4*YEAR_SIDE*YEAR_ROWS+k]=day===MIDNIGHT ? (k===0?0:128) : Math.round(lookup(data,p,3,3,k+1));
      }
    }
  }
}

// Trace both ends of a twelve-hour interval with the wind at the
// column. Each new origin enters at zero weight, including on 1 January.
export const TRACE_HOURS=12;
const spans=DAYS*24/TRACE_HOURS;
const seconds=TRACE_HOURS*3600;
export function yearMotion(out,origins,day) {
  const x=wrapDay(day)*24/TRACE_HOURS, k=Math.floor(x), t=x-k;
  const phase=i=>2*Math.PI*137*(i%spans)/spans;
  const a=phase(k),b=phase(k+1);
  origins.set(640*Math.cos(a),640*Math.sin(a),640*Math.cos(b),640*Math.sin(b));
  out.set(t*seconds,(t-1)*seconds,t*t*(3-2*t));
}

// CPU counterpart of seasonSample and yearCloud. Flyby's local cut, the
// upper decks and the solar pass need the same column as the orbit shader.
// Match RepeatWrapping and the half-texel offset of the two packed strips.
const clamp = v => Math.max(0, Math.min(1,v));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = t => clamp(t)**2*(3-2*clamp(t));
export function yearColumn(data, pair, n, out = [], air=[0,0,0,0]) {
  const tau=2*Math.PI, y=pair.w;
  const u=Math.atan2(n.y,n.x+1e-8)/tau+.5, v=Math.asin(Math.max(-1,Math.min(1,n.z)))/Math.PI+.5;
  const tick=y*spans, t=tick-Math.floor(tick);
  const du=air[2]*STEPS*TRACE_HOURS/24/(WIDTH*Math.max(.26,Math.hypot(n.x,n.y)));
  const dv=air[3]*STEPS*TRACE_HOURS/24/HEIGHT;
  const belt=smooth((Math.abs(n.z)-.15)/.4), pole=1-smooth((Math.abs(n.z)-.85)/.15);
  function trace(dt) {
    const time=y-dt/spans, x=u-dt*du, a=tau*(x-10*time);
    const dx=(.024*Math.sin(15*n.z+2*a)+.009*Math.cos(7*a-3*tau*time))*pole;
    const dy=(.027*Math.sin(3*a+9*n.z)+.012*Math.sin(6*a+5*tau*time))*pole;
    return [x+dx,v-dt*dv+dy,time];
  }
  const left=trace(t),right=trace(t-1);
  function sample(x,t,k) {
    x=(x-Math.floor(x))*YEAR_SIDE-.5;
    t=clamp(t)*(YEAR_ROWS-1);
    const i=Math.floor(x), j=Math.min(YEAR_ROWS-2,Math.floor(t));
    const col=(i+YEAR_SIDE)%YEAR_SIDE, next=(col+1)%YEAR_SIDE;
    function row(layer,r) {
      const start=4*YEAR_SIDE*(YEAR_SIDE*layer+r)+k;
      return mix(data[start+4*col],data[start+4*next],x-i);
    }
    const layer=l=>mix(row(l,j),row(l,j+1),t-j);
    return mix(layer(pair.x),layer(pair.y),pair.z)/255;
  }
  for(let k=0;k<3;k++){
    const anchor=sample(u,v,k);
    const read=([x,y,time])=>mix(sample(x+5*time,y,k),sample(x-11*time,y,k),belt);
    let cloud=mix(read(left),read(right),smooth(t));
    if(k) cloud=mix(cloud,sample(u-17*y,v,k),k===1?.15:.68);
    const centre=[.44,.31,.32][k], gain=[1.38,1.31,1.27][k];
    out[k]=clamp(centre+(mix(anchor,cloud,.86*pole)-centre)*gain);
  }
  return out;
}

export const yearGLSL = `
uniform vec4 yearTime;
uniform float yearBlend;
vec2 yearUV(vec3 n){
 return vec2(atan(n.y,n.x+1.e-8)*.159154943+.5,asin(clamp(n.z,-1.,1.))*.318309886+.5);
}
vec3 seasonSample(vec2 uv,float row){
 vec2 st=vec2(uv.x,(row+.5+clamp(uv.y,0.,1.)*${YEAR_ROWS-1}.)/${YEAR_SIDE}.);
 return mix(textureLod(weatherCube,vec3(st,yearTime.x),0.).rgb,
            textureLod(weatherCube,vec3(st,yearTime.y),0.).rgb,yearTime.z);
}
// Keep the seasonal texture as a source of structure. Move the
// structure in east/north axes before projecting onto either polar chart.
vec3 yearTrace(vec2 uv,vec2 flow,float dt,float belt,float pole,float z){
 float time=yearTime.w-dt/${spans}.;
 vec2 src=uv-dt*flow;
 float a=6.2831853*(src.x-10.*time);
 vec2 bend=vec2(.024*sin(15.*z+2.*a)+.009*cos(7.*a-18.849556*time),
                 .027*sin(3.*a+9.*z)+.012*sin(6.*a+31.41593*time))*pole;
 src+=bend;
 // Blend samples, never longitudes. Both sources close after one year.
 vec3 west=seasonSample(src+vec2(5.*time,0.),0.);
 vec3 east=seasonSample(src-vec2(11.*time,0.),0.);
 return mix(west,east,belt);
}
vec3 yearCloud(vec3 n,out vec2 speed){
 speed=vec2(0.);
 if(heightKm<=${ORBIT_HANDOFF_KM}.)return nearCover.xyz;
 vec2 uv=yearUV(n);
 vec2 st=vec2(uv.x,clamp(uv.y*${HEIGHT}.,.5,${HEIGHT-.5})/${2*HEIGHT}.);
 vec4 f=textureLod(localCover,st,0.);
 vec4 w=textureLod(localCover,st+vec2(0.,.5),0.);
 vec2 air=mix(f.rg,f.ba,yearBlend);
 vec2 wind=(mix(w.rg,w.ba,yearBlend)*255.-${WIND_ZERO}.)/${WIND_SCALE}.;
 speed=wind*${CELL_SPEED};
 vec2 flow=wind*${STEPS*TRACE_HOURS/24}./vec2(${WIDTH}.*max(.26,length(n.xy)),${HEIGHT}.);
 float belt=smoothstep(.15,.55,abs(n.z));
 float pole=1.-smoothstep(.85,1.,abs(n.z));
 float t=orbitMotion.x/${seconds}.;
 vec3 anchor=seasonSample(uv,0.);
 vec3 left=yearTrace(uv,flow,t,belt,pole,n.z);
 vec3 right=yearTrace(uv,flow,t-1.,belt,pole,n.z);
 vec3 cirrus=seasonSample(uv-vec2(17.*yearTime.w,0.),0.);
 vec3 cloud=mix(left,right,orbitMotion.z);
 cloud.yz=mix(cloud.yz,cirrus.yz,vec2(.15,.68));
 cloud=mix(anchor,cloud,.86*pole);
 cloud=clamp(vec3(.44,.31,.32)+(cloud-vec3(.44,.31,.32))*vec3(1.38,1.31,1.27),0.,1.);
 return clamp(cloud*vec3(.51,.72,1.)+air.x*vec3(.82,.32,0.)+
   (air.y-.5)*vec3(.32,.25,.22)-vec3(.08,.03,0.),0.,1.);
}
`;
