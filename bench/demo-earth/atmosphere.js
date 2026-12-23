import {DataTexture, DataUtils, HalfFloatType, LinearFilter, UnsignedByteType} from 'three';
import {RADIUS} from './navigation.js';
// Distances in kilometres. Lookup transmittance along the light path so the view
// integral does not have a second march inside it. Concentrate rows near sea level.
const HEIGHT = 96,
  WIDTH = 256,
  ROWS = 96,
  STEPS = 48;
const ray = [0.0058, 0.0135, 0.0331],
  mie = 0.0044,
  RAY_SCALE = 8, // km over which each thins out by e
  MIE_SCALE = 1.2;
// Ozone only absorbs, mostly orange and green: the blue of the hour after sunset. It acts
// on the sunlight. Along a view through the limb it would leave three wavelengths mauve.
const ozone = [0.00065, 0.001881, 0.000085],
  OZONE_KM = 25,
  OZONE_HALF = 15;
const layer = (h) => Math.max(0, 1 - Math.abs(h - OZONE_KM) / OZONE_HALF);
const rowKm = (j, rows) => HEIGHT * (j / (rows - 1)) ** 2,
  columnMu = (i, columns) => (1.25 * i) / (columns - 1) - 0.25;

// Share of sunlight that arrives, red, green and blue, for a row and column of any grid.
function sunlit(h, mu, full) {
  const r = RADIUS + h,
    b = r * mu,
    step = (Math.sqrt(b * b + (HEIGHT - h) * (2 * RADIUS + HEIGHT + h)) - b) / STEPS;
  let air = 0,
    dust = 0,
    blue = 0;
  for (let k = 0; k < STEPS; k++) {
    const t = (k + 0.5) * step,
      z = Math.sqrt(r * r + t * (2 * b + t)) - RADIUS;
    if (z < 0) return [0, 0, 0];
    air += Math.exp(-z / RAY_SCALE) * step;
    dust += Math.exp(-z / MIE_SCALE) * step;
    if (full) blue += layer(z) * step;
  }
  return ray.map((beta, c) => Math.exp(-air * beta - dust * mie - blue * ozone[c]));
}

// The same by linear steps between the cells of a finished table.
function lookup(values, h, mu, c) {
  const x = Math.max(0, Math.min(WIDTH - 1.001, ((mu + 0.25) / 1.25) * (WIDTH - 1))),
    y = Math.max(0, Math.min(ROWS - 1.001, Math.sqrt(Math.max(0, h) / HEIGHT) * (ROWS - 1))),
    i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    p = 4 * (j * WIDTH + i) + c,
    down = 4 * WIDTH;
  return (
    (values[p] * (1 - u) + values[p + 4] * u) * (1 - v) + (values[p + down] * (1 - u) + values[p + down + 4] * u) * v
  );
}

