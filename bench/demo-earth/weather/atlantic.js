import {direction, eastAt, northAt, RADIUS} from '../navigation.js';

// A regional experiment on the June archive. One RGBA array slice per
// quarter hour. Orthographic chart in km, texel centres on the nodes.
const N = 193, HALF = 96, AREA = N * N, KM = 20;
const STEP = 900, START = 8, END = 16, PER_HOUR = 3600 / STEP;
export const FRAMES = (END - START) * PER_HOUR + 1;
const up = direction(55, -26), east = eastAt(up), north = northAt(up);
const scale = RADIUS / KM, edge = 76;
const clamp = t => Math.max(0, Math.min(1, t));
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, f) => a + (b - a) * f;
const times = [6, 9, 12, 18];

export function atlanticTime(out, first, hour, enabled) {
  const weight = enabled ? smooth(clamp(Math.min(hour - START, END - hour))) : 0;
  if (!weight) return out.set(0, 0, 0);
  const t = (hour - START) * PER_HOUR, frame = Math.floor(t);
  return out.set(first + frame, t - frame, weight);
}

export function atlanticCover(data, time, p, k, base) {
  if (!time.z || p.dot(up) <= 0) return base;
  const x = scale * p.dot(east), y = scale * p.dot(north);
  const weight = time.z * smooth(clamp((HALF - Math.hypot(x, y)) / (HALF - edge)));
  if (!weight) return base;
  const a = Math.floor(x), b = Math.floor(y);
  const at = ((time.x * N + HALF + b) * N + HALF + a) * 4 + k;
  const row = i => mix(data[i], data[i + 4], x - a);
  const sample = i => mix(row(i), row(i + N * 4), y - b);
  return mix(base, mix(sample(at), sample(at + AREA * 4), time.y) / 255, weight);
}

const vec = v => 'vec3(' + v.toArray().map(x => x.toFixed(9)).join(',') + ')';
export const atlanticGLSL = `
uniform vec3 atlanticTime;
float atlanticWeight(vec3 n,out vec2 uv){
 uv=vec2(0.);
 if(atlanticTime.z<=0.||dot(n,${vec(up)})<=0.)return 0.;
 vec2 xy=vec2(dot(n,${vec(east)}),dot(n,${vec(north)}))*${scale};
 uv=(xy+${HALF + .5})/${N}.;
 return atlanticTime.z*(1.-smoothstep(${edge}.,${HALF}.,length(xy)));
}
vec3 atlanticField(vec2 uv){
 return mix(textureLod(weatherCube,vec3(uv,atlanticTime.x),0.).rgb,
            textureLod(weatherCube,vec3(uv,atlanticTime.x+1.),0.).rgb,atlanticTime.y);
}
`;

// Store east/north displacements in local grid cells per step. Direction
// changes across the low come from the winds, without added rotation.
function observations(data, lookup, deck) {
  const group = deck === 2 ? 2 : 1, channel = deck === 1 ? 2 : 0;
  const factor = STEP / (KM * 1000 * (deck === 2 ? 1.35 : 2));
  const fields = times.map(() => new Float32Array(AREA * (deck === 0 ? 4 : 3)));
  const p = up.clone();
  for (let i = 0; i < AREA; i++) {
    const x = (i % N - HALF) / scale, y = (Math.floor(i / N) - HALF) / scale;
    p.copy(up).multiplyScalar(Math.sqrt(1 - x*x - y*y)).addScaledVector(east,x).addScaledVector(north,y);
    const e = eastAt(p), n = northAt(p);
    for (let j = 0; j < times.length; j++) {
      const field = fields[j], slot = j + 1;
      const u = (lookup(data,p,slot,group,channel) - 128) * factor;
      const v = (lookup(data,p,slot,group,channel+1) - 128) * factor;
      field[i] = u * e.dot(east) + v * n.dot(east);
      field[i+AREA] = u * e.dot(north) + v * n.dot(north);
      field[i+2*AREA] = lookup(data,p,slot,0,deck) / 255;
      if (deck === 0) field[i+3*AREA] = (lookup(data,p,slot,0,3)/75)**2;
    }
  }
  return fields;
}

