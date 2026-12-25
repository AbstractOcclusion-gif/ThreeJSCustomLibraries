// North-first shelf shared by the tiled coast and the baked Argelès pack.
// R is depth in 42/255 m units, GB sediment and contrast, A colour confidence in the baked pack.
// The live shader reuses A for signed distance near the bank.
import {beachSurface, SEA_NOISE} from './waterline.js';
export {coastMask} from './waterline.js';
import {bankDistance} from '../france/banks.js';
import {GRID, SIDE, clamp} from '../france/grid.js';

export const MAX_DEPTH = 42;
// Four DEM intervals cover two mesh intervals. Reserve 0 for missing
// samples and 128 for the bank. Use the same distance at both resolutions.
export const BANK_CELLS = 4;
const REACH = 277;
const ramp = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

export function shelfDepth(data, side, x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  if (i < 0 || j < 0 || i >= side - 1 || j >= side - 1) return 0;
  const k = (j * side + i) * 4,
    next = k + side * 4;
  if (!data[k] || !data[k + 4] || !data[next] || !data[next + 4]) return 0;
  const row = (a) => data[a] + (x - i) * (data[a + 4] - data[a]);
  return ((row(k) * (1 - y + j) + row(next) * (y - j)) * MAX_DEPTH) / 255;
}

// Dry wins when two sources disagree at a join.
function distances(masks, step) {
  const pad = Math.min(GRID, Math.ceil(REACH / step) + 1),
    n = SIDE + 2 * pad;
  const cells = new Uint8Array(n * n);
  for (let m = 0; m < 9; m++) {
    const mask = masks[m];
    if (!mask) continue;
    const dx = pad + ((m % 3) - 1) * GRID,
      dy = pad + (Math.floor(m / 3) - 1) * GRID;
    for (let j = Math.max(0, -dy); j < Math.min(SIDE, n - dy); j++)
      for (let i = Math.max(0, -dx); i < Math.min(SIDE, n - dx); i++) {
        const k = (j + dy) * n + i + dx;
        cells[k] = Math.max(cells[k], mask[j * SIDE + i]);
      }
  }
  const joined = bankDistance(
    Uint8Array.from(cells, (v) => v === 1),
    n,
    step,
    cells,
  );
  const out = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) {
    const row = (j + pad) * n + pad;
    out.set(joined.subarray(row, row + SIDE), j * SIDE);
  }
  return out;
}

// Box filter only supported water samples. Missing photography, white surf,
// boats and saturated glints must never raise the bed.
function colours(pixels, distance) {
  const signal = new Float32Array(SIDE * SIDE * 3);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      const k = y * SIDE + x;
      if (distance[k] <= 0 || distance[k] > REACH) continue;
      let n = 0,
        g = 0,
        b = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(GRID, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(GRID, x + 1); i++) {
          const a = j * SIDE + i,
            p = 4 * a;
          if (distance[a] <= 0 || pixels[p + 3] < 240) continue;
          const r = pixels[p],
            green = pixels[p + 1],
            blue = pixels[p + 2];
          if (blue - r <= 13 || green - r <= 5 || blue <= 29 || green >= 180 || r >= 122) continue;
          n++;
          g += green;
          b += blue;
        }
      if (!n) continue;
      const a = 4 * k;
      signal[k * 3] = g / n;
      signal[k * 3 + 1] = b / n;
      if (
        pixels[a + 3] >= 240 &&
        pixels[a + 2] - pixels[a] > 13 &&
        pixels[a + 1] - pixels[a] > 5 &&
        pixels[a + 1] < 180 &&
        pixels[a] < 122
      )
        signal[k * 3 + 2] = ramp(2, 7, n);
    }
  return signal;
}

