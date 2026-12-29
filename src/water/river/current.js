// The current and the foam of a river, computed once. The river is laid out straight: rows of a metre downstream,
// columns of half a metre across. Shallow water runs over the bed and around its rocks until it settles, then drifting
// particles carry the foam of the fast places downstream. The result is one small texture.
import {DataArrayTexture} from 'three';
import {configureTexture} from '../../core/data-texture.js';
import {seededRandom} from '../../core/hash.js';
import {CURRENT} from './bed.js';

export const CURRENT_STEP = CURRENT.across / CURRENT.side; // m between two columns
const ALONG = 1; // m between two rows
const BED = Object.freeze({banks: .35, edge: .1, deepest: .85, rim: .15, proud: .25, // depth per metre from the bank, m at it, m, m of the least bank, m of a rock above water
  shoals: [{along: 6, across: 4, share: .28}, {along: 2, across: 2, share: .1}]}); // cells of blur and share of the depth
const WATER = Object.freeze({gravity: 9.81, rough: .04, // m/s2, Manning's n of a stony bed
  thin: .03, longest: .08, courant: .3, fastest: 1.6,   // m that no longer flows, s, share of a cell per step, Froude limit
  steady: .8});                                         // share of the old flow kept at a place, the rest comes from beside it
const FOAM = Object.freeze({white: [.8, 1.7], troubled: .5, // Froude numbers over which water turns white, foam per m/s lost in a metre
  particles: 60, seconds: 60, tick: .1, life: 4.5, full: .97}); // per metre of river, s of drift, s, s, share under full white
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

function blurred(values, rows, columns, along, across) {
  let from = values, to = new Float32Array(values.length);
  for (const [reach, count, lines, step, skip] of [[along, rows, columns, columns, 1], [across, columns, rows, 1, columns]]) {
    for (let line = 0; line < lines; line++) for (let k = 0; k < count; k++) {
      let sum = 0, n = 0;
      for (let d = -reach; d <= reach; d++) if (k + d >= 0 && k + d < count) { sum += from[line * skip + (k + d) * step]; n++; }
      to[line * skip + k * step] = sum / n;
    }
    [from, to] = [to, from];
  }
  return from;
}
function shoals(random, rows, columns) {
  const total = new Float32Array(rows * columns).fill(1);
  for (const {along, across, share} of BED.shoals) {
    const bumps = blurred(Float32Array.from({length: rows * columns}, () => random() - .5), rows, columns, along, across);
    const spread = Math.sqrt(bumps.reduce((sum, v) => sum + v * v, 0) / bumps.length);
    for (let k = 0; k < total.length; k++) total[k] *= 1 + share * bumps[k] / spread;
  }
  return total;
}

function settle(bed, h, rows, columns, supply, seconds) {
  const {gravity, rough, thin, longest, courant, fastest, steady} = WATER, dy = CURRENT_STEP;
  const u = new Float64Array((rows + 1) * columns), v = new Float64Array(rows * (columns + 1));
  let inlet = 0;
  for (let i = 0; i < columns; i++) inlet += h[i] > thin;
  for (let passed = 0; passed < seconds;) {
    let deepest = .1;
    for (let k = 0; k < h.length; k++) if (h[k] > deepest) deepest = h[k];
    const dt = Math.min(longest, courant * dy / Math.sqrt(gravity * deepest));
    for (let way = 0; way < 2; way++) {
      const q = way ? v : u, wide = way ? columns + 1 : columns, d = way ? dy : ALONG, back = way ? 1 : columns, side = way ? 1 : wide;
      for (let j = way ? 0 : 1; j < rows; j++) for (let i = way ? 1 : 0; i < columns; i++) {
        const cell = j * columns + i, at = j * wide + i;
        const a = bed[cell - back] + h[cell - back], b = bed[cell] + h[cell];
        const deep = Math.max(a, b) - Math.max(bed[cell - back], bed[cell]);
        if (deep < thin / 3) { q[at] = 0; continue; }
        const old = q[at], calm = steady * old + (1 - steady) / 2 * ((q[at - side] ?? 0) + (q[at + side] ?? 0));
        const next = (calm - gravity * deep * dt * (b - a) / d) / (1 + gravity * dt * rough * rough * Math.abs(old) / deep ** (7 / 3));
        const most = fastest * deep * Math.sqrt(gravity * deep);
        q[at] = clamp(next, -most, most);
      }
    }
    for (let i = 0; i < columns; i++) { // what comes in at the top runs out at the bottom
      u[i] = h[i] > thin && inlet ? supply / (inlet * dy) : 0;
      u[rows * columns + i] = Math.max(0, u[(rows - 1) * columns + i]);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const cell = j * columns + i, below = cell + columns, left = j * (columns + 1) + i, right = left + 1;
      const out = ((Math.max(u[below], 0) + Math.max(-u[cell], 0)) / ALONG + (Math.max(v[right], 0) + Math.max(-v[left], 0)) / dy) * dt;
      if (out <= h[cell]) continue;
      const share = h[cell] / out;
      if (u[below] > 0) u[below] *= share;
      if (u[cell] < 0) u[cell] *= share;
      if (v[right] > 0) v[right] *= share;
      if (v[left] < 0) v[left] *= share;
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const cell = j * columns + i, left = j * (columns + 1) + i;
      h[cell] = Math.max(0, h[cell] + dt * ((u[cell] - u[cell + columns]) / ALONG + (v[left] - v[left + 1]) / dy));
    }
    passed += dt;
  }
  const along = new Float32Array(h.length), across = new Float32Array(h.length);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const cell = j * columns + i, left = j * (columns + 1) + i;
    if (h[cell] <= thin) continue;
    along[cell] = (u[cell] + u[cell + columns]) / 2 / h[cell];
    across[cell] = (v[left] + v[left + 1]) / 2 / h[cell];
  }
  return {along, across};
}