// Cubic reconstruction keeps narrow openings alive. Limit overshoot to
// the range of the surrounding cells so transport cannot create peaks.
function cubic(a,b,c,d,t) {
  const r = b + .5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
  return Math.max(Math.min(b,c), Math.min(Math.max(b,c),r));
}
function row(f,i,x) {
  return cubic(f[i-1],f[i],f[i+1],f[i+2],x);
}
function transport(f,x,y) {
  const a = Math.floor(x), b = Math.floor(y), i = b*N+a, t = x-a;
  return cubic(row(f,i-N,t),row(f,i,t),row(f,i+N,t),row(f,i+2*N,t),y-b);
}
function linear(f,x,y,k) {
  const a = Math.floor(x), b = Math.floor(y), i = b*N+a+k;
  return mix(mix(f[i],f[i+1],x-a),mix(f[i+N],f[i+N+1],x-a),y-b);
}

// Seed unresolved structure once, then carry it with the deck. Never
// change a random seed on a time boundary or a camera cut.
function seed(patterns,i,deck) {
  // Reuse the ranked growth and rim channels, offset per deck.
  const at = 4*((i+deck*12367)%AREA);
  return (.27*patterns[at+2]+.12*patterns[at+1])/255 - .195;
}
export function bakeAtlantic(output,data,lookup,patterns,coverForRain) {
  const wind = new Float32Array(2*AREA);
  let prev = new Float32Array(AREA), next = new Float32Array(AREA);
  for (let deck = 0; deck < 3; deck++) {
    const fields = observations(data,lookup,deck);
    for (let frame = 0; frame < FRAMES; frame++) {
      const h = START + frame / PER_HOUR, j = h <= 9 ? 0 : h <= 12 ? 1 : 2;
      const a = fields[j], b = fields[j+1], hours = times[j+1] - times[j];
      const t = (h - times[j]) / hours, mid = t - .5 / (PER_HOUR * hours);
      for (let i = 0; i < wind.length; i++) wind[i] = mix(a[i],b[i],mid);
      for (let i = 0; i < AREA; i++) {
        const x = i % N, y = Math.floor(i/N);
        const target = mix(a[i+2*AREA],b[i+2*AREA],t);
        let value;
        if (!frame || Math.min(x,y,N-1-x,N-1-y) < 7) {
          value = target + seed(patterns,i,deck) * 4*target*(1-target);
        } else {
          const mx = x - .5*wind[i], my = y - .5*wind[i+AREA];
          const carried = transport(prev,x-linear(wind,mx,my,0),y-linear(wind,mx,my,AREA));
          // A phenomenological source term, not new observations. Relax
          // toward the archive over ~3 h. Convergence favours thickening.
          const div = .5*(wind[i+1]-wind[i-1]+wind[i+AREA+N]-wind[i+AREA-N]);
          value = mix(carried,target,.08) - .45*div*carried*(1-carried);
        }
        if (deck === 0) value = Math.max(value,coverForRain(mix(a[i+3*AREA],b[i+3*AREA],t)));
        next[i] = clamp(value);
        output[4*(frame*AREA+i)+deck] = Math.round(next[i]*255);
      }
      [prev,next] = [next,prev];
    }
  }
}

export const SITE_LAT = 49.75, SITE_LON = -18.25;
export const SITE = direction(SITE_LAT,SITE_LON);
export const SITE_GLSL = vec(SITE);
// Exact integral at the two fixed maritime viewpoints. The archive is
// piecewise linear in time, so each partial interval is a trapezoid.
export function siteDrift(windOf,hour,deck) {
  const read = slot => windOf(SITE,slot,deck === 2 ? 2 : 1,deck === 1 ? 2 : 0,deck === 2 ? 1.35 : 2);
  const result = [0,0];
  function add(slot,duration,interval) {
    const a = read(slot), b = read(slot + Math.sign(interval));
    for (let k=0;k<2;k++) result[k] += duration*3600*mix(a[k],b[k],.5*duration/interval);
  }
  if (hour < 9) add(2,hour-9,-3);
  else {
    add(2,Math.min(hour,12)-9,3);
    if (hour > 12) add(3,hour-12,6);
  }
  return result;
}
