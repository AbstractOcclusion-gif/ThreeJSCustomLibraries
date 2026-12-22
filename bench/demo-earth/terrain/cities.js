import {direction, eastAt, northAt} from '../navigation.js';
// Atlas order follows scripts/earth/global_fetch.py. All four sites use
// the same 5.1 km tangent square and a north-first 257 x 257 height grid.
const WIDTH = 5100,
  GRID = 257;
export const cities = [
  ['cape', 'Cape Town', -33.934, 18.384, 11],
  ['porto', 'Porto', 41.1403, -8.611, 12],
  ['sfo', 'San Francisco', 37.812, -122.478, 20],
  ['kyoto', 'Kyoto', 35.008, 135.771, 3],
].map(([key, title, lat, lon, hour], i) => {
  const up = direction(lat, lon);
  return {key, title, hour, up, east: eastAt(up), north: northAt(up), i};
});
export function nearby(up) {
  return cities.find((c) => c.up.dot(up) > 0.99998);
}
export function localRelief(bytes) {
  if (!bytes) return (_, base) => base;
  const dem = new Uint16Array(bytes);
  if (dem.length !== GRID * GRID * cities.length) throw Error('Incorrect international elevation atlas');
  return (n, base) => {
    const site = nearby(n);
    if (!site) return base;
    const x = (n.dot(site.east) * 6371000) / WIDTH,
      y = (-n.dot(site.north) * 6371000) / WIDTH;
    const edge = Math.max(Math.abs(x), Math.abs(y));
    if (edge >= 0.5) return base;
    const u = (x + 0.5) * (GRID - 1),
      v = (y + 0.5) * (GRID - 1),
      i = Math.floor(u),
      j = Math.floor(v);
    const k = site.i * GRID * GRID + i + GRID * j;
    const row = (a) => dem[a] + (dem[a + 1] - dem[a]) * (u - i);
    const height = (row(k) * (1 - v + j) + row(k + GRID) * (v - j)) / 8;
    const w = Math.min(1, (0.5 - edge) / 0.12);
    return base + (height - base) * w * w * (3 - 2 * w);
  };
}
export const citiesGLSL = `
// The city and Collioure surveys are disjoint, so they share a texture unit.
uniform vec3 cityUp,cityEast,cityNorth;
uniform vec2 cityOffset;
void citySurface(vec3 n,inout vec3 albedo,inout float ocean){
 if(dot(n,cityUp)<.999998 || heightKm>28.)return;
 vec2 p=vec2(dot(n-cityUp,cityEast),-dot(n-cityUp,cityNorth))*(6371000./${WIDTH}.);
 float weight=(1.-smoothstep(.38,.499,max(abs(p.x),abs(p.y))))*(1.-smoothstep(8.,28.,heightKm));
 if(weight>0.){
   vec3 survey=texture2D(bayPhoto,(p+.5+cityOffset)*.5,-.35).rgb;
   albedo=mix(albedo,survey,weight);
   ocean=mix(ocean,smoothstep(.15,.26,survey.b-survey.r),weight);
 }
}`;
