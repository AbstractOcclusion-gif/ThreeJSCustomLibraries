import {planFrontage, quay} from './frontage-plan.js';
import {skinFor, bareColour, packSkin} from './wall-skins.js';
import {loadPacked} from './coast.js';
import {STYLE_BYTES, TYPES} from './true-colours.js';
import {createBlockMesh} from './survey-mesh.js';

// Primary and secondary use codes in scripts/bake-flyby-buildings.py.
const UNKNOWN = 0,
  HOME = 1,
  SHOP = 2,
  WORKS = 3,
  ANNEX = 4,
  FARM = 5,
  SPORT = 6,
  CHURCH = 7;
export const buildingOptions = [
  'footprints',
  'roofLevels',
  'storeys',
  'templates',
  'roofTypes',
  'frontageUse',
  'quayCounts',
  'buildingAge',
  'wallMaterials',
];
export const loadDistrict = async () =>
  decodeDistrict(
    ...(await Promise.all([
      loadPacked(new URL('./assets/district.gz', import.meta.url)),
      loadPacked(new URL('./assets/facts.bin', import.meta.url)),
    ])),
  );

// facts: four bytes per lot from scripts/bake-flyby-buildings.py.
export function decodeDistrict(buffer, facts) {
  const a = new Int16Array(buffer);
  if (a[0] !== 8 || a[1] !== 6548) throw Error('Invalid BD TOPO district');
  let i = 2;
  const records = [];
  for (let n = 0; n < a[1]; n++) {
    const use = a[i++],
      second = a[i++],
      height = a[i++] / 10,
      high = a[i++],
      floors = a[i++],
      area = a[i++];
    const rings = a[i++],
      count = a[i++];
    const sizes = a.subarray(i, i + rings);
    i += rings;
    const points = sizes.reduce((a, b) => a + b, 0);
    const coords = a.subarray(i, i + 2 * points);
    i += 2 * points;
    const triangles = a.subarray(i, i + count);
    i += count;
    if (!rings || !count || count % 3 || triangles.some((k) => k < 0 || k >= points))
      throw Error('Invalid roof indices');
    records.push({
      use,
      second,
      height,
      peak: high === -32768 ? null : high / 10,
      floors,
      area,
      sizes,
      coords,
      triangles,
    });
  }
  if (i !== a.length) throw Error('Truncated BD TOPO district');
  if (facts) {
    const f = new Uint8Array(facts);
    if (f.length !== 4 * records.length) throw Error('Mismatched building facts');
    records.forEach((r, n) => Object.assign(r, {age: f[4 * n], wall: f[4 * n + 1], homes: f[4 * n + 2], light: !!(f[4 * n + 3] & 1)}));
  }
  return {records, version: 0, ...Object.fromEntries(buildingOptions.map((id) => [id, true]))};
}

// The size rule is an explicit fallback for unclassified buildings.
export function templateFor({use, second, area, floors, height}) {
  if (use === WORKS || use === FARM || use === SPORT) return 'hall';
  if (use === CHURCH) return 'chapel';
  if (use === SHOP && second !== HOME) return area > 600 && floors < 3 ? 'retail' : 'shop';
  if (second === SHOP || use === SHOP) return 'mixed';
  if (use === ANNEX && second !== HOME) return 'annex';
  if (use === UNKNOWN) {
    if (area < 38 && height < 4.8) return 'annex';
    if (area > 700 && height < 10) return 'hall';
  }
  return floors >= 4 || height >= 12 || area > 310 ? 'apartments' : 'house';
}
// Age classes of the tax file: 1 to 1900, 2 to 1948, 3 to 1974, 4 to 1999, 5 since.
const HOMES_IN_BLOCK = 5;
export function typeFor({age, homes, light}, model) {
  if (light && (model === 'house' || model === 'annex' || model === 'apartments')) return 'shed';
  if (!age || !['house', 'apartments', 'mixed', 'shop'].includes(model)) return null;
  const flats = model === 'apartments' || homes >= HOMES_IN_BLOCK;
  if (age === 1) return flats ? 'townhouse' : 'fisher';
  if (age === 2) return 'townhouse';
  if (flats) return age === 3 ? 'block' : 'residence';
  return age > 3 && model === 'house' ? 'villa' : null;
}
// pitch and cap as below, bay: metres per opening, wall and wood: usual render
// and joinery colours, mixed into the lot's own. vivid: saturation of both on
// the lot's own colours, from the street photos of Collioure.
const typeProfiles = {
  fisher: {pitch: 0.3, cap: 2.2, bay: 2.9, vivid: [1.35, 1.9]},
  townhouse: {pitch: 0.34, cap: 2.4, bay: 2.9, vivid: [1.25, 1.7]},
  villa: {pitch: 0.27, cap: 1.8, bay: 4.4, wall: [236, 222, 198], wood: [226, 222, 212]},
  block: {pitch: 0.23, cap: 1.9, bay: 3.3, wall: [228, 221, 207], wood: [214, 210, 200]},
  residence: {pitch: 0.25, cap: 2, bay: 4.1, wall: [232, 206, 168], wood: [222, 216, 204]},
  shed: {pitch: 0.12, cap: 0.6, bay: 6},
};
const FLAT = {pitch: 0.02, cap: 0.15}; // a hint of fall, so it is not drawn as a practice pad
const CLAY = 1,
  USUAL = 0.6; // share of the usual colour of a type
