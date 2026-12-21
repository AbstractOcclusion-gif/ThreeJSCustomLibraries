import {DataTexture, LinearMipmapLinearFilter, LinearFilter, RepeatWrapping, MathUtils} from 'three';
const {smoothstep, lerp} = MathUtils;
export const SIZE = 256,
  SPAN = 16384;

// Periodic lattice with a separate seed per octave. No texture rebake when wind changes.
function noise(u, v, n) {
  function hash(x, y) {
    let h = Math.imul(x % n, 374761393) + Math.imul(y % n, 668265263) + n;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const i = Math.floor(u * n),
    j = Math.floor(v * n);
  const a = smoothstep(u * n - i, 0, 1),
    b = smoothstep(v * n - j, 0, 1);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}

export function makeField(ground, region) {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const u = (i + 0.5) / SIZE,
        v = (j + 0.5) / SIZE,
        x = (u - 0.5) * SPAN,
        z = (v - 0.5) * SPAN;
      const h = ground(x, z);
      const rim = (ground(x - 240, z) + ground(x + 240, z) + ground(x, z - 240) + ground(x, z + 240)) * 0.25;
      const valley = smoothstep(rim - h, 2, 70) * smoothstep(h, -15, 6);
      const pool = 0.54 + 0.46 * valley - 0.42 * smoothstep(h, 65, 260);
      const edge = smoothstep(Math.max(Math.abs(x), Math.abs(z)), 6200, 8150);
      const k = 4 * (i + SIZE * j);
      pixels[k] = 255 * lerp(pool, 0.54, edge);
      const a = u + 0.037 * noise(u, v, 8),
        b = v + 0.029 * noise(v, u, 11);
      const shape = 0.51 * noise(a, b, 13) + 0.26 * noise(a, b, 28) + 0.15 * noise(a, b, 57) + 0.08 * noise(a, b, 121);
      pixels[k + 1] = 255 * (0.5 + 1.65 * (shape - 0.5));
      pixels[k + 2] = 255 * (0.58 * noise(b, a, 37) + 0.28 * noise(b, a, 75) + 0.14 * noise(u, v, 113));
      pixels[k + 3] = 255 * lerp(region(x, z)[0], 0.5, edge);
    }
  const map = new DataTexture(new Uint8Array(pixels.buffer), SIZE, SIZE);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Integral of 1 below the base, (1-h/H)^2 up to H, zero above.
// Evaluate the divided difference as a polynomial, including horizontal rays.
export function column(y0, y1, length, base, H) {
  const a = (Math.min(y0, y1) - base) / H,
    b = (Math.max(y0, y1) - base) / H;
  if (length <= 0 || a >= 1) return 0;
  if (b <= 0) return length;
  const lo = Math.max(0, a),
    hi = Math.min(1, b),
    p = 1 - lo,
    q = 1 - hi;
  const mean = (p * p + p * q + q * q) / 3;
  return length * (b === a ? mean : (lo - a + (hi - lo) * mean) / (b - a));
}
