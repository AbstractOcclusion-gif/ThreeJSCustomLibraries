// The same metre distance as corridorGLSL: G = round(17 * (edge + 10)).
// Negative is inside freshwater. Coordinates are relative to the z14 tile.
import {waySize} from '../france/ways.js';
import {GRID, SIDE} from '../france/grid.js';

const PER_METRE = 17, BANK = 10 * PER_METRE;
export function freshMetres(image, u, v) {
  const width = image.width ?? waySize, pad = (width - waySize) / 2;
  const x = Math.max(0, Math.min(width - 1, u * waySize + pad - .5));
  const y = Math.max(0, Math.min(width - 1, v * waySize + pad - .5));
  const i = Math.min(width - 2, Math.floor(x)), j = Math.min(width - 2, Math.floor(y));
  const k = (j * width + i) * 4 + 1, t = k + width * 4;
  const d = image.data;
  // The atlas uses saturated dry values for absent padding. Opposite
  // saturation across one texel is a discontinuity, not a measured slope.
  // Keep the owning texel there, or filtering can erase a narrow channel.
  if (Math.min(d[k], d[k+4], d[t], d[t+4]) === 0 &&
      Math.max(d[k], d[k+4], d[t], d[t+4]) === 255) {
    const owner = 4 * (Math.round(y) * width + Math.round(x)) + 1;
    return (BANK - d[owner]) / PER_METRE;
  }
  const a = d[k] + (x - i) * (d[k + 4] - d[k]);
  const b = d[t] + (x - i) * (d[t + 4] - d[t]);
  return (BANK - (a + (y - j) * (b - a))) / PER_METRE;
}

// Send the worker one bit of evidence per DEM vertex in a byte array,
// never a copy of the full road texture. Only runs on a changed coastal page.
export function freshGrid(image, p) {
  if (!image) return null;
  const scale = 2 ** (p.z - 14);
  const x0 = (p.x % scale) * GRID, y0 = (p.y % scale) * GRID, size = GRID * scale;
  let wet = null;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    if (freshMetres(image, (x0 + x) / size, (y0 + y) / size) <= 0) continue;
    wet ??= new Uint8Array(SIDE * SIDE);
    wet[y * SIDE + x] = 1;
  }
  return wet;
}
