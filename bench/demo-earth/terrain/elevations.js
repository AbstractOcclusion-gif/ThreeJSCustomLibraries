import {localRelief} from './cities.js';
import {decodeCoast} from '../../demo-flyby/coast.js';
import {REGION_CENTER, eastAt, northAt} from '../navigation.js';
const east = eastAt(REGION_CENTER),
  north = northAt(REGION_CENTER);
function smooth(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
function grid(data, n, x, y) {
  x = Math.max(0, Math.min(n - 1.00001, x));
  y = Math.max(0, Math.min(data.length / n - 1.00001, y));
  const i = Math.floor(x),
    j = Math.floor(y),
    k = i + j * n;
  const a = x - i,
    b = y - j;
  return (data[k] * (1 - a) + data[k + 1] * a) * (1 - b) + (data[k + n] * (1 - a) + data[k + n + 1] * a) * b;
}
export function surface({coast, relief, globalHeight, cuts, cities}) {
  const local = decodeCoast(coast, cuts),
    addCity = localRelief(cities);
  const west = new Uint16Array(relief, 0, 385 * 385);
  const high = new Uint16Array(relief, 385 * 385 * 2);
  if (high.length !== 513 * 513) throw Error('Incorrect elevation grid');
  function sample(n) {
    // Position on the same small tangent patch as the E01 imagery.
    const facing = n.dot(REGION_CENTER);
    let mix = 0,
      h = 0;
    if (facing > 0.99998) {
      const x = n.dot(east) * 6387900,
        z = -n.dot(north) * 6364200;
      mix = 1 - smooth((Math.max(Math.abs(x), Math.abs(z)) - 9400) / 3500);
      if (mix > 0) h = Math.max(0, local.heightAt(x, z));
      if (mix === 1) return h * 0.001;
    }
    const u = 0.5 + Math.atan2(n.y, n.x) / (2 * Math.PI),
      v = 0.5 - Math.asin(Math.max(-1, Math.min(1, n.z))) / Math.PI;
    // The global bump map is a visual approximation only. Clamp ocean compression noise.
    const a = grid(globalHeight, 2048, u * 2048, v * 1024);
    let height = Math.max(0, a - 12) * 21;
    const x = (u * 64 - 30) * 64,
      y = (v * 32 - 6) * 64;
    const w = smooth(Math.min(x, y, 384 - x, 384 - y) / 38);
    if (w > 0) height += (grid(west, 385, x, y) - height) * w;
    const px = (u * 256 - 128) * 64,
      py = (v * 128 - 32) * 64;
    const t = smooth(Math.min(px, py, 512 - px, 512 - py) / 36);
    if (t > 0) height += (grid(high, 513, px, py) - height) * t;
    return addCity(n, height + (h - height) * mix) * 0.001;
  }
  return sample;
}