function carry({along, across}, h, rows, columns, random) {
  const {white, troubled, particles, seconds, tick, life, full} = FOAM;
  const source = new Float32Array(h.length), left = new Float32Array(h.length);
  const speed = k => Math.hypot(along[k], across[k]);
  for (let k = 0; k < h.length; k++) if (h[k] > WATER.thin) {
    const froude = speed(k) / Math.sqrt(WATER.gravity * h[k]), lost = k + columns < h.length ? speed(k) - speed(k + columns) : 0;
    source[k] = clamp(clamp((froude - white[0]) / (white[1] - white[0]), 0, 1) + troubled * clamp(lost, 0, 1), 0, 1);
  }
  for (let n = 0; n < particles * rows; n++) {
    let y = random() * rows, x = random() * columns, foam = 0;
    for (let t = 0; t < seconds; t += tick) {
      const cell = Math.floor(y) * columns + Math.floor(x);
      if (y < 0 || x < 0 || y >= rows || x >= columns || h[cell] <= WATER.thin) break;
      foam = Math.max(foam * (1 - tick / life), source[cell]); // the whitest foam it met, fading
      left[cell] += foam;
      y += along[cell] * tick / ALONG;
      x += across[cell] * tick / CURRENT_STEP;
    }
  }
  const foam = blurred(left, rows, columns, 1, 1);
  const wet = Array.from(foam).filter((_, k) => h[k] > WATER.thin).sort((a, b) => a - b);
  const top = Math.max(1e-6, wet[Math.floor((wet.length - 1) * full)] ?? 1);
  return foam.map(value => Math.min(1, value / top));
}

// halves, levels: half width and level of the water per row, m. land(row, side): ground above the level of the water there, m. rocks: {row, side, size}.
// supply: m3/s. Returns the texture (one texel per metre of river: speed along, speed across, foam, depth, below 0 on the
// bank) and depthAt(station, side), the same depth for the CPU.
export function createRiverCurrent({halves, levels, land, rocks = [], supply, seconds, seed}) {
  const rows = halves.length, columns = CURRENT.side, random = seededRandom(seed);
  const bed = new Float32Array(rows * columns), standing = new Uint8Array(rows * columns), h = new Float64Array(rows * columns);
  const bumps = shoals(random, rows, columns), side = i => (i + .5 - columns / 2) * CURRENT_STEP;
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const cell = j * columns + i, inside = halves[j] - Math.abs(side(i));
    bed[cell] = inside > 0 ? -clamp(BED.banks * inside + BED.edge, 0, BED.deepest) * bumps[cell] : Math.max(BED.rim, land(j, side(i)));
    h[cell] = inside > 0 ? -bed[cell] * .8 : 0;
  }
  for (const {row, side: across, size} of rocks)
    for (let j = Math.max(0, Math.floor(row - size)); j < Math.min(rows, row + size + 1); j++)
      for (let i = 0; i < columns; i++) if (Math.hypot(j + .5 - row, side(i) - across) < size && bed[j * columns + i] < 0) standing[j * columns + i] = 1;
  const ground = Float64Array.from(bed, (y, k) => (standing[k] ? BED.proud : y) + levels[Math.floor(k / columns)]);
  for (let k = 0; k < h.length; k++) if (standing[k]) h[k] = 0;
  const flow = settle(ground, h, rows, columns, supply, seconds);
  return pack(flow, carry(flow, h, rows, columns, random), h, bed, rows, columns);
}

function pack({along, across}, foam, h, bed, rows, columns) {
  const {side, rows: tall, layer, overlap, speed, depth: [low, high]} = CURRENT;
  const layers = Math.floor((rows - 1) / layer) + 1, data = new Uint8Array(layers * tall * side * 4);
  const byte = share => Math.round(clamp(share, 0, 1) * 255);
  for (let n = 0; n < layers; n++) for (let j = 0; j < tall; j++) for (let i = 0; i < side; i++) {
    const row = clamp(n * layer + j - overlap, 0, rows - 1), cell = row * columns + i, at = ((n * tall + j) * side + i) * 4;
    data[at] = byte(.5 + along[cell] / speed / 2);
    data[at + 1] = byte(.5 + across[cell] / speed / 2);
    data[at + 2] = byte(foam[cell]);
    data[at + 3] = byte(((h[cell] > WATER.thin ? h[cell] : -bed[cell]) - low) / (high - low)); // the bed runs on under a rock
  }
  const texture = configureTexture(new DataArrayTexture(data, side, tall, layers), {filter: 'mipmap'});
  texture.needsUpdate = true;
  const texel = (n, j, i) => data[((n * tall + j) * side + i) * 4 + 3] / 255;
  return {texture, depthAt(station, across) {
    const column = (across / CURRENT.across + .5) * side - .5, i = Math.floor(column);
    if (!(station >= 0) || station > rows || i < 0 || i >= side - 1) return NaN;
    const n = Math.min(layers - 1, Math.floor(station / layer)), row = station - n * layer + overlap - .5, j = Math.floor(row);
    const mix = (a, b, t) => a + (b - a) * t;
    return mix(low, high, mix(mix(texel(n, j, i), texel(n, j, i + 1), column - i), mix(texel(n, j + 1, i), texel(n, j + 1, i + 1), column - i), row - j));
  }};
}