// One worker job per changed neighbourhood. No GPU readback or per-frame bake.
export function buildShelf({span, masks, soundings, pixels, heights}) {
  const step = span / GRID,
    distance = distances(masks, step);
  const data = new Uint8Array(SIDE * SIDE * 4);
  const signal = pixels ? colours(pixels, distance) : null;
  let supported = 0,
    wet = 0,
    near = 0;
  for (let k = 0; k < distance.length; k++) {
    if (!masks[4][k]) {
      distance[k] = -512;
      continue;
    }
    const d = distance[k];
    if (heights) data[4 * k + 3] = 128 + Math.round(127 * clamp(d / (step * BANK_CELLS), -1, 1));
    if (d <= 0 || masks[4][k] !== 1) continue;
    wet++;
    if (d < REACH) near++;
    const x = k % SIDE,
      y = Math.floor(k / SIDE);
    const edge = ramp(0, 4, Math.min(x, y, GRID - x, GRID - y));
    const nativeDepth = soundings?.[k] || 0;
    let prior = Math.min(MAX_DEPTH, 1.5 + 0.19 * d);
    // Retain provider relief away from discontinuous sample borders.
    let nativeWeight = 0;
    if (nativeDepth > SEA_NOISE && edge > 0) {
      // A provider can switch from blank sea to soundings mid-tile.
      // Ease into measured samples over three neighbouring cells.
      let reach = 4;
      for (let r = 1; r < 4; r++) {
        if (
          x < r ||
          y < r ||
          GRID - x < r ||
          GRID - y < r ||
          !soundings[k - r] ||
          !soundings[k + r] ||
          !soundings[k - r * SIDE] ||
          !soundings[k + r * SIDE]
        ) {
          reach = r;
          break;
        }
      }
      nativeWeight = edge * ramp(SEA_NOISE, 1, nativeDepth) * ramp(0, step * 2, d) * ramp(0, 4, reach);
      prior += (Math.min(MAX_DEPTH, nativeDepth) - prior) * nativeWeight;
    }
    let confidence = 0,
      shoal = 0,
      detail = 0;
    if (signal && signal[3 * k + 2] && edge > 0) {
      const green = signal[3 * k],
        blue = signal[3 * k + 1];
      const ratio = Math.log1p(blue) / Math.max(1, Math.log1p(green));
      shoal = 0.56 * ramp(32, 111, green) + 0.44 * (1 - ramp(0.99, 1.21, ratio));
      let sum = 0,
        n = 0;
      for (let j = Math.max(0, y - 3); j <= Math.min(GRID, y + 3); j += 2)
        for (let i = Math.max(0, x - 3); i <= Math.min(GRID, x + 3); i += 2) {
          const a = 3 * (j * SIDE + i);
          if (signal[a + 2]) {
            sum += signal[a];
            n++;
          }
        }
      detail = n ? clamp((green - sum / n) / 24, -1, 1) : 0;
      confidence =
        signal[k * 3 + 2] * edge * ramp(1, 13, d) * ramp(18, 49, green) * (1 - ramp(165, REACH, d));
      if (confidence > 0.25) supported++;
    }
    const weight = confidence * (1 - 0.75 * nativeWeight);
    const depth = clamp(
      prior * (1 - weight * (0.18 + 0.63 * shoal)) - 1.8 * weight * detail,
      0.45,
      MAX_DEPTH,
    );
    // Source elevations below datum are already absolute bed heights.
    // Preserve them and reliable soundings.
    const measured = Math.max(-(heights?.[k] ?? 0), nativeDepth * nativeWeight);
    data[4 * k] = Math.round((255 * Math.min(MAX_DEPTH, Math.max(depth, measured))) / MAX_DEPTH);
    data[4 * k + 1] = Math.round(255 * clamp(0.5 + confidence * (0.62 * shoal + 0.23 * detail - 0.33), 0, 1));
    data[4 * k + 2] = Math.round(255 * (0.5 + 0.5 * confidence * detail));
    if (!heights) data[4 * k + 3] = Math.round(255 * confidence);
  }
  const surface = heights ? beachSurface(heights, masks[4], distance, pixels) : null;
  return {data, distance, supported, wet, near, surface};
}

// Positive is wet. Use the uploaded field, including the half cell on
// either side of the waterline. The embedded bay retains its four-wet
// interpolation above because its existing terrain already has a bank.
export function liveBed(shelf, u, v) {
  const x = u * GRID, y = v * GRID;
  const i = Math.min(GRID - 1, Math.floor(x)), j = Math.min(GRID - 1, Math.floor(y));
  const k = j * SIDE + i, a = x - i, b = y - j;
  const {distance, data} = shelf;
  const d = (1-b) * ((1-a)*distance[k] + a*distance[k+1])
          + b * ((1-a)*distance[k+SIDE] + a*distance[k+SIDE+1]);
  if (d <= 0) return 0;
  const depth = shelfDepth(data, SIDE, x, y);
  if (depth) return depth;
  // A dry corner contributes zero. Ease from the first wet sample to
  // zero at the signed crossing instead of inventing a 2 m wall there.
  const at = n => distance[n] > 0 ? data[4*n] * Math.min(1, d/distance[n]) : 0;
  const weight = n => +(distance[n] > 0);
  const mix = f => (1-b)*((1-a)*f(k)+a*f(k+1)) + b*((1-a)*f(k+SIDE)+a*f(k+SIDE+1));
  return mix(at) * MAX_DEPTH / (255 * mix(weight));
}
