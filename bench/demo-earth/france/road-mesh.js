// The regular surface uses PlaneGeometry with a one-cell skirt. Refine
// only triangles crossed by a road. Each split belongs to both incident
// triangles, so an oblique road leaves no hanging vertices at its margins.
export const CELLS = 64;
const STRIDE = CELLS + 3;
export const BASE_VERTICES = STRIDE * STRIDE;
export const MAX_EXTRA = 5600;

export function refineRoads(field, n, spacing) {
  const size = n + 1, step = n / CELLS;
  const ids = new Uint16Array(size * size);
  const midpoints = [], offsets = [], triangles = [];
  const starts = new Uint32Array((CELLS + 2) ** 2 + 1);
  // Mark the ancestors of a sample in the longest-edge bisection tree.
  // Axial and diagonal splits alternate. Never split the outer rim.
  let extra = 0;
  function mark(x, y) {
    if (x <= 0 || y <= 0 || x >= n || y >= n) return false;
    const k = x + size * y, bit = (x | y) & -(x | y);
    if (bit >= step || ids[k]) return true;
    if (!(x & bit)) {
      if (!mark(x-bit,y) || !mark(x+bit,y)) return false;
    } else if (!(y & bit)) {
      if (!mark(x,y-bit) || !mark(x,y+bit)) return false;
    } else if (2 * bit < step) {
      const dy = (x + y) & (2 * bit) ? -bit : bit;
      if (!mark(x-bit,y-dy) || !mark(x+bit,y+dy)) return false;
    }
    ids[k] = 1;
    extra++;
    return true;
  }
  // Prefer one consistent detail level across a busy tile. Do not spend
  // the entire budget on whichever street the vector provider listed first.
  let stride = 1;
  for (; stride <= step; stride *= 2) {
    ids.fill(0);
    extra = 0;
    for (let y = stride; y < n && extra <= MAX_EXTRA; y += stride)
      for (let x = stride; x < n; x += stride)
        if (field[y * size + x]) mark(x, y);
    if (extra <= MAX_EXTRA) break;
  }
  // On a very dense coarse overlay a large triangle could tilt the whole
  // city block. Leave that overlay photographic if subdivision is too low.
  if (stride * spacing > 8) return {};
  for (let y = -1; y <= CELLS + 1; y++)
    for (let x = -1; x <= CELLS + 1; x++)
      offsets.push(x <= 0 || y <= 0 || x >= CELLS || y >= CELLS ? 0 : field[(x + y * size) * step]);
  const depth = 2 * Math.log2(step);
  function split(a, b, c, i, j, k, remaining) {
    // a is the right angle. b-c is the hypotenuse.
    const m = (j + k) / 2;
    if (!remaining || !ids[m]) {
      triangles.push(a, b, c);
      return;
    }
    if (ids[m] === 1) {
      ids[m] = offsets.length;
      midpoints.push(b, c);
      offsets.push(field[m]);
    }
    split(ids[m], c, a, m, k, i, remaining-1);
    split(ids[m], a, b, m, i, j, remaining-1);
  }
  for (let y = -1, cell = 0; y <= CELLS; y++) {
    for (let x = -1; x <= CELLS; x++, cell++) {
      const a = (y + 1) * STRIDE + x + 1, b = a + STRIDE, c = b + 1, d = a + 1;
      const i = (y * size + x) * step, j = i + size * step, k = j + step, l = i + step;
      if (x < 0 || y < 0 || x >= CELLS || y >= CELLS) triangles.push(a,b,d,b,c,d);
      else {
        split(a,b,d,i,j,l,depth);
        split(c,d,b,k,l,j,depth);
      }
      starts[cell + 1] = triangles.length;
    }
  }
  if (!offsets.some(Boolean)) return {};
  const index = Uint16Array.from(triangles);
  const grade = new Float32Array(3 * offsets.length), weights = new Float32Array(offsets.length);
  const xs = new Float32Array(offsets.length), ys = new Float32Array(offsets.length);
  for (let i = 0; i < offsets.length; i++) {
    grade[3 * i] = offsets[i];
    if (i < BASE_VERTICES) {
      xs[i] = (i % STRIDE) * step;
      ys[i] = Math.floor(i / STRIDE) * step;
    } else {
      const j = 2 * (i - BASE_VERTICES), a = midpoints[j], b = midpoints[j + 1];
      xs[i] = (xs[a] + xs[b]) / 2;
      ys[i] = (ys[a] + ys[b]) / 2;
    }
  }
  // Area-weighted slope change only. Preserve the original survey normals
  // away from the work and let the shoulders catch light from either side.
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i+1], c = index[i+2];
    const x = xs[b]-xs[a], z = ys[b]-ys[a], u = xs[c]-xs[a], v = ys[c]-ys[a];
    const h = offsets[b]-offsets[a], g = offsets[c]-offsets[a];
    const area = (z*u - x*v) * spacing;
    for (let j = i; j < i + 3; j++) {
      const k = index[j];
      weights[k] += area;
      grade[k*3+1] += h*v - z*g;
      grade[k*3+2] += x*g - h*u;
    }
  }
  for (let i = 0; i < offsets.length; i++) {
    grade[3*i+1] /= weights[i];
    grade[3*i+2] /= weights[i];
  }
  return {index, starts, grade, pairs: Uint16Array.from(midpoints)};
}
