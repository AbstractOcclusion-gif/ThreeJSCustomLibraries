import {GRID, SIDE} from '../france/grid.js';

// Upper bounds in metres, not a global new water level. A regional DEM
// interpolated across a beach often puts the first few sea cells above zero.
export const SEA_NOISE = 0.25;
// Only PROTECTED survives as an extra non-ocean class in the shelf.
const PHOTO_CANDIDATE = 3, LOW_CANDIDATE = 4, PROTECTED = 5;
const MAP_LIMIT = 1.5,
  PHOTO_LIMIT = 5,
  REACH = 55;
export const OCEAN_SIDE = 4 * GRID + 1;

// Keep a single high-resolution polygon raster on the regional tile. Both
// resolutions sample its vertices, including identical shared child edges.
export function oceanGrid(ocean, p) {
  if (!ocean) return null;
  const fine = p.z === 16,
    stride = fine ? 1 : 4;
  const start = fine ? GRID * ((p.x % 4) + (p.y % 4) * OCEAN_SIDE) : 0;
  const out = new Uint8Array(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) out[y * SIDE + x] = ocean[start + (x + y * OCEAN_SIDE) * stride];
  return out;
}

// Unknown, ocean and land are 0, 1 and 2. Grow only contiguous low cells
// out of confirmed water. A blue roof or swimming pool cannot seed a beach.
function warmSand(pixels, k) {
  return (
    pixels &&
    pixels[k + 3] > 239 &&
    pixels[k] > 120 &&
    pixels[k] > pixels[k + 2] + 20 &&
    pixels[k + 1] > pixels[k + 2] + 8
  );
}
export function coastMask(dem, ocean, pixels, step = 1, fresh = null) {
  const count = dem.h.length,
    mask = new Uint8Array(count);
  if (!ocean && !pixels && dem.min > 0) {
    for (let i = 0; i < count; i++) if (dem.valid[i]) mask[i] = 2;
    return mask;
  }
  const queue = new Uint32Array(count);
  let head = 0,
    tail = 0;
  for (let i = 0; i < count; i++) {
    if (!dem.valid[i]) continue;
    const h = dem.h[i],
      k = i * 4;
    mask[i] = 2;
    if (fresh?.[i]) {
      // Preserve a surveyed water level even if the photo sees warm
      // sediment. A normal dry sample could otherwise grow a dune.
      if (warmSand(pixels, k)) mask[i] = PROTECTED;
      continue;
    }
    if (h > PHOTO_LIMIT || (ocean && !ocean[i])) continue;
    const valid = pixels && pixels[k + 3] > 239;
    const r = valid ? pixels[k] : 0,
      g = valid ? pixels[k + 1] : 0,
      b = valid ? pixels[k + 2] : 0;
    if (warmSand(pixels, k)) continue;
    const blue = valid && b > r + 13 && g > r + 4 && b >= 30 && r < 140 && g < 190;
    // Without a sea polygon, only a continuous path at datum to the
    // perimeter can seed open water. Do not start a sea inside a basin.
    const border = i < SIDE || i >= count - SIDE || i % SIDE === 0 || i % SIDE === GRID;
    if (!ocean && h <= 0 && !border) mask[i] = LOW_CANDIDATE;
    else if (h <= 0 || (ocean && h <= MAP_LIMIT)) {
      mask[i] = 1;
      queue[tail++] = i;
    } else if (blue || (h <= SEA_NOISE && valid && b > r + 4)) {
      mask[i] = PHOTO_CANDIDATE;
    }
  }
  function grow(candidate, limit) {
    head = 0;
    const visit = (i) => {
      if (mask[i] !== candidate) return;
      mask[i] = 1;
      queue[tail++] = i;
    };
    for (let n = 0; n < limit && head < tail; n++) {
      const end = tail;
      while (head < end) {
        const i = queue[head++];
        if (i % SIDE) visit(i - 1);
        if (i % SIDE < GRID) visit(i + 1);
        if (i >= SIDE) visit(i - SIDE);
        if (i < count - SIDE) visit(i + SIDE);
      }
    }
  }
  if (!ocean) grow(LOW_CANDIDATE, count);
  if (pixels) grow(PHOTO_CANDIDATE, Math.ceil(REACH / step));
  for (let i = 0; i < count; i++) if (mask[i] === PHOTO_CANDIDATE || mask[i] === LOW_CANDIDATE) mask[i] = 2;
  return mask;
}

// Keep the raw elevation field for terrain streaming, structures and future
// refinements. Only confirmed water and a narrow strip of flat sand move.
export function beachSurface(h, mask, distance, pixels) {
  const surface = h.slice();
  for (let i = 0; i < h.length; i++) {
    if (mask[i] === 1 && distance[i] > 0) surface[i] = 0;
    else if (mask[i] === 2 && h[i] >= 0 && h[i] < 0.65 && warmSand(pixels, i * 4)) {
      const inland = -distance[i];
      if (inland <= 0 || inland >= 38) continue;
      const profile = Math.min(1, inland / 13, (38 - inland) / 15);
      surface[i] = Math.max(h[i], 0.65 * profile);
    }
  }
  return surface;
}