const profiles = {
  house: {finish: 0, pitch: 0.36, cap: 2.4},
  apartments: {finish: 5, pitch: 0.23, cap: 1.9},
  mixed: {finish: 2, pitch: 0.33, cap: 2.2},
  shop: {finish: 2, pitch: 0.22, cap: 1.7},
  retail: {finish: 6, pitch: 0, cap: 0},
  hall: {finish: 7, pitch: 0.095, cap: 1.85},
  annex: {finish: 4, pitch: 0.19, cap: 0.84},
  chapel: {finish: 1, pitch: 0.53, cap: 3.4},
};

// Pushes a colour away from its own grey.
function saturate(paint, at, amount) {
  const grey = 0.3 * paint[at] + 0.59 * paint[at + 1] + 0.11 * paint[at + 2];
  for (let c = at; c < at + 3; c++) paint[c] = Math.min(255, Math.max(0, Math.round(grey + amount * (paint[c] - grey))));
}

function footprint(record, b) {
  const {sizes, coords, triangles} = record;
  const points = [],
    rings = [],
    edges = [];
  let w = 0,
    d = 0,
    lo = Infinity,
    hi = -Infinity;
  for (const count of sizes) {
    const ring = [];
    for (let j = 0; j < count; j++) {
      const x = coords[points.length * 2] / 100,
        z = coords[points.length * 2 + 1] / 100;
      const depth = x * b.sin + z * b.cos;
      w = Math.max(w, Math.abs(x));
      d = Math.max(d, Math.abs(z));
      lo = Math.min(lo, depth);
      hi = Math.max(hi, depth);
      const pt = [x + b.x, z + b.z];
      points.push(pt);
      ring.push(pt);
    }
    rings.push(ring);
  }
  const half = (hi - lo) / 2,
    centre = (hi + lo) / 2;
  const across = (x, z) => (x - b.x) * b.sin + (z - b.z) * b.cos - centre;
  const factor = (x, z) => Math.max(0, 1 - Math.abs(across(x, z)) / half);
  // The bake inserted collinear points where the ridge meets the walls.
  // Rejoin them for coherent window spacing and balcony placement.
  for (const ring of rings) {
    const corners = ring.filter(([x, z], i) => {
      const [a, c] = ring[(i + ring.length - 1) % ring.length],
        [u, v] = ring[(i + 1) % ring.length];
      return Math.abs((x - a) * (v - c) - (z - c) * (u - a)) > 0.009 * Math.hypot(u - a, v - c);
    });
    const outline = corners.length >= 3 ? corners : ring;
    for (let j = 0; j < outline.length; j++) {
      const a = outline[j],
        end = outline[(j + 1) % outline.length];
      const dx = end[0] - a[0],
        dz = end[1] - a[1],
        length = Math.hypot(dx, dz);
      const c = dx / length,
        s = -dz / length;
      const cross = s * b.cos - c * b.sin,
        along = c * b.cos + s * b.sin;
      const side = Math.abs(cross) > Math.abs(along) ? (cross > 0 ? 1 : 3) : along > 0 ? 0 : 2;
      edges.push({x: (a[0] + end[0]) * 0.5, z: (a[1] + end[1]) * 0.5, c, s, span: length * 0.5, side});
    }
  }
  const facades = edges
    .filter((e) => e.span > 1.45)
    .sort((a, b) => b.span - a.span)
    .slice(0, 5);
  return {rings, triangles, points, edges, facades, w, d, half, across, factor};
}

