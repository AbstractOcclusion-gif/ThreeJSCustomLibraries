import {expandLight} from './light-preview.js';

// Relief decoding shared by the worker, the tests and scripts/moon/relief.py. Heights are stored in half-metres.
export const N = 256, // samples across a tile
  BORDER = 4,
  SIZE = N + 1 + 2 * BORDER,
  GROUP = 2 * N + 1 + 2 * BORDER,
  SHADE = N + 1, // horizon samples across a tile
  SLOPE_MIPS = 5;
const REACH = BORDER / 2 + 1,
  SPAN = N + 1 + 2 * REACH;
// Metres per grey step of each level, as baked.
export const STEP = [0, 14, 12, 8, 5, 4];
const HALF_METRES = 2;

// The four children of a tile: a cubic guess from the parent plus the stored difference (grey, 128 is none).
export function decodeGroup(parent, grey, stride, level) {
  const rows = new Float64Array((2 * SPAN - 5) * SPAN),
    start = BORDER - REACH;
  const wide = 2 * SPAN - 5;
  for (let i = 0; i < SPAN; i++) {
    const p = (j) => parent[(start + j) * SIZE + start + i];
    for (let j = 1; j < SPAN - 1; j++) {
      rows[(2 * j - 2) * SPAN + i] = p(j);
      if (j < SPAN - 2) rows[(2 * j - 1) * SPAN + i] = (9 * (p(j) + p(j + 1)) - p(j - 1) - p(j + 2)) / 16;
    }
  }
  const out = new Float64Array(wide * wide),
    scale = STEP[level] * HALF_METRES;
  for (let j = 0; j < wide; j++) {
    const r = j * SPAN,
      w = j * wide;
    for (let i = 1; i < SPAN - 1; i++) {
      out[w + 2 * i - 2] = rows[r + i];
      if (i < SPAN - 2) out[w + 2 * i - 1] = (9 * (rows[r + i] + rows[r + i + 1]) - rows[r + i - 1] - rows[r + i + 2]) / 16;
    }
  }
  return [0, 1, 2, 3].map((k) => {
    const tile = new Int16Array(SIZE * SIZE),
      ox = (k & 1) * N,
      oy = (k >> 1) * N;
    for (let j = 0; j < SIZE; j++)
      for (let i = 0; i < SIZE; i++) {
        const at = (oy + j) * GROUP + ox + i;
        tile[j * SIZE + i] = Math.floor(out[at] + (grey[at * stride] - 128) * scale + 0.5);
      }
    return tile;
  });
}

// Without the margin, as the GPU and the ground query use it.
export function trim(tile) {
  const out = new Int16Array((N + 1) ** 2);
  for (let j = 0; j <= N; j++) out.set(tile.subarray((j + BORDER) * SIZE + BORDER, (j + BORDER) * SIZE + BORDER + N + 1), j * (N + 1));
  return out;
}

// Ground slope towards the face's u axis and across it, at every sample, with smaller copies for distant tiles.
export function slopes(tile, z, x, y, radius) {
  const W = N + 1,
    out = new Float32Array(W * W * 2),
    d = 2 / 2 ** z / N,
    unit = 1 / (2 * d * HALF_METRES * 1000);
  for (let j = 0; j <= N; j++) {
    const v = (2 * y) / 2 ** z - 1 + j * d;
    for (let i = 0; i <= N; i++) {
      const u = (2 * x) / 2 ** z - 1 + i * d,
        at = (j + BORDER) * SIZE + i + BORDER;
      const l2 = 1 + u * u + v * v,
        k = (radius * radius) / l2;
      // Metric of the cube sphere: lengths of the u and v steps and the angle between them.
      const uu = Math.sqrt(k * (1 - (u * u) / l2)),
        along = (-k * u * v) / l2 / uu,
        across = Math.sqrt(Math.max(1e-9, k * (1 - (v * v) / l2) - along * along));
      const s = ((tile[at + 1] - tile[at - 1]) * unit) / uu,
        q = 2 * (j * W + i);
      out[q] = s;
      out[q + 1] = ((tile[at + SIZE] - tile[at - SIZE]) * unit - s * along) / across;
    }
  }
  // Smaller copies run from edge to edge, and an edge averages only along itself: neighbours then agree there too.
  const mips = [out];
  for (let m = 1; m < SLOPE_MIPS; m++) {
    const w = W >> m,
      spans = Array.from({length: w}, (_, i) => {
        const c = (i * N) / (w - 1),
          r = Math.min(2 ** (m - 1), c, N - c),
          first = Math.round(c - r);
        return {first, count: Math.round(c + r) - first + 1};
      });
    const rows = new Float32Array(w * W * 2),
      small = new Float32Array(w * w * 2);
    for (let j = 0; j < W; j++)
      for (let i = 0; i < w; i++)
        for (let c = 0; c < 2; c++) {
          let sum = 0;
          for (let k = 0; k < spans[i].count; k++) sum += out[2 * (j * W + spans[i].first + k) + c];
          rows[2 * (j * w + i) + c] = sum / spans[i].count;
        }
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++)
        for (let c = 0; c < 2; c++) {
          let sum = 0;
          for (let k = 0; k < spans[j].count; k++) sum += rows[2 * ((spans[j].first + k) * w + i) + c];
          small[2 * (j * w + i) + c] = sum / spans[j].count;
        }
    mips.push(small);
  }
  return mips;
}

