import {createDataTexture} from '../../src/core/data-texture.js';
import {seededRandom} from '../../src/core/hash.js';

// Stamp the tree kit's leaf clusters into a single silhouette for distant
// crowns. Store fine shade and transparency together for one mipmapped read.
export function crownCard(atlas) {
  const {data, width, height} = atlas.image;
  const size = 128,
    pixels = new Uint8Array(size * size * 4);
  const rand = seededRandom(1703);
  for (let i = 0; i < 80; i++) {
    const t = i * 2.4,
      radius = 42 * Math.sqrt(i / 80);
    const x0 = 64 + Math.sin(t) * radius,
      y0 = 68 + Math.cos(t) * radius * 0.84;
    const span = Math.floor(24 + rand() * 35 - (18 * i) / 80);
    const light = (0.6 + rand() * 0.65) * (0.6 + y0 / 162);
    for (let y = 0; y < span; y++)
      for (let x = 0; x < span; x++) {
        const u = Math.floor(x0 + x - span * 0.5),
          v = Math.floor(y0 + y - span * 0.5);
        if (u < 0 || u >= size || v < 0 || v >= size) continue;
        const src = 4 * (width * Math.floor((height * y) / span) + Math.floor((width * (2 + x / span)) / 3));
        if (!data[src + 3]) continue;
        const dst = 4 * (u + v * size);
        pixels[dst + 1] = Math.min(255, data[src + 1] * light * (0.74 + 0.44 * rand()));
        pixels[dst + 3] = 255;
      }
  }
  return createDataTexture(pixels, size, size, {filter: 'mipmap'});
}
