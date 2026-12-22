import {Data3DTexture, LinearFilter, RedFormat} from 'three';

// A small signed field in the storm frame. Stamp overlapping bubbles with
// progressively smaller caps. The shader grows each column from its base.
export const SIZE = 112;
const extent = 14;
export function cloudMass() {
  const count = SIZE ** 3;
  const data = new Uint8Array(count);
  let seed = 127;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function lobe(x, y, z, r, depth) {
    const scale = SIZE / extent;
    const cx = (x + 7) * scale - 0.5,
      cy = (y + 1) * scale - 0.5,
      cz = (z + 7) * scale - 0.5;
    const pad = (r + 0.94) * scale;
    const lo = (c) => Math.max(0, Math.floor(c - pad)),
      hi = (c) => Math.min(SIZE - 1, Math.ceil(c + pad));
    const u = hi(cx),
      v = hi(cy),
      w = hi(cz);
    for (let k = lo(cz); k <= w; k++)
      for (let j = lo(cy); j <= v; j++) {
        const off = SIZE * (j + k * SIZE),
          d = (j - cy) ** 2 + (k - cz) ** 2;
        for (let i = lo(cx); i <= u; i++) {
          const value = 128 + 130 * (r - Math.sqrt((i - cx) ** 2 + d) / scale);
          if (value > data[off + i]) data[off + i] = Math.min(255, value);
        }
      }
    if (!depth) return;
    for (let i = 0; i < 9; i++) {
      const a = (6.283185 * (i + random())) / 9,
        dy = random() * 1.34 - 0.43;
      const d = r * (0.74 + 0.25 * random()),
        h = Math.sqrt(1 - dy * dy) * d;
      lobe(x + Math.cos(a) * h, y + d * dy, z + Math.sin(a) * h, r * (0.27 + 0.25 * random()), depth - 1);
    }
  }
  for (const v of [
    [0, 2, 0, 2.4],
    [-2.8, 1.4, 0.2, 1.64],
    [2.5, 2, -1, 1.86],
    [-0.3, 4.7, -0.3, 2.21],
    [1.7, 5.9, 0.9, 1.5],
    [-1.95, 6.6, 0.7, 1.3],
    [0.15, 7.8, -0.4, 1.94],
    [0.9, 9.42, 0.12, 1.32],
    [-0.6, 8.9, 1.14, 1.09],
    [-3.4, 3.1, -0.28, 1.53],
    [-4.36, 2.25, 1.54, 1.12],
    [-3.8, 4.76, -0.8, 1.04],
    [3.77, 3.1, 1.41, 1.22],
    [3.42, 3.98, 1.33, 0.96],
    [2.65, 4.65, 0.32, 1.18],
    [-0.44, 2.3, 3.66, 1.32],
    [-1.4, 3.8, 2.2, 1.32],
    [0.6, 2.5, -2.62, 1.27],
    [0.5, 2, 2.95, 1.42],
  ])
    lobe(...v, 2);
  const map = new Data3DTexture(data, SIZE, SIZE, SIZE);
  map.format = RedFormat;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}
