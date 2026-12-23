import {DataTexture, LinearFilter} from 'three';
import {RADIUS} from './navigation.js';
// Distances in kilometres. Lookup transmittance along the light path so the view
// integral does not have a second march inside it. Concentrate rows near sea level.
const HEIGHT = 96,
  WIDTH = 256,
  ROWS = 96,
  STEPS = 48;
const ray = [0.0058, 0.0135, 0.0331],
  mie = 0.0044;
export function transmittance() {
  const data = new Uint8Array(WIDTH * ROWS * 4);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < WIDTH; i++) {
      const h = HEIGHT * (j / (ROWS - 1)) ** 2,
        r = RADIUS + h,
        mu = (1.25 * i) / (WIDTH - 1) - 0.25;
      const b = r * mu,
        step = (Math.sqrt(b * b + (HEIGHT - h) * (2 * RADIUS + HEIGHT + h)) - b) / STEPS;
      let air = 0,
        dust = 0;
      for (let k = 0; k < STEPS; k++) {
        const t = (k + 0.5) * step,
          z = Math.sqrt(r * r + t * (2 * b + t)) - RADIUS;
        if (z < 0) {
          air = 1e6;
          break;
        }
        air += Math.exp(-z / 8) * step;
        dust += Math.exp(-z / 1.2) * step;
      }
      const p = (j * WIDTH + i) * 4;
      for (let c = 0; c < 3; c++) data[p + c] = Math.round(255 * Math.exp(-air * ray[c] - dust * mie));
      data[p + 3] = 255;
    }
  const map = new DataTexture(data, WIDTH, ROWS);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
export const scattering = `
const float atmosphereTop=${HEIGHT}.;
const vec3 betaR=vec3(${ray.join(',')});
const float betaM=${mie};
vec3 toSun(float h,float mu){
  vec2 q=vec2((mu+.25)/1.25,sqrt(clamp(h/atmosphereTop,0.,1.)));
  return texture2D(optics,(q*vec2(${WIDTH - 1}.,${ROWS - 1}.)+.5)/vec2(${WIDTH}.,${ROWS}.)).rgb;
}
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
    vec3 incident=toSun(h,dot(p,sun)/r);
    incident*=sunInAir(p,h);
    vec3 a=betaR*exp(-h/8.);
    float m=betaM*exp(-h/1.2);
    vec3 extinction=a+vec3(m);
    vec3 trans=exp(-extinction*ds);
    vec3 energy=(a*phaseR+m*phaseM)/max(extinction,vec3(1e-9));
    light+=through*(1.-trans)*energy*incident;
    through*=trans;
    prev=t;
  }
  // Blue aerial perspective and the narrow cyan limb, weighted by optical path.
  float daylight=smoothstep(-.16,.22,dot(normalize(origin+ray*end),sun));
  vec3 c=through*surface+light*vec3(4.45,5.75,7.25);
  float veil=daylight*(1.-through.b);
  c=mix(c,c*vec3(.66,.97,1.27)+vec3(.012,.065,.141)*veil,.74*veil);
  float bLimb=exp(-abs(length(origin-ray*dot(origin,ray))-radius-9.)*.085)*smoothstep(36.,240.,heightKm);
  if(!ground && bLimb>0.)c+=vec3(.024,.185,.44)*daylight*bLimb;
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
    v = y - j;
  const at = (a, b, c) => data[4 * ((j + b) * width + i + a) + c] / 255;
  const channel = (c) => (at(0, 0, c) * (1 - u) + at(1, 0, c) * u) * (1 - v) + (at(0, 1, c) * (1 - u) + at(1, 1, c) * u) * v;
  return out.set(channel(0), channel(1), channel(2));
}