// Keep the original N07 transformation for each lot so every comparison
// is reversible. No change to landmark, bridge or practice pad ownership.
export function surveyVillage(
  options,
  lots,
  length,
  indices,
  colliders,
  paint,
  buildings,
  shared,
  fragmentShader,
  world,
) {
  const original = lots.slice(),
    colours = new Uint8Array(paint);
  if (options.records.length * STYLE_BYTES !== paint.length) throw Error('Mismatched BD TOPO survey');
  const entries = [];
  for (let i = 0; i < length / 8; i++) {
    const id = indices[i],
      b = colliders[i];
    if (b.site) continue;
    const record = options.records[id],
      model = templateFor(record);
    const hull = footprint(record, b);
    const foundation = Math.min(...hull.rings[0].map(([x, z]) => world.heightAt(x, z))) - 7;
    entries[i] = {id, record, b, model, hull, foundation, original: {...b}};
  }
  const batch = createBlockMesh(entries, shared, fragmentShader);
  let last = -1,
    previousGeometry;
  function apply() {
    if (last === options.version) return false;
    last = options.version;
    const geometry = [options.footprints, options.roofTypes, options.roofLevels].join('/');
    paint.set(colours);
    lots.set(original);
    entries.forEach((entry, i) => {
      const {record, b, model, hull, original: old, id} = entry;
      const j = id * STYLE_BYTES,
        at = i * 8;
      // The lots counted on photos keep their own openings and roof.
      const type = options.templates && options.buildingAge && !quay.has(id) ? typeFor(record, model) : null;
      entry.type = type && typeProfiles[type];
      const flat = type === 'block' && paint[j + 3] !== CLAY;
      const profile = flat ? FLAT : (entry.type ?? profiles[model]);
      const measured = options.roofLevels && (record.height > 0 || record.peak !== null);
      const base = old.top - original[at + 6];
      let peak = old.top + old.rise;
      if (measured) {
        const fallback = record.height ? base + record.height : peak;
        // Reject implausible roof datums on steep cuttings or outliers.
        peak =
          record.peak !== null && record.peak > base + 1.6 && Math.abs(record.peak - fallback) < 9
            ? record.peak
            : fallback;
      }
      let rise = options.roofTypes ? Math.min(profile.cap, hull.half * profile.pitch) : old.rise;
      if (measured || options.roofTypes) rise = Math.min(rise, Math.max(0, (peak - base) * 0.4));
      const top = peak - rise,
        height = Math.max(1.2, top - base);
      lots[at + 1] = top;
      lots[at + 6] = height;
      lots[at + 7] = rise;
      if (options.storeys && record.floors > 0) paint[j + 7] = record.floors;
      if (options.templates) {
        paint[j + 11] = type ? TYPES[type].finish : profiles[model].finish;
        if (model === 'hall' || model === 'retail') {
          if (model === 'retail' && !record.floors) paint[j + 7] = Math.max(1, Math.round(height / 4.3));
          paint.set([148, 155, 158, model === 'hall' ? 7 : 3, 200, 196, 180], j);
        } else if (entry.type) {
          const {wall, wood, vivid} = entry.type;
          if (vivid) {
            saturate(paint, j + 4, vivid[0]);
            saturate(paint, j + 8, vivid[1]);
          }
          for (let c = 0; c < 3 && wall; c++) {
            paint[j + 4 + c] += USUAL * (wall[c] - paint[j + 4 + c]);
            paint[j + 8 + c] += USUAL * (wood[c] - paint[j + 8 + c]);
          }
        } else if (model === 'annex') paint.set([182, 160, 132], j + 4);
        else if (model === 'apartments') paint.set([222, 204, 174], j + 4);
      }
      const lotSeed = b.x * 0.03138 + b.z * 0.1627;
      // Metal halls and the lots without facts keep their own finish.
      const skin =
        options.wallMaterials && record.age !== undefined && model !== 'hall' && model !== 'retail'
          ? skinFor(record, type, lotSeed - Math.floor(lotSeed))
          : null;
      entry.skin = packSkin(skin);
      const bare = bareColour(skin);
      if (bare) paint.set(bare, j + 4);
      planFrontage(entry, paint, j, options);
      Object.assign(b, old, {top, rise, bottom: base - rise - 6, hull: null, outline: null});
      if (options.footprints)
        Object.assign(b, {
          hull,
          outline: hull.rings[0],
          w: hull.w,
          d: hull.d,
          bottom: Math.min(b.bottom, entry.foundation),
        });
    });
    if (geometry !== previousGeometry) buildings.reindex();
    previousGeometry = geometry;
    batch.refresh(paint, lots, options.footprints);
    return true;
  }
  apply();
  return {...batch, apply, entries};
}
