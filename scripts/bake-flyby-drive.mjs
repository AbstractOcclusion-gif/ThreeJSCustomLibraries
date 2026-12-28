// D02. Follow the selected corridor through the baked BD TOPO field. A field
// lookup alone cannot tell which way to continue at a fork or a crossing.
import {readFileSync, writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeCoast} from '../bench/demo-flyby/coast.js';
import {decodeRelief} from '../bench/demo-flyby/relief.js';
import {createRoadSampler} from '../bench/demo-flyby/networks.js';
import {gradeRoads} from '../bench/demo-flyby/road-grade.js';
import {rootHeight} from '../bench/demo-flyby/cover.js';
import {coastRoad, sideRoad, approachHeight} from '../bench/demo-flyby/drive-road.js';
import {bridgeProfile} from '../bench/demo-flyby/bridges.js';
import network from '../bench/demo-flyby/assets/networks.json' with {type: 'json'};

const asset = (name) => new URL('../bench/demo-flyby/assets/' + name, import.meta.url);
const read = (name) => Uint8Array.from(gunzipSync(readFileSync(asset(name + '.gz')))).buffer;
const world = decodeCoast(read('collioure'));
const sample = createRoadSampler(read('networks'));
gradeRoads(world, sample);
const span = network.bridges.find((b) => b.kind === 'road' && b.points[0][0] === 145.6 && b.points[0][1] === 791.9);
if (!span || span.width !== 5.5) throw Error('Review harbour crossing after network update');
const deck = bridgeProfile(span.points, world).reverse();
world.relief = decodeRelief(read('relief'));
world.heightAt = approachHeight(world.heightAt);
const height = (x, z) => rootHeight(world, x, z, 1.5);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a, b, t) => a + (b - a) * t;
const geo = (a, b, t) => a.map((v, k) => mix(v, b[k], t));
function stations(line, step) {
  const out = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      d = dist(a, b);
    for (; left < d; left += step) out.push(geo(a, b, left / d));
    left -= d;
  }
  if (dist(out.at(-1), line.at(-1)) < step * 0.48) out.pop();
  out.push(line.at(-1));
  return out;
}
function average(line, i, r) {
  const first = Math.max(0, i - r),
    last = Math.min(line.length - 1, i + r);
  const sum = line[i].map(() => 0);
  let total = 0;
  for (let j = first; j <= last; j++) {
    const w = 1 + r - Math.abs(j - i);
    total += w;
    line[j].forEach((v, k) => (sum[k] += w * v));
  }
  return sum.map((v) => v / total);
}
function fit(line, width, spacing, radius) {
  const snapped = stations(line, 0.5).map(([x, z]) => {
    const p = {};
    if (!sample(x, z, p) || p.rail || p.level < 0.75 || p.half !== width / 2 || p.distance > p.half)
      throw Error('Unconfirmed road at ' + [x, z]);
    return [p.x, p.z];
  });
  const clean = snapped.map((p, i) => average(snapped, i, Math.min(i, snapped.length - 1 - i, radius)));
  const points = stations(clean, spacing).map(([x, z]) => [x, z, height(x, z)]);
  return points.map(([x, z], i) => [x, z, average(points, i, Math.min(i, points.length - i - 1, 4))[2]]);
}
const main = fit(coastRoad, 5.5, 1.65, 7);
// Exact deck stations, with a thin resurfacing course. Ease the approach into
// the existing low span instead of dragging a road down to the valley floor.
const east = deck[0],
  west = deck.at(-1);
const cap = (p) => [p.x, p.z, p.y + 0.087];
const landing = fit(
  [
    [141, 791.9],
    [128, 791.7],
    [110, 791.4],
  ],
  5.5,
  1.65,
  4,
);
const approach = (a, b) => stations([a, b], 1.6).slice(1, -1);
main.push(...approach(main.at(-1), cap(east)));
const entry = main.length;
for (let i = 1; i < deck.length; i++) {
  for (let j = 0; j < 5; j++) main.push(geo(cap(deck[i - 1]), cap(deck[i]), j / 5));
}
main.push(cap(west));
const exit = main.length - 1;
main.push(...approach(main.at(-1), landing[0]), ...landing);
const join = main.reduce(
  (best, p, i) => (dist(p, [388.8, 708.7]) < dist(main[best], [388.8, 708.7]) ? i : best),
  0,
);
const arm = fit([[395, 746], ...sideRoad.slice(0, 4)], 3, 1.4, 4);
// The old centreline cuts close to surveyed corners 851, 845, 841 and
// 838. Fit a narrower street within those facades. Offsets and widths here
// are design values in metres, not additional survey observations.
const offsets = [
  [346, 0, 2.75],
  [353, 0.48, 2.47],
  [362, 1.22, 2.02],
  [368, 1.3, 1.96],
  [376, 1.18, 2.08],
  [384, 1.53, 2.03],
  [392, 1.82, 2.03],
  [395, 1.85, 2.05],
  [401, 1.12, 2.19],
  [408, 0.42, 2.48],
  [418, 0, 2.75],
];
if (dist(main[367], [229.68, 746.28]) > 0.2 || dist(main[394], [209.39, 783.23]) > 0.2)
  throw Error('Review street fit against footprints');
const raw = main.map((v) => v.slice());
for (let i = 0; i < main.length; i++) {
  const p = main[i];
  p[2] += 0.085 * (i < entry ? Math.min(1, (entry - i) / 7) : i > exit ? Math.min(1, (i - exit) / 5) : 0);
  let half = 2.75;
  if (i >= offsets[0][0] && i < offsets.at(-1)[0]) {
    const j = offsets.findIndex((o) => o[0] > i);
    const [a, d, w] = offsets[j - 1],
      [b, e, h] = offsets[j];
    const t = (i - a) / (b - a);
    const [x, z] = raw[i - 1],
      [u, v] = raw[i + 1],
      length = Math.hypot(u - x, v - z);
    const shift = mix(d, e, t);
    p[0] += ((v - z) * shift) / length;
    p[1] -= ((u - x) * shift) / length;
    half = mix(w, h, t);
  }
  p.push(half);
}
// Smooth the narrow descent across the sharp hand-off in the height field.
// The mouth meets the main road on five shared edge vertices.
arm.splice(-1);
const branchTop = arm[0][2] + 0.07;
for (let i = 0; i < arm.length; i++) {
  const p = arm[i],
    t = i / (arm.length + 1);
  p[2] = mix(branchTop, main[join][2] - 0.04, t * t * (3 - 2 * t));
  p.push(1.5);
}
const round = (path) => path.map((p) => p.map((x) => Math.round(x * 1000) / 1000));
const pack = {main: round(main), arm: round(arm), entry, exit, join, width: span.width, branchWidth: 3};
writeFileSync(asset('drive-profile.json'), JSON.stringify(pack) + '\n');
console.log({entry, exit, join, deck, main: main.length, arm: arm.length});
