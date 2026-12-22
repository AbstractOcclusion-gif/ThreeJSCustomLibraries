// Bake one compact emissive mask from existing IGN building surfaces.
// The powered windows are illustrative. No new location or live lighting data.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {indexPack} from '../../../bench/demo-earth/survey/format.js';
import {decodePage} from '../../../bench/demo-earth/horizon/format.js';
import {district} from '../../../bench/demo-earth/horizon/district.js';

const {width, height, x0, z0, spacing} = district;
const pack = await indexPack(new Blob([readFileSync(process.argv[2])]));
if (!pack.m.horizon?.full) throw Error('Use the full Thoré survey');
const data = new Uint8Array(width * height);
let count = 0;
for (const row of pack.m.horizon.pages) {
  const {x, z, town} = await decodePage(pack.file, pack.start, row, false);
  // Retain a sparse subset of facade centres and a small pool of reflected light.
  for (let i = 0; i < town.length; i += 27) {
    const kind = town[i + 8];
    if ((kind !== 1 && kind !== 3) || town[i + 12] <= 0 || town[i + 13] !== 0) continue;
    const a = 500 * x + (town[i] + town[i + 9]) / 64,
      b = 500 * z + (town[i + 2] + town[i + 11]) / 64;
    let hash = Math.imul(Math.round(a * 32), 374761393) ^ Math.imul(Math.round(b * 32), 668265263);
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    const n = ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
    if (n > (kind === 1 ? 0.146 : 0.046)) continue;
    const u = Math.floor((a - x0) / spacing),
      v = Math.floor((b - z0) / spacing);
    if (u < 2 || v < 2 || u >= width - 2 || v >= height - 2) continue;
    count++;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const k = (v + dy) * width + u + dx,
          r2 = dx * dx + dy * dy;
        const power =
          (0.27 + (0.73 * ((hash >>> 8) & 255)) / 255) * (r2 === 0 ? 255 : 24 * Math.exp(-0.59 * r2));
        data[k] = Math.max(data[k], Math.round(power));
      }
  }
}
if (!count) throw Error('No building lights');
const bytes = gzipSync(data, {level: 9});
console.log({count, size: bytes.length, pixels: data.length});
writeFileSync(process.argv[3] ?? 'bench/demo-earth/maps/thore-lights.gz', bytes);
