import border from '../maps/cerbere.json' with {type: 'json'};
import regions from '../maps/coverage.json' with {type: 'json'};
import {ll, source, GRID, SIDE, at, clamp} from './grid.js';

// Natural Earth is only a request hint. Keep mixed regional tiles on one
// continuous surface and select national photography by fine tile centre.
function contains(ring, y, x) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1],
      [c, d] = ring[i];
    if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) inside = !inside;
  }
  return inside;
}
export function region(y, x) {
  const u = (x - border.west) / border.step;
  if (u >= 0 && u < border.edge.length - 1 && y > 42.42 && y < 42.44) {
    const i = Math.floor(u);
    return y >= border.edge[i] + (u - i) * (border.edge[i + 1] - border.edge[i]) ? 'Fr' : 'Sp';
  }
  for (const [country, [west, south, east, north], rings] of regions) {
    if (x < west || x > east || y < south || y > north) continue;
    if (contains(rings[0], y, x) && !rings.slice(1).some((r) => contains(r, y, x))) return country;
  }
  return 'World';
}
const CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
// Natural Earth cuts across bays and islets by a few kilometres. A tile this close to a
// country may still have its photograph, and raster.js drops what turns out to be empty.
const NEAR = 0.04; // degrees of latitude
const memo = new Map();
// name: whose photographs to ask for. whole: the tile lies inside that country.
export function coverage(t) {
  if (memo.has(t.key)) return memo.get(t.key);
  const corners = CORNERS.map(([x, y]) => region(...ll(t.x + x, t.y + y, t.z)));
  let name = region(t.lat, t.lon);
  const whole = name !== 'World' && corners.every((n) => n === name);
  if (!whole && (t.z <= 14 || name === 'World')) {
    const wide = NEAR / Math.cos((t.lat * Math.PI) / 180),
      found = new Set([name, ...corners]);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      found.add(region(t.lat + NEAR * Math.sin(a), t.lon + wide * Math.cos(a)));
    }
    found.delete('World');
    // A large tile across the French and Spanish border keeps the source that has both sides.
    name = found.size === 1 ? [...found][0] : 'World';
  }
  const result = {name, whole};
  if (memo.size >= 512) memo.clear();
  memo.set(t.key, result);
  return result;
}
export const label = {
  dem: 'IGN',
  rgb: 'IGN',
  map: 'IGN',
  osm: 'OpenFreeMap',
  hydro: 'IGN',
  osmRivers: 'OpenFreeMap',
  pnoa: 'PNOA',
  eox: 'EOX',
  terrarium: 'Mapzen',
  inherit: 'Regional',
};
export function sources(t, k) {
  const {name, whole} = coverage(t);
  if (k === 'map') return name === 'Fr' ? ['map'] : [];
  if (t.z === 16) {
    // The national elevation stops at the shore. Beside it, refine the regional one.
    if (name === 'Fr') return [k === 'dem' && !whole && region(t.lat, t.lon) !== 'Fr' ? 'inherit' : k];
    if (name === 'Sp') return [k === 'dem' ? 'inherit' : 'pnoa'];
    return [];
  }
  if (k === 'dem') return name === 'Fr' ? ['dem', 'terrarium'] : ['terrarium'];
  return name === 'Fr' ? ['rgb', 'eox'] : name === 'Sp' ? ['pnoa', 'eox'] : ['eox'];
}
export function url(t, kind) {
  if (kind === 'hydro') return 'https://data.geopf.fr/tms/1.0.0/PLAN.IGN/' + t.key + '.pbf';
  if (kind === 'terrarium')
    return 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + t.key + '.png';
  if (kind === 'eox')
    return (
      'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/' +
      t.z +
      '/' +
      t.y +
      '/' +
      t.x +
      '.jpg'
    );
  if (kind === 'pnoa')
    return (
      'https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=' +
      t.z +
      '&TILEROW=' +
      t.y +
      '&TILECOL=' +
      t.x +
      '&FORMAT=image/jpeg'
    );
  return source(t, kind);
}
// Keep Terrarium bathymetry separate from the flight surface at sea level.
// Sample pixel centres on the same vertex grid used by the existing guard.
export function terrain(pixels) {
  if (pixels.length !== 256 * 256 * 4) throw Error('Terrain dimensions');
  const read = (x, y) => {
    const i = 4 * (x + y * 256);
    if (!pixels[i + 3]) throw Error('Missing elevation');
    const v = pixels[i] * 256 + pixels[i + 1] + pixels[i + 2] / 256 - 32768;
    if (v < -12000 || v > 9000) throw Error('Terrain range');
    return v;
  };
  const soundings = new Float32Array(SIDE * SIDE);
  const dem = field((x, y) => {
    const i = clamp(x * 2 - 1, 0, 255),
      j = clamp(y * 2 - 1, 0, 255);
    const a = clamp(x * 2, 0, 255),
      b = clamp(y * 2, 0, 255);
    const nw = read(i, j),
      ne = read(a, j),
      sw = read(i, b),
      se = read(a, b);
    const surface = (Math.max(0, nw) + Math.max(0, ne) + Math.max(0, sw) + Math.max(0, se)) / 4;
    if (!surface) soundings[y * SIDE + x] = -(nw + ne + sw + se) / 4;
    return surface;
  });
  if (soundings.some((d) => d > 0)) dem.soundings = soundings;
  return dem;
}
function field(sample) {
  const h = new Float32Array(SIDE * SIDE);
  let min = Infinity,
    max = -Infinity;
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const v = sample(x, y);
      if (!Number.isFinite(v)) throw Error('Incomplete parent');
      min = Math.min(v, min);
      max = Math.max(v, max);
      h[x + y * SIDE] = v;
    }
  return {h, valid: new Uint8Array(h.length).fill(1), min, max, missing: 0};
}
export function inherit(t, dem) {
  const child = (data) => field((x, y) => at(data, ((t.x % 4) + x / GRID) / 4, ((t.y % 4) + y / GRID) / 4));
  const result = child(dem);
  if (dem.soundings && result.min <= 0) result.soundings = child({valid: dem.valid, h: dem.soundings}).h;
  return result;
}
