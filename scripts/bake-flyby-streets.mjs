// Fixed survey, no remote inputs. Run with Node from the checkout.
import {readFileSync, writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {seededRandom} from '../src/core/hash.js';
import {decodeDistrict} from '../bench/demo-flyby/district.js';
import {decodeCoast, BAY, SOUTH} from '../bench/demo-flyby/coast.js';
import {decodeRelief} from '../bench/demo-flyby/relief.js';
import {createRoadSampler, FIELD} from '../bench/demo-flyby/networks.js';
import {polygonHit} from '../bench/demo-flyby/footprint.js';
import {gradeRoads} from '../bench/demo-flyby/road-grade.js';
import {rootHeight} from '../bench/demo-flyby/cover.js';
const asset = (p) => new URL('../bench/demo-flyby/assets/' + p, import.meta.url);
const bytes = (p) => Uint8Array.from(readFileSync(asset(p))).buffer;
const read = (p) => Uint8Array.from(gunzipSync(bytes(p + '.gz'))).buffer;
const world = decodeCoast(read('collioure')),
  field = read('networks'),
  sample = createRoadSampler(field);
world.relief = decodeRelief(read('relief'));
gradeRoads(world, sample);
const height = (x, z) => rootHeight(world, x, z, 1.5);
const random = seededRandom(17013);
const cell = (x, z) => Math.floor(x / 32) * 1024 + Math.floor(z / 32);
const blocks = new Map(),
  settled = new Set();
function block(outline) {
  const xs = outline.map((p) => p[0]),
    zs = outline.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2,
    z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const b = {outline, x, z, w: Math.max(...xs) - x, d: Math.max(...zs) - z};
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) settled.add(cell(x + i * 32, z + j * 32));
  for (let i = x - b.w - 3; i < x + b.w + 35; i += 32)
    for (let j = z - b.d - 3; j < z + b.d + 35; j += 32) {
      const k = cell(i, j);
      if (!blocks.has(k)) blocks.set(k, []);
      blocks.get(k).push(b);
    }
}
const lots = new Int16Array(bytes('buildings.bin'));
decodeDistrict(read('district')).records.forEach(({coords, sizes}, i) => {
  block(
    Array.from({length: sizes[0]}, (_, j) => [
      lots[8 * i] / 4 + coords[2 * j] / 100,
      lots[8 * i + 1] / 4 + coords[2 * j + 1] / 100,
    ]),
  );
});
for (const {outline} of JSON.parse(readFileSync(asset('landmarks.json')))) block(outline);
const occupied = (x, z) => blocks.get(cell(x, z))?.some((b) => polygonHit(b, x, z));
const candidates = [],
  road = {},
  check = {};
// Project the decoded segment onto a verge. Stay off junctions, rails,
// dirt tracks, isolated roads, and the water. Prefer the wider streets.
const raw = new Uint8Array(field),
  step = BAY / FIELD.size;
const kinds = JSON.parse(readFileSync(asset('networks.json'))).kinds;
for (let i = 0; i < FIELD.size ** 2; i++) {
  const kind = kinds[raw[FIELD.size ** 2 * 4 + i * 2]];
  if (kind[2] || kind[0] < 1.5 || kind[1] < 0.75) continue;
  const cx = ((i % FIELD.size) + 0.5) * step - BAY / 2,
    cz = (Math.floor(i / FIELD.size) + 0.5) * step - BAY / 2 + SOUTH;
  if (!settled.has(cell(cx, cz))) continue;
  const x = cx + ((raw[4 * i] + raw[4 * i + 2]) / 2 - 128) * FIELD.step,
    z = cz + ((raw[4 * i + 1] + raw[4 * i + 3]) / 2 - 128) * FIELD.step;
  const dx = raw[4 * i + 2] - raw[4 * i],
    dz = raw[4 * i + 3] - raw[4 * i + 1],
    len = Math.hypot(dx, dz);
  if (len < 5 || !sample(x, z, road) || road.rail || road.distance > 0.45) continue;
  const side = dz < 0 || (dz === 0 && dx < 0) ? -1 : 1;
  candidates.push({
    x,
    z,
    nx: (side * dz) / len,
    nz: (-side * dx) / len,
    w: kind[0],
    priority: kind[0] + random() * 2,
  });
}
const lamps = [];
for (const {x, z, nx, nz, w} of candidates.sort((a, b) => b.priority - a.priority)) {
  const gap = w >= 3 ? 30 : 22;
  for (const side of [1, -1]) {
    const u = x + side * (w + 0.55) * nx,
      v = z + side * (w + 0.55) * nz;
    if (lamps.some(([a, b]) => (a - u) ** 2 + (b - v) ** 2 < gap ** 2)) break;
    if (!sample(u, v, check) || check.rail || check.distance < check.half + 0.28) continue;
    if (
      occupied(u, v) ||
      occupied(u + 0.7, v) ||
      occupied(u - 0.7, v) ||
      occupied(u, v - 0.7) ||
      occupied(u, v + 0.7)
    )
      continue;
    const h = height(u, v);
    if (h < 1 || Math.abs(height(x, z) - h) > 0.85 || world.heightAt(u, v) < 0.7) continue;
    lamps.push([u, v, Math.atan2(-side * nz, -side * nx), w >= 3 ? 7.2 : w >= 2 ? 5.8 : 4.6]);
    break;
  }
}
// Sample the zero crossing of the terrain, then test both the slope and
// the water-facing normal. Skip beaches, built shore and road cuttings.
const cliffs = [];
const rawHeight = world.referenceHeight;
function coast(x, z, dx, dz) {
  const a = rawHeight(x, z),
    b = rawHeight(x + dx, z + dz);
  if (a < 0 === b < 0) return;
  x += (dx * a) / (a - b);
  z += (dz * a) / (a - b);
  if (Math.hypot(x - 70, z - 490) < 325 || cliffs.some(([u, v]) => (u - x) ** 2 + (v - z) ** 2 < 9 ** 2))
    return;
  const ux = rawHeight(x + 10, z) - rawHeight(x - 10, z),
    uz = rawHeight(x, z + 10) - rawHeight(x, z - 10);
  const len = Math.hypot(ux, uz);
  if (len < 5) return;
  const nx = ux / len,
    nz = uz / len;
  const at = (d) => height(x + d * nx, z + d * nz);
  if (at(-8) > -0.45 || at(9) < 3.3 || at(18) < 7.5 || at(26) < 10) return;
  for (const d of [0, 6, 12, 18, 23]) {
    const u = x + d * nx,
      v = z + d * nz;
    if (occupied(u, v) || (sample(u, v, road) && road.distance < road.half + 5)) return;
  }
  let back = 18;
  for (const d of [23, 28, 33, 38, 43, 48]) {
    const u = x + d * nx,
      v = z + d * nz;
    if (occupied(u, v) || (sample(u, v, road) && road.distance < road.half + 8) || at(d) < at(back) + 1.55)
      break;
    back = d;
  }
  cliffs.push([x, z, Math.atan2(nz, nx), at(9), at(18), back, at(back)]);
}
for (let z = -1000; z < 3000; z += 6)
  for (let x = -2000; x < 3000; x += 6) {
    coast(x, z, 6, 0);
    coast(x, z, 0, 6);
  }
const round = (rows) => rows.map((r) => r.map((v) => +v.toFixed(3)));
writeFileSync(asset('streets.json'), JSON.stringify({lamps: round(lamps), cliffs: round(cliffs)}) + '\n');
console.log(lamps.length, 'lamp sites,', cliffs.length, 'coastal sites');
