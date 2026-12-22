// Optional rebake from Hydrotempo's lossless GEBCO webp packs (see maps/CREDITS.md).
// Run from the repository root with ImageMagick's convert on PATH.
import {readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
const dir = process.argv[2],
  packs = new Map();
function readGrid(level, x0, y0, n) {
  const edge = n * 64 + 1,
    values = Buffer.alloc(edge * edge * 2);
  for (let y = y0; y < y0 + n; y++)
    for (let x = x0; x < x0 + n; x++) {
      const key = level + '_' + (x >> 3) + '_' + (y >> 3);
      if (!packs.has(key)) packs.set(key, readFileSync(dir + '/dem' + key + '.pack'));
      const buf = packs.get(key),
        p = ((y % 8) * 8 + (x % 8)) * 8,
        off = buf.readUInt32LE(p),
        len = buf.readUInt32LE(p + 4);
      if (!len) continue;
      const pixels = execFileSync('convert', ['webp:-', '-depth', '8', 'rgb:-'], {input: buf.subarray(off, off + len)});
      if (pixels.length !== 65 * 65 * 3) throw Error('Invalid terrain tile ' + key);
      for (let j = 0; j <= 64; j++)
        for (let i = 0; i <= 64; i++) {
          const at = 3 * (j * 65 + i);
          const value = pixels.readUInt16BE(at);
          if (value > 9000) throw Error('Invalid elevation');
          values.writeUInt16LE(value, 2 * (((y - y0) * 64 + j) * edge + (x - x0) * 64 + i));
        }
    }
  return values;
}
writeFileSync(
  'bench/demo-earth/maps/relief.gz',
  gzipSync(Buffer.concat([readGrid(5, 30, 6, 6), readGrid(7, 128, 32, 8)])),
);