// Light that was scattered more than once, after Hillaire (2020): the mean radiance of the
// air around a point, taken as even in all directions. A small grid is enough, it is smooth.
const MANY = {columns: 32, rows: 24, tilts: 8, turns: 8, steps: 14, ground: 0.3};
function scatteredAgain(values, h, mu) {
  const {tilts, turns, steps, ground} = MANY,
    r = Math.max(RADIUS + h, RADIUS + 0.01),
    sun = [Math.sqrt(Math.max(0, 1 - mu * mu)), mu],
    even = 1 / (4 * Math.PI),
    light = [0, 0, 0],
    kept = [0, 0, 0];
  for (let i = 0; i < tilts; i++)
    for (let j = 0; j < turns; j++) {
      const up = 1 - (2 * (i + 0.5)) / tilts,
        flat = Math.sqrt(1 - up * up),
        side = flat * Math.cos((Math.PI * (j + 0.5)) / turns), // the other half mirrors it
        b = r * up,
        floor = b * b - (r * r - RADIUS * RADIUS),
        hits = up < 0 && floor > 0,
        end = hits ? -b - Math.sqrt(floor) : -b + Math.sqrt(b * b + (RADIUS + HEIGHT) ** 2 - r * r),
        through = [1, 1, 1];
      for (let k = 0; k < steps; k++) {
        const near = (k / steps) ** 2 * end,
          far = ((k + 1) / steps) ** 2 * end,
          t = 0.5 * (near + far),
          z = Math.sqrt(r * r + t * (2 * b + t)),
          km = Math.max(0, z - RADIUS),
          high = (r * mu + t * (side * sun[0] + up * sun[1])) / z,
          thin = Math.exp(-km / RAY_SCALE),
          dust = mie * Math.exp(-km / MIE_SCALE),
          o = layer(km);
        for (let c = 0; c < 3; c++) {
          const scatter = ray[c] * thin + dust,
            loss = scatter + ozone[c] * o,
            pass = Math.exp(-loss * (far - near)),
            gain = (through[c] * (1 - pass) * scatter) / Math.max(loss, 1e-9);
          light[c] += gain * lookup(values, km, high, c) * even;
          kept[c] += gain;
          through[c] *= pass;
        }
      }
      if (hits) {
        const level = Math.max(0, (r * mu + end * (side * sun[0] + up * sun[1])) / RADIUS);
        for (let c = 0; c < 3; c++) light[c] += (through[c] * lookup(values, 0, level, c) * level * ground) / Math.PI;
      }
    }
  const n = tilts * turns;
  return light[1] / n / (1 - kept[1] / n);
}
// One channel is free, so green is stored. The others keep about these shares of it: a
// little more blue above the haze, a little more red in the last minutes of a day.
const MANY_TINT = [0.85, 1, 1.3];

// full: 16 bits a channel, ozone, and light scattered many times in alpha. Otherwise the
// 8-bit table of earlier versions, to compare.
export function transmittance(full = false) {
  const values = new Float32Array(WIDTH * ROWS * 4).fill(1);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < WIDTH; i++) values.set(sunlit(rowKm(j, ROWS), columnMu(i, WIDTH), full), (j * WIDTH + i) * 4);
  if (full) {
    const {columns, rows} = MANY,
      many = Float32Array.from({length: columns * rows}, (_, k) =>
        scatteredAgain(values, rowKm(Math.floor(k / columns), rows), columnMu(k % columns, columns)),
      );
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < WIDTH; i++) {
        const x = (i / (WIDTH - 1)) * (columns - 1),
          y = (j / (ROWS - 1)) * (rows - 1),
          a = Math.min(columns - 2, Math.floor(x)),
          b = Math.min(rows - 2, Math.floor(y)),
          u = x - a,
          row = (k) => many[k * columns + a] * (1 - u) + many[k * columns + a + 1] * u;
        values[4 * (j * WIDTH + i) + 3] = row(b) * (1 - y + b) + row(b + 1) * (y - b);
      }
  }
  const data = full ? Uint16Array.from(values, DataUtils.toHalfFloat) : Uint8Array.from(values, (v) => Math.round(255 * v));
  const map = new DataTexture(data, WIDTH, ROWS);
  map.type = full ? HalfFloatType : UnsignedByteType;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
// Exposure of the full model, balanced by eye: three wavelengths alone turn long views mauve.
const SUNLIGHT = [4.55, 5.75, 6.75],
  LIMB_CUT = 0.35, // of the painted limb
  VEIL_CUT = 0.55; // of the blue painted over distant ground