// Height of the horizon towards the sun, in radians, for each sample of a tile.
// The ray runs from the ground to the sun itself, so a long shadow follows the curve of the Moon.
export const HORIZON = {low: -0.16, high: 1.1, first: 0.8, grow: 1.32, farthest: 420};
export function horizon(sampleKm, tile, f, z, x, y, sun, radius, cube, highest, stride = 1) {
  const out = new Uint8Array(SHADE * SHADE),
    spacing = (2 * radius) / 2 ** z / N;
  const p = {x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }};
  for (let j = 0; j < SHADE; j += stride)
    for (let i = 0; i < SHADE; i += stride) {
      const u = (2 * (x + i / N)) / 2 ** z - 1,
        v = (2 * (y + j / N)) / 2 ** z - 1;
      cube(p, f, u, v);
      const l = Math.hypot(p.x, p.y, p.z),
        nx = p.x / l,
        ny = p.y / l,
        nz = p.z / l;
      const r = radius + tile[(j + BORDER) * SIZE + i + BORDER] / 2000;
      const up = Math.max(-1, Math.min(1, nx * sun.x + ny * sun.y + nz * sun.z)),
        height = Math.asin(up);
      let worst = -1;
      // Far into the night or under a high sun nothing on the horizon matters.
      if (up > -0.22 && up < 0.88)
        for (let t = spacing * HORIZON.first; t < HORIZON.farthest; t *= HORIZON.grow) {
          const a = nx * r + sun.x * t,
            b = ny * r + sun.y * t,
            c = nz * r + sun.z * t,
            far = Math.hypot(a, b, c),
            ray = far - radius;
          if (ray > highest) break;
          const over = (sampleKm(a, b, c, t) - ray) / t;
          if (over > worst) worst = over;
        }
      const share = (height + Math.atan(worst) - HORIZON.low) / (HORIZON.high - HORIZON.low);
      out[j * SHADE + i] = worst === -1 ? 0 : Math.max(0, Math.min(255, Math.round(share * 255)));
    }
  return expandLight(out, SHADE, 1, stride);
}

// Light that sunlit ground around a sample sends back to it, as shares of sunlight on a white ground: what a level patch
// receives (alpha) and, as a vector in Moon axes, what a patch gains by leaning that way (rgb). The surface shader adds the
// colour of the soil. Along each heading the ground that rises above what lies before it is seen from the sample: its slope
// and a short ray towards the sun say how brightly it is lit. Same scan as src/core/sky-visibility.js, weighted by that light.
// Headings are laid from the place alone, never from the tile, so two tiles agree on their shared edge.
export const BOUNCE = {side: 33, headings: 8, farthest: 120, night: -0.06, shadowReach: 60, none: 128}; // none: the byte that stands for no lean
const POLE = 1e-6,
  NONE = BOUNCE.none;
