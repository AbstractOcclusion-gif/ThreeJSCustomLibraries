// Pass the Universe bench/demo-sky/maps directory. Everything is read locally.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
if (!process.argv[2]) throw Error('Supply the Universe sky maps directory');
const read = (name) => import(pathToFileURL(resolve(process.argv[2], name + '.js')));
const {STARS: s} = await read('stars'),
  {CONSTELLATIONS: c} = await read('constellations'),
  {MILKY_WAY: m} = await read('milky-way');
const unpack = (type, data) => new type(Uint8Array.from(Buffer.from(data, 'base64')).buffer);
const p = unpack(Float32Array, s.places),
  mag = unpack(Int16Array, s.magnitudes),
  bv = unpack(Int16Array, s.colours);
const count = mag.findIndex((x) => x > 650);
if (count <= Math.max(...c.figures.flatMap((f) => f.joins)) || m.width !== 512 || m.height !== 256)
  throw Error('Check Universe map format');
const stars = new Int16Array(count * 5);
for (let i = 0; i < count; i++) {
  const j = 3 * i;
  const scale = 32767 / Math.hypot(p[j], p[j + 1], p[j + 2]);
  for (let k = 0; k < 3; k++) stars[i * 5 + k] = Math.round(p[j + k] * scale);
  stars[i * 5 + 3] = mag[i];
  stars[i * 5 + 4] = bv[i];
}
const folder = new URL('../bench/demo-flyby/assets/', import.meta.url);
writeFileSync(
  new URL('sky.gz', folder),
  gzipSync(Buffer.concat([Buffer.from(stars.buffer), Buffer.from(m.light, 'base64')]), {level: 9}),
);
const named = Object.fromEntries(Object.entries(s.names).filter(([, i]) => i < count));
writeFileSync(new URL('figures.json', folder), JSON.stringify({count, named, figures: c.figures}) + '\n');