export const scattering = `
const float atmosphereTop=${HEIGHT}.;
const vec3 betaR=vec3(${ray.join(',')});
const float betaM=${mie};
// 0: light scattered once, with colours set by eye. 1: ozone and light scattered many times.
uniform float airModel;
vec4 airLookup(float h,float mu){
  vec2 q=vec2((mu+.25)/1.25,sqrt(clamp(h/atmosphereTop,0.,1.)));
  return texture2D(optics,(q*vec2(${WIDTH - 1}.,${ROWS - 1}.)+.5)/vec2(${WIDTH}.,${ROWS}.));
}
vec3 toSun(float h,float mu){return airLookup(h,mu).rgb;}
float sunInAir(vec3 point,float z);
vec3 scatter(vec3 origin,vec3 ray,float start,float end,bool ground,vec3 surface){
  float cosine=dot(ray,sun);
  float phaseR=.0596831*(1.+cosine*cosine);
  float phaseM=.031195/max(.009,pow(1.6084-1.56*cosine,1.5));
  vec3 light=vec3(0.),through=vec3(1.);
  float prev=start;
  for(int j=0;j<12;j++){
    if(j>=samples)break;
    float u=float(j+1)/float(samples);
    float t=mix(start,end,ground?u*(2.-u):u);
    float ds=t-prev;
    vec3 p=origin+ray*((prev+t)*.5);
    float r=length(p), h=max(0.,r-radius);
    vec4 lit=airLookup(h,dot(p,sun)/r);
    vec3 incident=lit.rgb*sunInAir(p,h);
    vec3 a=betaR*exp(-h/8.);
    float m=betaM*exp(-h/1.2);
    vec3 extinction=a+vec3(m);
    vec3 trans=exp(-extinction*ds);
    vec3 energy=(a*phaseR+m*phaseM)*incident+(a+vec3(m))*vec3(${MANY_TINT.join(',')})*(lit.a*airModel);
    light+=through*(1.-trans)*energy/max(extinction,vec3(1e-9));
    through*=trans;
    prev=t;
  }
  // Blue aerial perspective and the narrow cyan limb, weighted by optical path.
  float daylight=smoothstep(-.16,.22,dot(normalize(origin+ray*end),sun));
  vec3 c=through*surface+light*mix(vec3(4.45,5.75,7.25),vec3(${SUNLIGHT.join(',')}),airModel);
  float veil=daylight*(1.-through.b);
  c=mix(c,c*vec3(.66,.97,1.27)+vec3(.012,.065,.141)*veil,.74*veil*(1.-${VEIL_CUT}*airModel));
  float bLimb=exp(-abs(length(origin-ray*dot(origin,ray))-radius-9.)*.085)*smoothstep(36.,240.,heightKm);
  if(!ground && bLimb>0.)c+=vec3(.024,.185,.44)*daylight*bLimb*(1.-${LIMB_CUT}*airModel);
  return c;
}`;

// The share of sunlight left at a height in km, read back from the table for the lights
// that are the same all over the screen. mu: sine of the sun's elevation there.
export function sunThrough(out, map, km, mu) {
  const {data, width, height} = map.image,
    x = Math.max(0, Math.min(width - 1, ((mu + 0.25) / 1.25) * (width - 1))),
    y = Math.max(0, Math.min(height - 1, Math.sqrt(Math.max(0, km) / HEIGHT) * (height - 1))),
    i = Math.min(width - 2, Math.floor(x)),
    j = Math.min(height - 2, Math.floor(y)),
    u = x - i,
    v = y - j,
    value = map.type === HalfFloatType ? DataUtils.fromHalfFloat : (x) => x / 255;
  const at = (a, b, c) => value(data[4 * ((j + b) * width + i + a) + c]);
  const channel = (c) => (at(0, 0, c) * (1 - u) + at(1, 0, c) * u) * (1 - v) + (at(0, 1, c) * (1 - u) + at(1, 1, c) * u) * v;
  return out.set(channel(0), channel(1), channel(2));
}

// A table is made when it is first chosen and only one is bound, so that switching needs no new sampler.
export function createAir(u) {
  const tables = [null, null],
    tweaks = {full: true};
  Object.assign(u, {airModel: {value: 0}, optics: {value: null}});
  const air = {
    tweaks,
    update() {
      const k = tweaks.full ? 1 : 0;
      u.airModel.value = k;
      u.optics.value = tables[k] ??= transmittance(tweaks.full);
    },
    dispose() {
      for (const table of tables) table?.dispose();
    },
  };
  air.update();
  return air;
}