export function bounce(sampleKm, tile, f, z, x, y, sun, radius, cube, highest, stride = 1) {
  const {side, headings} = BOUNCE,
    out = new Uint8Array(side * side * 4),
    every = N / (side - 1),
    spacing = (2 * radius) / 2 ** z / N;
  const p = {x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }};
  // Sunlight on the ground at a point, 0 to 1: the cosine of its slope to the sun, or 0 in a cast shadow.
  // q: the point, km from the centre. d: its distance from the sample. dx..: the heading. sx..: across it.
  function sunlight(qx, qy, qz, ground, d, dx, dy, dz, sx, sy, sz) {
    const reach = radius + ground,
      step = Math.max(spacing, d / 4);
    const ahead = (sampleKm(qx + dx * step, qy + dy * step, qz + dz * step, d) - ground) / step,
      aside = (sampleKm(qx + sx * step, qy + sy * step, qz + sz * step, d) - ground) / step;
    const nx = qx / reach - dx * ahead - sx * aside,
      ny = qy / reach - dy * ahead - sy * aside,
      nz = qz / reach - dz * ahead - sz * aside;
    const facing = (nx * sun.x + ny * sun.y + nz * sun.z) / Math.hypot(nx, ny, nz);
    if (facing <= 0) return 0;
    for (let t = step * 1.5; t <= BOUNCE.shadowReach; t *= 2) {
      const a = qx + sun.x * t,
        b = qy + sun.y * t,
        c = qz + sun.z * t,
        ray = Math.hypot(a, b, c) - radius;
      if (ray > highest) break;
      if (sampleKm(a, b, c, d + t) > ray) return 0;
    }
    return facing;
  }
  for (let j = 0; j < side; j += stride)
    for (let i = 0; i < side; i += stride) {
      cube(p, f, (2 * (x + (i * every) / N)) / 2 ** z - 1, (2 * (y + (j * every) / N)) / 2 ** z - 1);
      const l = Math.hypot(p.x, p.y, p.z),
        nx = p.x / l,
        ny = p.y / l,
        nz = p.z / l;
      const at = 4 * (j * side + i);
      out[at] = out[at + 1] = out[at + 2] = NONE;
      // Deep in the night no ground within reach is lit.
      if (nx * sun.x + ny * sun.y + nz * sun.z < BOUNCE.night) continue;
      const r = radius + tile[(j * every + BORDER) * SIZE + i * every + BORDER] / 2000;
      // East and north of the place. At a pole any pair will do, as long as every tile takes the same.
      let ex = -ny,
        ey = nx,
        ez = 0;
      const flat = Math.hypot(ex, ey);
      if (flat < POLE) {
        ex = 1;
        ey = 0;
      } else {
        ex /= flat;
        ey /= flat;
      }
      const mx = ny * ez - nz * ey,
        my = nz * ex - nx * ez,
        mz = nx * ey - ny * ex;
      let level = 0,
        tx = 0,
        ty = 0,
        tz = 0;
      for (let h = 0; h < headings; h++) {
        const angle = (h / headings) * 2 * Math.PI,
          c = Math.cos(angle),
          s = Math.sin(angle);
        const dx = ex * c + mx * s,
          dy = ey * c + my * s,
          dz = ez * c + mz * s,
          sx = ny * dz - nz * dy,
          sy = nz * dx - nx * dz,
          sz = nx * dy - ny * dx;
        let top = null, // elevation of the highest ground so far
          lean = 0;
        for (let d = spacing; d <= BOUNCE.farthest; d *= 2) {
          const a = nx * r + dx * d,
            b = ny * r + dy * d,
            cc = nz * r + dz * d,
            far = Math.hypot(a, b, cc),
            ground = sampleKm(a, b, cc, d),
            k = (radius + ground) / far;
          // Seen from the sample: how far the point lies above its level plane, and how far along the heading.
          const elevation = Math.atan2(r * (k - 1), k * d);
          // The nearest ground is the sample's own slope, which the shader knows.
          if (top === null) top = elevation;
          if (elevation <= top) continue;
          const lit = sunlight(a * k, b * k, cc * k, ground, d, dx, dy, dz, sx, sy, sz);
          if (lit > 0) {
            const low = Math.max(top, 0),
              high = Math.max(elevation, 0);
            level += lit * (Math.sin(high) ** 2 - Math.sin(low) ** 2);
            lean += lit * ((elevation - top) / 2 + (Math.sin(2 * elevation) - Math.sin(2 * top)) / 4);
          }
          top = elevation;
        }
        tx += lean * dx;
        ty += lean * dy;
        tz += lean * dz;
      }
      // Square roots keep the small values, which are most of them.
      const pack = (t) => NONE + Math.round((NONE - 1) * Math.sign(t) * Math.sqrt(Math.min(1, (Math.abs(t) * 2) / headings)));
      out[at] = pack(tx);
      out[at + 1] = pack(ty);
      out[at + 2] = pack(tz);
      out[at + 3] = Math.round(255 * Math.sqrt(Math.min(1, level / headings)));
    }
  return expandLight(out, side, 4, stride);
}
