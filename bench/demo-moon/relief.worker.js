import {cube} from '../demo-earth/terrain/projection.js';
import {PREVIEW_STEP} from './light-preview.js';
import {MOON} from './body.js';
import {bounce, decodeGroup, horizon, slopes, trim} from './relief-math.js';
import {createJoin, groundReader} from './joins.js';
import {keyOf} from './tiles.js';

const KEPT = 340; // decoded tiles held for predictions and for shadows cast from outside a tile
const tiles = new Map(),
  join = createJoin((key) => tiles.get(key));
let sun = {x: 1, y: 0, z: 0};
let pen;

function keep(key, tile) {
  tiles.delete(key);
  tiles.set(key, tile);
  if (tiles.size <= KEPT) return;
  for (const old of tiles.keys())
    if (old.split('_')[1] !== '0') {
      tiles.delete(old);
      return old;
    }
}
async function greys(bytes) {
  const bitmap = await createImageBitmap(new Blob([bytes], {type: 'image/avif'}), {colorSpaceConversion: 'none'});
  pen ??= new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', {willReadFrequently: true});
  pen.drawImage(bitmap, 0, 0);
  bitmap.close();
  return pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height).data;
}
const ground = (level) => groundReader((key) => tiles.get(key), join, level, MOON.radius, MOON.lowest);
const shade = (tile, [f, z, x, y], stride) => horizon(ground(z), tile, f, z, x, y, sun, MOON.radius, cube, MOON.highest, stride);
// Light returned by the ground around, traced with the shadows: both follow the sun.
const returned = (tile, [f, z, x, y], stride) => bounce(ground(z), tile, f, z, x, y, sun, MOON.radius, cube, MOON.highest, stride);
function finish(at, stamp, preview) {
  const tile = join.tile(...at);
  const mips = slopes(tile, at[1], at[2], at[3], MOON.radius),
    heights = trim(tile),
    light = shade(tile, at, preview ? PREVIEW_STEP.horizon : 1);
  return {key: keyOf(...at), heights, mips, light, bounce: returned(tile, at, preview ? PREVIEW_STEP.bounce : 1), stamp: preview ? -1 : stamp};
}
const jobs = {
  async root({f, bytes}) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const tile = new Int16Array(await new Response(stream).arrayBuffer());
    keep(keyOf(f, 0, 0, 0), tile);
  },
  // A group needs its parent decoded. The page only asks in that order, but the parent may have been dropped since.
  async group({f, z, x, y, bytes}) {
    const parent = tiles.get(keyOf(f, z, x, y));
    if (!parent) return {missing: keyOf(f, z, x, y)};
    keep(keyOf(f, z, x, y), parent);
    // A turn can evict several neighbours before the page asks for them
    // again. Invalidate those predictions together in the group response.
    const evicted = decodeGroup(parent, await greys(bytes), 4, z + 1)
      .map((tile, k) => keep(keyOf(f, z + 1, 2 * x + (k & 1), 2 * y + (k >> 1)), tile))
      .filter(Boolean);
    return {evicted};
  },
  tile({at, stamp, preview}) {
    const missing = join.missing(...at);
    if (missing) return {missing};
    keep(keyOf(...at), tiles.get(keyOf(...at)));
    return finish(at, stamp, preview);
  },
  light({at, stamp}) {
    const missing = join.missing(...at);
    if (missing) return {missing};
    const tile = join.tile(...at);
    return {light: shade(tile, at), bounce: returned(tile, at), stamp};
  },
  sun(value) {
    sun = value.sun;
  },
};
self.onmessage = async ({data}) => {
  try {
    const result = (await jobs[data.job](data)) ?? {};
    const moved = [result.heights?.buffer, result.light?.buffer, result.bounce?.buffer, ...(result.mips ?? []).map((m) => m.buffer)].filter(Boolean);
    self.postMessage({id: data.id, result}, moved);
  } catch (error) {
    self.postMessage({id: data.id, error: String(error.stack ?? error)});
  }
};
