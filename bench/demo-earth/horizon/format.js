import {sha256} from './vendor/sha256.js';
import {readRange} from '../survey/ranges.js';
import {headers} from './approved.js';
export const PAGE = 500,
  STEP = PAGE / 256,
  MAX_BLOCK = 8 * 1048576;
export const key = (a, b) => a + ',' + b;
export const address = (x, z) => key(Math.floor(x / PAGE), Math.floor(z / PAGE));
function valid(v) {
  if (!v) throw Error('Invalid Horizon page');
}
export async function sha(bytes) {
  if (!crypto.subtle) return sha256(bytes);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
export async function checkDirectory(bytes, m, start) {
  if (!m.horizon) return start;
  valid(!m.inland && headers.includes(await sha(bytes)));
  const unique = new Set();
  for (const row of m.horizon.pages) {
    const [at, x, z, size, compressed, raw, vertices, trees, cables, parts, hash] = row;
    valid(row.length === 11 && row.slice(0, 10).every(Number.isSafeInteger) && !unique.has(key(x, z)));
    valid(
      at === start &&
        size > compressed &&
        compressed > 0 &&
        size < 2097152 &&
        raw <= MAX_BLOCK &&
        hash.length === 64,
    );
    valid(vertices % 3 === 0 && cables % 2 === 0 && Math.min(vertices, trees, cables, parts) >= 0);
    valid(raw === 259 * 259 * 2 + 128 * 128 * 2 + 280 * 280 * 4 + vertices * 18 + trees * 12 + cables * 12);
    unique.add(key(x, z));
    start += size;
  }
  return start;
}
export async function decodePage(file, start, row, photo = true) {
  const [at, x, z, size, len, raw, n, t, c, parts, hash] = row;
  const time = performance.now();
  const data = await readRange(file, start + at, start + at + size);
  valid(data.size === size && (await sha(await data.arrayBuffer())) === hash && raw <= MAX_BLOCK);
  const readMs = performance.now() - time;
  const reader = data.slice(0, len).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const out = new Uint8Array(raw);
  let i = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if (value.length + i > raw) {
      await reader.cancel();
      throw Error('Oversized page');
    }
    out.set(value, i);
    i += value.length;
  }
  valid(i === raw);
  i = 0;
  function take(Type, count) {
    const bytes = count * Type.BYTES_PER_ELEMENT;
    const result = new Type(out.buffer.slice(i, i + bytes));
    i += bytes;
    return result;
  }
  const source = take(Uint16Array, 259 ** 2),
    safety = take(Uint16Array, 128 ** 2),
    mask = take(Uint8Array, 280 ** 2 * 4);
  const town = take(Int16Array, n * 9),
    trees = take(Int16Array, t * 6),
    cables = take(Float32Array, c * 3);
  valid(i === raw && safety.every((h) => h > 0 && h < 65535));
  for (let k = 0; k < source.length; k++) if (k % 259) source[k] += source[k - 1];
  const ground = new Uint16Array(257 ** 2),
    topo = new Uint8Array(ground.length * 4);
  const slope = (v) => Math.max(0, Math.min(255, Math.round(128 + (v * 92) / (64 * STEP))));
  for (let j = 0; j <= 256; j++)
    for (let a = 0; a <= 256; a++) {
      const u = (j + 1) * 259 + a + 1,
        p = j * 257 + a,
        d = source[u];
      valid(d > 0 && d < 65535);
      ground[p] = d;
      topo[p * 4] = d >> 8;
      topo[p * 4 + 1] = d & 255;
      topo[p * 4 + 2] = slope(source[u - 1] - source[u + 1]);
      topo[p * 4 + 3] = slope(source[u - 259] - source[u + 259]);
    }
  const bitmap = photo
    ? await createImageBitmap(data.slice(len, size, 'image/webp'), {colorSpaceConversion: 'none'})
    : null;
  if (bitmap && (bitmap.width !== 516 || bitmap.height !== 516)) {
    bitmap.close();
    throw Error('Invalid page image');
  }
  return {
    x,
    z,
    ground,
    safety,
    mask,
    town,
    trees,
    cables,
    topo,
    parts,
    photo: bitmap,
    readMs,
    decodeMs: performance.now() - time - readMs,
  };
}
