import {sha as hash} from '../horizon/format.js';
import {readRange} from '../survey/ranges.js';
import {reviewed} from './reviewed.js';
async function matches(bytes, signature, copy, offset) {
  if (!copy) return (await hash(bytes)) === signature;
  const approved = new Uint8Array(await copy.slice(offset, offset + bytes.byteLength).arrayBuffer());
  return approved.length === bytes.byteLength && approved.every((v, i) => bytes[i] === v);
}
export async function checkSite(header, m, offset, copy) {
  if (!m.inland) return offset;
  if (!(await matches(header, reviewed, copy, 12))) throw Error('Unreviewed low flight header');
  for (const [at, n] of Object.values(m.inland.ranges).sort((a, b) => a[0] - b[0])) {
    if (offset !== at) throw Error('Invalid site directory');
    offset += n;
  }
  return offset;
}
export async function readSite({file, m, start, copy}, io, bitmap = true) {
  const out = {ready: false};
  for (const [key, [offset, n, raw, signature]] of Object.entries(m.inland.ranges)) {
    const blob = await readRange(file, start + offset, start + offset + n, io);
    if (
      blob.size !== n ||
      !(await matches(new Uint8Array(await blob.arrayBuffer()), signature, copy, start + offset))
    )
      throw Error('Damaged ' + key);
    if (key === 'photo') {
      if (bitmap)
        out.photo = await createImageBitmap(blob, {
          resizeWidth: 2048,
          resizeHeight: 2048,
          resizeQuality: 'high',
          colorSpaceConversion: 'none',
        });
      continue;
    }
    const buf = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (buf.byteLength !== raw) throw Error('Invalid ' + key);
    const Type = {
      ground: Uint16Array,
      safety: Uint16Array,
      mask: Uint8Array,
      town: Int16Array,
      cables: Float32Array,
      trees: Int16Array,
    }[key];
    out[key] = new Type(buf);
  }
  const d = out.ground;
  for (let i = 0; i < d.length; i++) if (i % 1025) d[i] += d[i - 1];
  const pixels = new Uint8Array(d.length * 4);
  const code = (t) => Math.max(0, Math.min(255, Math.round(128 + (t * 92) / (64 * m.inland.spacing))));
  for (let i = 0; i < d.length; i++) {
    pixels[4 * i] = d[i] >> 8;
    pixels[4 * i + 1] = d[i] & 255;
    pixels[4 * i + 2] = i % 1025 === 0 || i % 1025 === 1024 ? 128 : code(d[i - 1] - d[i + 1]);
    pixels[4 * i + 3] = i < 1025 || i >= d.length - 1025 ? 128 : code(d[i - 1025] - d[i + 1025]);
  }
  out.topo = pixels;
  return out;
}
