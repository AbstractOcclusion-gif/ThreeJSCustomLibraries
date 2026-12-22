import {readRange} from './ranges.js';
import {sideCount, crc, SIZE, ROOT_BYTES, CHILD_BYTES} from './format.js';
// RG stores tangent east/south components. BA is a linear 16-bit height
// (high byte first) for the alternative four-tap reconstruction.
export function pyramid(h, spacing, step = 1 / 32) {
  const width = Math.sqrt(h.length);
  const levels = [];
  for (const stride of [1, 2]) {
    const n = width / stride,
      data = new Uint8Array(n * n * 4);
    const height = (x, z) => {
      const i = Math.min(n - 1, Math.max(0, x)) * stride + Math.min(n - 1, Math.max(0, z)) * stride * width;
      return stride === 1 ? h[i] : (h[i] + h[i + 1] + h[i + width] + h[i + width + 1]) * 0.25;
    };
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const i = 4 * (z * n + x),
          scale = step / (2 * spacing * stride);
        const a = (height(x - 1, z) - height(x + 1, z)) * scale,
          b = (height(x, z - 1) - height(x, z + 1)) * scale;
        const len = 127 / Math.hypot(a, 1, b),
          y = Math.round(height(x, z));
        data.set([Math.round(128 + a * len), Math.round(128 + b * len), y >> 8, y & 255], i);
      }
    levels.push(data);
  }
  return levels;
}

async function range({m, file, start}, i, limit, io) {
  const [offset, length, checksum] = m.chunks[i];
  const slice = await readRange(file, start + offset, start + offset + length, io);
  let bytes;
  if (m.version === 2) {
    const reader = slice.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    bytes = new Uint8Array(limit);
    let pos = 0;
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      if (pos + value.length > limit) {
        await reader.cancel();
        throw Error('Oversized survey range');
      }
      bytes.set(value, pos);
      pos += value.length;
    }
    if (pos !== limit) throw Error('Truncated survey range');
  } else bytes = new Uint8Array(await slice.arrayBuffer());
  if (bytes.length !== limit || crc(bytes) !== checksum) throw Error('Damaged survey chunk');
  return bytes;
}
export async function decodeChunk(pack, id, io) {
  const {m} = pack,
    side = sideCount(m),
    count = side * side,
    width = side * SIZE;
  if (id) return {pixels: await range(pack, count + id - 1, CHILD_BYTES, io)};
  // Assemble the contiguous lattice before differentiating it, so even the
  // coarse level sees samples on both sides of each 8 km survey boundary.
  const dem = new Uint16Array(width * width),
    pixels = new Uint8Array(width * width * 4);
  for (let i = 0; i < count; i++) {
    const bytes = await range(pack, i, ROOT_BYTES, io);
    const h = new Uint16Array(bytes.buffer, 0, SIZE * SIZE);
    const x = (i % side) * SIZE,
      y = Math.floor(i / side) * SIZE;
    for (let j = 0; j < SIZE; j++) {
      const a = j * SIZE,
        b = x + (j + y) * width,
        p = 3 * SIZE * SIZE + a * 4;
      dem.set(h.subarray(a, a + SIZE), b);
      pixels.set(bytes.subarray(p, p + 4 * SIZE), 4 * b);
    }
  }
  if (
    dem.some((value) => value === m.nodata || value * m.scale + m.offset > 9000 || value * m.scale + m.offset < -12000)
  )
    throw Error('Incomplete survey DEM');
  const before = performance.now();
  const [fine, coarse] = pyramid(dem, m.levels[0], m.scale);
  return {h: dem, pixels, fine, coarse, normalMs: performance.now() - before};
}
